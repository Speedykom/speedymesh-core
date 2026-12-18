import base64
import hashlib
import hmac
import io
import json
import logging
import os
import re
import secrets
import time
from datetime import timedelta
from functools import wraps
from urllib.parse import quote, unquote

import pandas as pd
import requests
from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.core.paginator import EmptyPage, PageNotAnInteger, Paginator
from django.db import transaction
from django.db.models import Count, F, Q
from django.http import HttpResponse
from django.utils import timezone
from django.utils.timezone import now
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from keycloak.exceptions import KeycloakGetError
from minio.error import S3Error
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView
from rest_framework.viewsets import ViewSet
from ruamel.yaml import YAML

from access_request.models import AccessRequest
from ai_fabric.client import AIGovernanceError
from ai_fabric.services import create_datalens_ai_session, governed_datalens_enabled
from core import hooks
from core.permissions import (
    IsKeycloakAuthenticated,
    IsNotOrganizationAdmin,
    IsNotOrganizationAdminUnlessTokenAuthenticated,
)
from data_contract.models import DataContract
from data_contract.views import contract_owner_id
from search.results import CONSUMABLE_SCOPES
from tag.models import Tag
from utils.airflow import (
    DAG_RUN_ORDER_NEWEST_FIRST,
    AirflowError,
    get_airflow_client,
)
from utils.audit_logger import log_data_product_created, log_data_product_deleted, log_data_product_downloaded
from utils.decorators import team_org_membership_required
from utils.keycloak_auth import (
    DataProductScope,
    get_current_user,
    get_current_user_id,
    get_current_user_organizations,
    get_current_user_teams,
    get_keycloak_admin,
    get_team_admins,
    get_user_dp_permissions,
    list_users_with_roles_on_data_product,
    update_dp_access_type_in_keycloak,
    user_has_dp_permission,
)
from utils.minio import client
from utils.notification_i18n import notification_i18n
from utils.notification_service import NotificationService
from utils.superset_roles import refresh_superset_roles
from utils.superset_urls import compute_superset_urls
from utils.yaml_generator import DataProductYamlGenerator

from . import revalidation
from .agent_access_policy import agent_access_allowed_ids
from .cleanup import cleanup_data_product
from .datalens_catalogue import (
    build_datalens_product_catalogue,
    data_product_contract_context,
    data_product_object_key,
    datalens_organization_context,
    get_datalens_product_permissions,
    select_datalens_access_scope,
    verify_datalens_catalogue_token,
)
from .datalens_superset import (
    DataLensPublishError,
    SupersetChartClient,
    SupersetUserTokenAPI,
    build_superset_chart_payload,
    datalens_superset_requested_subject,
    datalens_user_has_consume_access,
    get_datalens_shared_redis_client,
    normalize_chart_request,
    verify_datalens_launch_token,
    verify_datalens_publish_token,
)
from .exports import convert_parquet_to_format, sanitize_dataframe_for_csv
from .governing_contracts import create_governing_contract_binding
from .masking import mask_sensitive_dataframe
from .models import (
    AccessToken,
    AgentAccessContractBinding,
    DataProduct,
    DataProductCleanup,
    ExposedDataProduct,
    ValidationResult,
    with_latest_validation,
)
from .preview_access_cache import PREVIEW_ACCESS_CACHE_TTL, preview_scope_cache_key
from .serializers import (
    AccessTokenListSerializer,
    AccessTokenSerializer,
    CatalogDataProductSerializer,
    DataProductSerializer,
    ExposedDataProductListSerializer,
    ExposedDataProductSerializer,
    FileMetadataSerializer,
    LightweightDataProductSerializer,
    ValidationResultSerializer,
    ValidationResultSummarySerializer,
)
from .tasks import trigger_keycloak_resource_creation, trigger_notify_users_of_data_product_creation
from .visibility import narrow_to_team_tab, visible_products

logger = logging.getLogger(__name__)
# SPEED-1010 defense in depth: the launch token is a bearer credential, so keep
# its validity window short. Single-use nonce enforcement (see
# datalens_superset.verify_datalens_launch_token) is what closes the replay
# window; the short TTL only bounds the damage if the store is bypassed.
DATALENS_HANDOFF_TTL = timedelta(minutes=5)
# SPEED-2233: single-flight for the governed launch. One click must open one
# governance session, so while a launch for a user and product is in flight a
# concurrent request waits for it and shares its response. Launch tokens are
# single-use, so the response is NOT reusable once the winner is done: it is
# kept only for the short handoff below, for requests that were already waiting.
# A request arriving later creates a fresh session.
DATALENS_LAUNCH_DEDUPE_SECONDS = 10  # lock TTL: bounds a crashed winner
DATALENS_LAUNCH_RESULT_HANDOFF_SECONDS = 2
# A waiter gives up after this long and creates its own session (bounded
# duplicates are accepted over blocking a launch on a stuck winner).
DATALENS_LAUNCH_DEDUPE_WAIT_SECONDS = 5
DATALENS_LAUNCH_DEDUPE_POLL_SECONDS = 0.1


class _DataLensLaunchDedupe:
    """In-flight launch lock plus a short result handoff.

    Redis (shared by every gunicorn worker) when available, else the Django
    cache, whose cache.add is atomic within a process. After the first Redis
    error the rest of the request uses the cache, so a hung Redis costs one
    timeout, not one per call. A store error never blocks a launch.
    """

    def __init__(self, user_id, data_product_id):
        base = f"datalens-launch:{user_id}:{data_product_id}"
        self.lock_key = f"{base}:lock"
        self.result_key = f"{base}:result"
        self._redis = get_datalens_shared_redis_client()
        self._lock_redis = None  # the client the lock was set in, if Redis

    def _redis_failed(self):
        logger.exception("DataLens launch Redis store unavailable; using the local cache for this request")
        self._redis = None

    def acquire(self) -> bool:
        if self._redis is not None:
            try:
                won = bool(self._redis.set(self.lock_key, "1", nx=True, ex=DATALENS_LAUNCH_DEDUPE_SECONDS))
                if won:
                    self._lock_redis = self._redis
                return won
            except Exception:
                self._redis_failed()
        try:
            return bool(cache.add(self.lock_key, "1", DATALENS_LAUNCH_DEDUPE_SECONDS))
        except Exception:
            logger.exception("DataLens launch dedupe store unavailable; launching without dedupe")
            return True

    def _get(self, key):
        if self._redis is not None:
            try:
                return self._redis.get(key)
            except Exception:
                self._redis_failed()
        try:
            return cache.get(key)
        except Exception:
            return None

    def store_result(self, payload: dict) -> None:
        raw = json.dumps(payload)
        if self._redis is not None:
            try:
                self._redis.set(self.result_key, raw, ex=DATALENS_LAUNCH_RESULT_HANDOFF_SECONDS)
                return
            except Exception:
                self._redis_failed()
        try:
            cache.set(self.result_key, raw, DATALENS_LAUNCH_RESULT_HANDOFF_SECONDS)
        except Exception:
            logger.exception("Could not store the DataLens launch result for handoff")

    def release(self) -> None:
        """Clear the lock from whichever store holds it; never raises."""
        if self._lock_redis is not None:
            try:
                self._lock_redis.delete(self.lock_key)
            except Exception:
                logger.exception("Could not release the DataLens launch lock in Redis")
        try:
            cache.delete(self.lock_key)
        except Exception:
            logger.exception("Could not release the DataLens launch lock")

    def cached_result(self):
        raw = self._get(self.result_key)
        if not raw:
            return None
        try:
            return json.loads(raw)
        except (TypeError, ValueError):
            return None

    def wait_for_result(self):
        """Poll for the in-flight launch's response; None to create instead."""
        deadline = time.monotonic() + DATALENS_LAUNCH_DEDUPE_WAIT_SECONDS
        while True:
            reused = self.cached_result()
            if reused is not None:
                return reused
            if self._get(self.lock_key) is None:
                # The winner finished between our reads: take its result if it
                # stored one (it stores before it releases), else it failed.
                return self.cached_result()
            if time.monotonic() >= deadline:
                return None
            time.sleep(DATALENS_LAUNCH_DEDUPE_POLL_SECONDS)


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _sign_datalens_payload(payload: dict, secret: str) -> str:
    payload_json = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    payload_part = _b64url_encode(payload_json)
    signature = hmac.new(secret.encode("utf-8"), payload_part.encode("ascii"), hashlib.sha256).digest()
    return f"{payload_part}.{_b64url_encode(signature)}"


def _get_datalens_session_secret() -> str:
    secret = (os.getenv("DATA_LENS_SESSION_SECRET") or os.getenv("SPEEDYMESH_SESSION_SECRET") or "").strip()
    if not secret:
        raise DataLensPublishError("DATALENS_SECRET_MISSING", "DataLens session secret is not configured.", 500)
    return secret


def _compact_datalens_user_context(current_user: dict) -> dict:
    if not current_user:
        return {}
    return {
        "id": str(current_user.get("id") or ""),
        "username": current_user.get("username") or current_user.get("preferred_username") or "",
        "email": current_user.get("email") or "",
        "name": current_user.get("name") or "",
    }


def _build_datalens_launch_payload(
    *,
    data_product: DataProduct,
    current_user: dict,
    bucket_name: str,
    object_key: str,
    source_url: str,
    stat: object,
    expires_at: int,
    access_scope: str = "CONSUME",
    data_contract: dict | None = None,
) -> dict:
    user_context = _compact_datalens_user_context(current_user)
    organization_name = str(data_product.organization or "")
    last_modified = getattr(stat, "last_modified", None)
    payload = {
        "purpose": "datalens_launch",
        "data_product_id": str(data_product.id),
        "data_product_name": data_product.name,
        "data_product_organization": organization_name,
        "table_name": data_product.name,
        "bucket": bucket_name,
        "object_key": object_key,
        "source_object_key": object_key,
        "source_url": source_url,
        "access_scope": access_scope,
        "data_contract": data_contract or {},
        "size": getattr(stat, "size", None),
        "last_modified": last_modified.isoformat() if last_modified else None,
        "user_id": user_context.get("id"),
        "username": user_context.get("username"),
        "email": user_context.get("email"),
        "name": user_context.get("name"),
        "user": user_context,
        "organization": datalens_organization_context(data_product),
        "data_product": {
            "id": str(data_product.id),
            "name": data_product.name,
            "data_product_name": data_product.name,
            "access_scope": access_scope,
            "organization": datalens_organization_context(data_product),
            "object_key": object_key,
            "source_object_key": object_key,
        },
        "exp": expires_at,
        "nonce": secrets.token_urlsafe(16),
    }
    return payload


def _agent_accessible_listing(request, data_products):
    """Narrow an MCP listing to the products agents may reach, before paging.

    Gate 7 runs again on the answer (``mcp.gates.filter_listing``), but filtering
    after the view has paginated would leave the totals and page links counting
    products the agent may not see (SPEED-1711 review). A request that is not an
    MCP call keeps its unchanged listing.
    """
    if getattr(request, "mcp", None) is None:
        return data_products
    allowed_ids = agent_access_allowed_ids(data_products.values_list("id", flat=True))
    return data_products.filter(id__in=allowed_ids)


class DataProductCatalogView(APIView):
    """
    Catalog listing — requires data-product:read scope (consistent with the
    frontend nav restriction in Menu.tsx). Returns only public data products
    outside the requesting user's own teams so they can discover and request
    access. Private and team-only products are excluded. Only discovery fields
    are serialised; sensitive pipeline/port/consumer data is excluded.

    Pass ?recommended=true to rank results by relevance to the requesting
    user instead of plain recency (see `_rank_by_relevance`), and
    ?compliant=true to keep only the products whose latest validation passed
    every check that ran (SPEED-1866).
    """

    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {"GET": "data-product:read"}

    # Upper bound on how many candidates get pulled into Python for relevance
    # scoring, to keep the ?recommended=true path cheap regardless of catalog size.
    RECOMMENDATION_CANDIDATE_CAP = 500

    def get(self, request):
        current_user = get_current_user(request)
        if current_user is None:
            return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)

        page_number = request.GET.get("page", 1)
        search_query = request.GET.get("search", "").lower()
        tags_param = request.GET.get("tags", "")
        domain_param = request.GET.get("domain", "")
        recommended = request.GET.get("recommended", "").lower() in ("1", "true", "yes")
        compliant = request.GET.get("compliant", "").lower() in ("1", "true", "yes")
        tags = [t for t in tags_param.split(",") if t] if tags_param else []
        user_team_ids = [str(t) for t in current_user.get("teams", [])]
        # Only public products are discoverable in the catalog; private/team-only
        # products are excluded to avoid exposing restricted resources.
        data_products = DataProduct.objects.filter(access_type="public").exclude(team__id__in=user_team_ids)

        if search_query:
            data_products = data_products.filter(name__icontains=search_query)

        if domain_param:
            data_products = data_products.filter(domain=domain_param)

        for tag_id in tags:
            data_products = data_products.filter(tags__id=tag_id)

        data_products = with_latest_validation(data_products.order_by("-creation_date").distinct())

        if compliant:
            # Every check that ran passed, as the card's 100% says. Counted
            # rather than read from the score, which is rounded. A product
            # never validated, or whose last run ran no check, is left out.
            data_products = data_products.filter(latest_ran_checks__gt=0, latest_passed_checks=F("latest_ran_checks"))

        data_products = _agent_accessible_listing(request, data_products)

        if recommended:
            candidates = self._rank_by_relevance(data_products, current_user, user_team_ids)
            paginator = Paginator(candidates, 6)
        else:
            paginator = Paginator(data_products, 6)

        try:
            page = paginator.page(page_number)
        except PageNotAnInteger:
            page = paginator.page(1)
        except EmptyPage:
            page = paginator.page(paginator.num_pages)

        serializer = CatalogDataProductSerializer(page, many=True)
        return Response(
            {
                "resources": serializer.data,
                "page": page.number,
                "total_pages": paginator.num_pages,
                "total_count": paginator.count,
                "has_next": page.has_next(),
                "has_previous": page.has_previous(),
            },
            status=status.HTTP_200_OK,
        )

    def _rank_by_relevance(self, data_products, current_user, user_team_ids):
        """
        Re-order `data_products` (already filtered to public/not-own-team) so
        the products most likely to interest this user come first, using
        signals already present in the data — no ML model required:

        - Domain match (weight 3): does the product share a domain with
          something the user's team owns or the user already has access to?
        - Tag overlap (weight 1 per shared tag): same idea, at the tag level.
        - Popularity (weight 1 per approved request): org-wide signal that
          the product is broadly useful, as a tiebreaker/fallback.

        Products the user already has approved access to are excluded
        entirely — recommending something they can already use isn't useful.
        Scoring is done in Python over a capped candidate set rather than as
        a single SQL query, since it combines an M2M overlap count with a
        cross-app aggregate (AccessRequest has no FK to DataProduct) that
        would otherwise require fragile subquery joins.
        """
        user_id = str(current_user.get("id", ""))

        accessed_ids = set(
            AccessRequest.objects.filter(
                requester=user_id, status="APPROVED", resource_type="DATA_PRODUCT"
            ).values_list("resource", flat=True)
        )
        data_products = data_products.exclude(id__in=accessed_ids)

        interest_products = DataProduct.objects.filter(Q(team__id__in=user_team_ids) | Q(id__in=accessed_ids))
        interest_domain_ids = set(interest_products.exclude(domain__isnull=True).values_list("domain_id", flat=True))
        interest_tag_ids = set(interest_products.values_list("tags__id", flat=True)) - {None}

        # Candidates stay ordered by -creation_date; Python's sort is stable,
        # so ties in relevance score naturally fall back to recency.
        candidates = list(
            data_products.select_related("domain").prefetch_related("tags")[: self.RECOMMENDATION_CANDIDATE_CAP]
        )

        popularity_counts = dict(
            AccessRequest.objects.filter(
                resource__in=[p.id for p in candidates],
                status="APPROVED",
                resource_type="DATA_PRODUCT",
            )
            .values("resource")
            .annotate(cnt=Count("id"))
            .values_list("resource", "cnt")
        )

        def relevance(product):
            domain_score = 3 if product.domain_id in interest_domain_ids else 0
            tag_score = len({t.id for t in product.tags.all()} & interest_tag_ids)
            popularity_score = popularity_counts.get(product.id, 0)

            # Surfaced to the frontend so it can explain *why* a product was
            # suggested; ordered by which signal is the strongest indicator.
            if domain_score:
                product.match_reason = "domain"
            elif tag_score:
                product.match_reason = "tag"
            elif popularity_score:
                product.match_reason = "popular"
            else:
                product.match_reason = None

            return domain_score + tag_score + popularity_score

        candidates.sort(key=relevance, reverse=True)
        return candidates


def resolve_owned_team(user_id, submitted_team_id):
    """
    Look up the caller's own team memberships straight from Keycloak and
    return the matching team, ignoring any name/organization the client
    submitted (SPEED-821: a browser-supplied team must never be trusted,
    only the id is used to find the caller's real membership).

    Returns None if the id is blank or the caller is not a member of it.
    """
    team_id = str(submitted_team_id).strip() if submitted_team_id is not None else ""
    if not team_id:
        return None
    for team in get_current_user_teams(user_id):
        if str(team.get("id")) == team_id:
            return team
    return None


def _cached_team_org_membership_required(func):
    """Equivalent gate to utils.decorators.team_org_membership_required, but
    caches the pass/fail decision briefly per user.

    Scoped to the preview/download-preview views only (not the shared
    decorator, which many other endpoints rely on): the underlying check
    calls get_current_user_organizations() and get_current_user_teams(),
    which both independently call Keycloak's get_user_groups() for the same
    user — a redundant ~750ms round trip that repeated preview interactions
    (sort/page/search) would otherwise pay on every single request.
    """

    @wraps(func)
    def wrapper(self, request, *args, **kwargs):
        try:
            current_user_id = get_current_user_id(request)
            if not current_user_id:
                return Response({"error": "Could not determine current user"}, status=status.HTTP_401_UNAUTHORIZED)

            cache_key = f"preview_team_org_membership:{current_user_id}"
            has_membership = cache.get(cache_key)
            if has_membership is None:
                organizations = get_current_user_organizations(current_user_id)
                teams = get_current_user_teams(current_user_id)
                has_membership = bool(teams or organizations)
                cache.set(cache_key, has_membership, timeout=25)

            if not has_membership:
                return Response(
                    {"error": "Access denied: User not assigned to any organization or team!"},
                    status=status.HTTP_403_FORBIDDEN,
                )
            return func(self, request, *args, **kwargs)
        except Exception:
            logger.exception("Failed to verify team or organization membership")
            return Response(
                {"error": "An error occurred while verifying team/organization membership"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    return wrapper


def apply_preview_filters(working_df, *, has_full_access, search_query, sort_by, sort_dir, row_cap):
    """Shared cap/search/sort pipeline for preview() and download_preview().

    A preview-only viewer (``has_full_access`` False) must never reach more
    than ``row_cap`` rows, no matter what search/sort/pagination they send —
    the pool itself is truncated first, before search or sort ever run, so a
    search matching a row past the cap (or a page/page_size that would walk
    past it) still cannot surface it. Pulled out as a standalone function so
    this guarantee can be tested directly against a plain DataFrame, without
    standing up Keycloak/MinIO for every case.
    """
    if not has_full_access:
        working_df = working_df.head(row_cap)

    if search_query:
        needle = search_query.lower()
        mask = pd.Series(False, index=working_df.index)
        for col in working_df.columns:
            mask = mask | working_df[col].astype(str).str.lower().str.contains(needle, na=False, regex=False)
        working_df = working_df[mask]

    if sort_by and sort_by in working_df.columns:
        working_df = working_df.sort_values(by=sort_by, ascending=(sort_dir != "desc"), kind="stable")

    return working_df


def _legacy_datalens_closed_response():
    """The portal-signed DataLens paths are closed once DataLens is governed.

    A governed deployment lists, authorizes and exchanges products only through
    the workspace APIs, each of which checks the live permission. Keeping the
    HMAC catalogue and launch redemption reachable would be a second, ungoverned
    way in, so they answer 409 and never fall back.
    """
    return Response(
        {
            "status": "error",
            "code": "LEGACY_DATALENS_DISABLED",
            "message": "The portal-signed DataLens path is disabled because governed DataLens is on.",
            "retryable": False,
        },
        status=status.HTTP_409_CONFLICT,
    )


class DataLensAvailableProductsView(APIView):
    """Return the caller's live DataLens product catalogue using signed-token auth.

    The signed token names both the username to exchange and the stable user id
    that exchange must answer for, so a username that resolves to another user
    cannot capture the permission check.
    """

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        if governed_datalens_enabled():
            return _legacy_datalens_closed_response()
        if os.getenv("DATA_LENS_ENABLED", "0").lower() not in ("1", "true", "yes"):
            return Response(
                {
                    "status": "error",
                    "code": "DATALENS_DISABLED",
                    "message": "SpeedyMesh Data Lens is disabled for this deployment.",
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        try:
            token = request.headers.get("X-SpeedyMesh-DataLens-Token", "")
            payload = verify_datalens_catalogue_token(token, _get_datalens_session_secret())
            permissions = get_datalens_product_permissions(payload["username"], expected_sub=payload["user_id"])
            products = build_datalens_product_catalogue(permissions)
            return Response({"data_products": products}, status=status.HTTP_200_OK)
        except DataLensPublishError as exc:
            return Response(
                {
                    "status": "error",
                    "code": exc.code,
                    "message": exc.message,
                },
                status=exc.status_code,
            )
        except Exception:
            logger.error("Unexpected DataLens catalogue error", exc_info=True)
            return Response(
                {
                    "status": "error",
                    "code": "DATALENS_CATALOGUE_FAILED",
                    "message": "SpeedyMesh could not build the DataLens data product catalogue.",
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class MalformedOutputPorts(Exception):
    """Raised when ``output_ports`` is not a list of objects."""


def referenced_contract_ids(payload):
    """Every data contract id a create/update payload references.

    Checks the top-level ``data_contract_id`` and every ``output_ports[*].contractId`` (the ODPS key)
    or ``output_ports[*].dataContractId`` (the key older clients send) (SPEED-920: attachment was previously only checked, if at all, against
    ``output_ports[0]``, leaving every other port an open bypass).

    ``output_ports`` is an unconstrained JSONField, so a caller can send any
    JSON shape. Fail closed: anything other than a list of objects is
    rejected rather than silently skipped, since silently skipping would let
    a malformed shape (e.g. an object instead of a list) bypass the
    ownership check entirely.
    """
    ids = set()
    top_level = payload.get("data_contract_id")
    if top_level:
        ids.add(str(top_level))
    output_ports = payload.get("output_ports")
    if output_ports is not None:
        if not isinstance(output_ports, list):
            raise MalformedOutputPorts("output_ports must be a list")
        for port in output_ports:
            if not isinstance(port, dict):
                raise MalformedOutputPorts("output_ports entries must be objects")
            for key in ("contractId", "dataContractId"):
                if port.get(key):
                    ids.add(str(port[key]))
    return ids


class DataContractReferenceError(Exception):
    """A payload's data contract reference cannot be used for this data product."""

    def __init__(self, message, status_code=status.HTTP_400_BAD_REQUEST):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def take_data_contract_reference(payload):
    """Remove the data contract reference from a create/update payload and return its id, or None.

    Accepts the top-level ``data_contract_id`` and ``output_ports[*].contractId`` or ``.dataContractId``.
    Nothing else of the ports is kept: the output port is built from the link. One data contract per product.
    """
    ids = referenced_contract_ids(payload)
    if len(ids) > 1:
        raise DataContractReferenceError("A data product uses exactly one data contract.")
    payload.pop("data_contract_id", None)
    payload.pop("output_ports", None)
    return next(iter(ids), None)


def latest_data_contract_version(data_contract_id):
    """The data contract's current version, with the data contract locked against a concurrent delete.

    Call inside a transaction.
    """
    try:
        data_contract = DataContract.objects.select_for_update().get(id=data_contract_id)
    except (DataContract.DoesNotExist, ValidationError, ValueError):
        raise DataContractReferenceError("DataContract not found", status.HTTP_404_NOT_FOUND) from None
    version = data_contract.current_version
    if version is None:
        raise DataContractReferenceError("The data contract has no version to use.", status.HTTP_409_CONFLICT)
    return version


def caller_owns_contract(user_id, contract_id):
    """Whether ``user_id`` is the owner of the contract with this id.

    Reuses ``contract_owner_id`` (data_contract/views.py) rather than a second
    notion of ownership. False for a contract that does not exist, and False
    when ownership cannot be established from malformed team data — never
    treated as "no owner, so anyone" (SPEED-920).
    """
    try:
        data_contract = DataContract.objects.get(id=contract_id)
    except (DataContract.DoesNotExist, ValidationError, ValueError):
        return False
    owner_id = contract_owner_id(data_contract)
    if not owner_id:
        return False
    return str(owner_id) == str(user_id)


def _caller_is_recorded_owner(data_product_id, current_user):
    """Whether this caller is the owner written into the product itself.

    A narrow second answer for the window in which Keycloak has no resource for
    a product yet. It says nothing about anyone else: a caller who is not the
    recorded owner gets nothing from it, and a product that cannot be loaded, or
    whose team records no owner, answers no.
    """
    try:
        product = DataProduct.objects.get(id=data_product_id)
        return str(product.owner_id) == str(current_user.get("id"))
    except (DataProduct.DoesNotExist, ValidationError, ValueError, AttributeError):
        return False


class DataProductViewSet(ViewSet):
    """
    ViewSet for managing DataProduct objects in DB.
    """

    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {
        "GET": "data-product:read",
        "POST": "data-product:add",
        "PUT": "data-product:update",
        "DELETE": "data-product:delete",
    }

    # Actions the DataLens bridge calls with a signed token in the body/header
    # instead of a browser session (SPEED-1010). CurrentUserMiddleware never
    # populates current_user for those calls, so the plain
    # IsNotOrganizationAdmin — which fails closed on an unresolved role —
    # answered DRF's 403 before the view could verify the token. These actions
    # swap in the token-authenticated variant, which keeps the org-admin
    # exclusion for signed-in requests, and re-check the token's user against
    # consume access inside the view.
    TOKEN_AUTHENTICATED_ACTIONS = frozenset({"datalens_consume_launch", "datalens_publish_chart"})

    def get_permissions(self):
        permission_classes = self.permission_classes
        if getattr(self, "action", None) in self.TOKEN_AUTHENTICATED_ACTIONS:
            permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdminUnlessTokenAuthenticated]
        return [permission() for permission in permission_classes]

    # A viewer who can only see this because enable_preview is on (no real
    # own/edit/consume grant) must never see more than this many rows total,
    # in preview() or download_preview() — regardless of page/page_size/search.
    # Real owners/editors/consumers are not subject to this cap.
    PREVIEW_ONLY_ROW_CAP = 10

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.permitted_characters_regex = re.compile(r'^[^\s!@#$%^&*()+=[\]{}\\|;:\'",<>/?]*$')
        self.notification_service = NotificationService()

    def parse_version(self, version_str):
        """Extract semantic version components; fallback to 1.0.0"""
        try:
            return tuple(map(int, (version_str or "1.0.0").split(".")[:3]))
        except (ValueError, AttributeError):
            return (1, 0, 0)

    @swagger_auto_schema(
        operation_summary="List all data products",
        tags=["Data Products"],
        responses={200: DataProductSerializer(many=True)},
    )
    @team_org_membership_required
    def list(self, request):
        """List all DataProducts"""
        current_user = get_current_user(request)
        if current_user is None:
            return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)
        page_number = request.GET.get("page", 1)
        listing_filter = request.GET.get("filter", "all")
        tab_filter = request.GET.get("tab", "1")
        search_query = request.GET.get("search", "").lower()
        tags_param = request.GET.get("tags", "")
        tags = tags_param.split(",") if tags_param else []
        authorized_data_products = get_user_dp_permissions(request)
        authorized_ids = [dataproduct.id for dataproduct in authorized_data_products]
        if listing_filter == "all":
            # Include public and authorized "teamonly" DataProducts
            data_products = visible_products(authorized_ids)

        elif listing_filter == "private":
            # Include only private DataProducts owned by the user
            data_products = DataProduct.objects.filter(access_type="private", owner_id=current_user["id"])

        elif listing_filter == "teamonly":
            data_products = DataProduct.objects.filter(access_type="teamonly", id__in=authorized_ids)

        elif listing_filter == "public":
            data_products = DataProduct.objects.filter(access_type="public")

        else:
            data_products = DataProduct.objects.filter(id__in=authorized_ids)

        if tab_filter == "2":
            data_products = data_products.filter(
                team__members__contains=[{"role": "owner", "id": str(current_user["id"])}]
            )
        elif tab_filter == "3":
            data_products = narrow_to_team_tab(data_products, current_user)
        elif tab_filter == "4":
            org_names = current_user.get("organization_names", [])
            if org_names:
                data_products = data_products.filter(organization__in=org_names)
            else:
                data_products = data_products.none()

        if search_query:
            data_products = data_products.filter(name__icontains=search_query)

        data_products = data_products.order_by("-creation_date").select_related("data_contract_version")
        if len(tags) > 0:
            for tag_id in tags:
                data_products = data_products.filter(tags__id=tag_id)
        data_products = _agent_accessible_listing(request, data_products)
        paginator = Paginator(data_products.distinct(), 6)
        try:
            paginated_data_products = paginator.page(page_number)
        except PageNotAnInteger:
            paginated_data_products = paginator.page(1)  # fall back to the first page
        except EmptyPage:
            paginated_data_products = paginator.page(paginator.num_pages)

        serializer = DataProductSerializer(
            paginated_data_products, many=True, context={"conformity_viewer": current_user["id"]}
        )
        response_data = {
            "resources": serializer.data,
            "page": paginated_data_products.number,
            "total_pages": paginator.num_pages,
            "total_count": paginator.count,
            "has_next": paginated_data_products.has_next(),
            "has_previous": paginated_data_products.has_previous(),
        }
        return Response(response_data, status=status.HTTP_200_OK)

    @swagger_auto_schema(
        operation_summary="Retrieve a specific data product",
        operation_description="Get detailed information about a data product by its ID.",
        tags=["Data Products"],
        responses={200: DataProductSerializer, 404: "Data Product not found"},
        manual_parameters=[
            openapi.Parameter(
                "id",
                openapi.IN_PATH,
                description="ID of the data product to retrieve",
                type=openapi.TYPE_STRING,
                required=True,
            )
        ],
        security=[{"Bearer": []}],
    )
    @team_org_membership_required
    def get(self, request, pk=None):
        """Retrieve a specific DataProduct by ID"""
        try:
            current_user = get_current_user(request)
            if current_user is None:
                return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)
            can_view_data_product = user_has_dp_permission(request, pk, DataProductScope.VIEW)
            if not can_view_data_product:
                return Response({"message": "Unauthorized"}, status=status.HTTP_403_FORBIDDEN)
            # Fetch DataProduct
            try:
                data_product = DataProduct.objects.get(id=pk)
            except DataProduct.DoesNotExist:
                return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)

            serializer = DataProductSerializer(data_product, context={"conformity_viewer": current_user["id"]})
            return Response(serializer.data, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({"error": f"Unexpected error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    def _resolve_preview_access(self, request, pk, use_scope_cache=True):
        """Shared gate for preview/download-preview: auth, view permission,
        enable_preview gate, and locating the product's parquet output.

        use_scope_cache=False always asks Keycloak, for the CSV download: it is
        a single request with nothing to amortise, and the one that would leak
        the whole dataset if a stale grant were trusted (SPEED-1969).

        Returns (data_product, bucket_name, parquet_path, has_full_access, None)
        on success, or (None, None, None, None, error_response) on failure.

        has_full_access distinguishes a real consumer/owner/editor from a
        viewer who only sees data because enable_preview is on — the latter
        must stay capped to a small sample regardless of pagination params
        (see PREVIEW_ONLY_ROW_CAP in preview()/download_preview()).
        """
        current_user = get_current_user(request)
        if current_user is None:
            return (
                None,
                None,
                None,
                None,
                Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED),
            )

        # The Keycloak UMA permission check (~200ms+ round trip) is the single
        # biggest cost of a preview request, and preview interactions (sort/
        # page/search) can fire many of these in quick succession. Cache the
        # granted scopes briefly per (user, data product) — scoped to this
        # method only, not the shared get_user_dp_permissions/
        # user_has_dp_permission used for real authorization elsewhere. Grant
        # changes drop the entries, see data_product.preview_access_cache.
        cache_key = preview_scope_cache_key(current_user["id"], pk)
        cached_scope_values = cache.get(cache_key) if use_scope_cache else None
        if cached_scope_values is not None:
            granted_scopes = [DataProductScope(v) for v in cached_scope_values]
        else:
            dp_permission = get_user_dp_permissions(request, pk)
            granted_scopes = dp_permission[0].scopes if dp_permission else []
            cache.set(cache_key, [s.value for s in granted_scopes], timeout=PREVIEW_ACCESS_CACHE_TTL)

        # Must at least be a viewer
        if DataProductScope.VIEW not in granted_scopes:
            return None, None, None, None, Response({"message": "Unauthorized"}, status=status.HTTP_403_FORBIDDEN)

        try:
            data_product = DataProduct.objects.get(id=pk)
        except DataProduct.DoesNotExist:
            return (
                None,
                None,
                None,
                None,
                Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND),
            )

        # enable_preview only gates the public "preview before requesting access"
        # flow for viewers without real access — owners/editors/consumers can
        # always see their own data.
        has_full_access = bool(
            {DataProductScope.OWN, DataProductScope.EDIT, DataProductScope.CONSUME} & set(granted_scopes)
        )
        if not has_full_access and not getattr(data_product, "enable_preview", False):
            return (
                None,
                None,
                None,
                None,
                Response({"error": "Preview disabled for this data product"}, status=status.HTTP_403_FORBIDDEN),
            )

        # Locate a parquet file in MinIO for this data product
        bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
        prefix = f"{data_product.owner_id}/{data_product.name}/"
        parquet_path = None
        try:
            objects = client.list_objects(bucket_name, prefix=prefix, recursive=True)
            for obj in objects:
                if obj.object_name.lower().endswith(".parquet"):
                    parquet_path = obj.object_name
                    break
        except S3Error as e:
            logger.error(f"MinIO error while listing objects: {e}")
            return (
                None,
                None,
                None,
                None,
                Response({"error": "Failed to access storage"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR),
            )

        if not parquet_path:
            return (
                None,
                None,
                None,
                None,
                Response({"error": "No parquet output found for this data product"}, status=status.HTTP_404_NOT_FOUND),
            )

        return data_product, bucket_name, parquet_path, has_full_access, None

    def _mask_sensitive_dataframe(self, df, data_product):
        """See ``data_product.masking.mask_sensitive_dataframe``."""
        return mask_sensitive_dataframe(df, data_product)

    @swagger_auto_schema(
        operation_summary="Preview a page of the data product output",
        operation_description=(
            "Returns a bounded, paginated sample of the product's latest parquet output "
            "along with column names and types. Supports search and sorting. "
            "page_size is capped to keep this a preview, not a full data export."
        ),
        tags=["Data Products"],
        manual_parameters=[
            openapi.Parameter("page", openapi.IN_QUERY, type=openapi.TYPE_INTEGER, default=1),
            openapi.Parameter("page_size", openapi.IN_QUERY, type=openapi.TYPE_INTEGER, default=10),
            openapi.Parameter("search", openapi.IN_QUERY, type=openapi.TYPE_STRING),
            openapi.Parameter("sort_by", openapi.IN_QUERY, type=openapi.TYPE_STRING),
            openapi.Parameter(
                "sort_dir", openapi.IN_QUERY, type=openapi.TYPE_STRING, enum=["asc", "desc"], default="asc"
            ),
        ],
        responses={200: "Preview returned", 403: "Preview disabled", 404: "Not found"},
        security=[{"Bearer": []}],
    )
    @_cached_team_org_membership_required
    def preview(self, request, pk=None):
        try:
            data_product, bucket_name, parquet_path, has_full_access, err = self._resolve_preview_access(request, pk)
            if err:
                return err

            # Preview is bounded (not a full export): page_size is capped even
            # though pagination/search/sort are now real, server-side operations.
            # A preview-only viewer (enable_preview, no real grant) is capped
            # much harder — see PREVIEW_ONLY_ROW_CAP.
            MAX_PAGE_SIZE = 100 if has_full_access else self.PREVIEW_ONLY_ROW_CAP
            try:
                page_number = max(1, int(request.GET.get("page", 1)))
            except (TypeError, ValueError):
                page_number = 1
            try:
                page_size = int(request.GET.get("page_size", 10))
            except (TypeError, ValueError):
                page_size = 10
            page_size = min(max(1, page_size), MAX_PAGE_SIZE)
            search_query = (request.GET.get("search") or "").strip()
            sort_by = (request.GET.get("sort_by") or "").strip()
            sort_dir = (request.GET.get("sort_dir") or "asc").strip().lower()

            try:
                obj = client.get_object(bucket_name, parquet_path)
                parquet_bytes = obj.read()
                df = pd.read_parquet(io.BytesIO(parquet_bytes))
            except Exception as e:
                logger.error(f"Failed to read parquet for preview: {e}")
                return Response(
                    {"error": "Failed to read data for preview"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
                )

            # Build columns with dtypes from the untouched frame (before masking).
            columns = []
            for col in df.columns:
                columns.append({"name": str(col), "dtype": str(df[col].dtype)})
            total_rows = int(df.shape[0]) if hasattr(df, "shape") else None
            total_columns = int(df.shape[1]) if hasattr(df, "shape") else len(columns)

            # Mask sensitive fields if tagged as PII at product level. Mask BEFORE
            # search/sort so masked columns can't be used to fish for real values.
            working_df, mask_sensitive = self._mask_sensitive_dataframe(df, data_product)

            working_df = apply_preview_filters(
                working_df,
                has_full_access=has_full_access,
                search_query=search_query,
                sort_by=sort_by,
                sort_dir=sort_dir,
                row_cap=self.PREVIEW_ONLY_ROW_CAP,
            )

            filtered_row_count = int(working_df.shape[0])
            total_pages = max(1, (filtered_row_count + page_size - 1) // page_size)
            page_number = min(page_number, total_pages)
            start = (page_number - 1) * page_size
            page_df = working_df.iloc[start : start + page_size]

            # Ensure JSON serializable, coerce datetimes
            try:
                rows = json.loads(page_df.to_json(orient="records", date_format="iso"))
            except Exception:
                rows = json.loads(page_df.astype(str).to_json(orient="records"))

            data = {
                "columns": columns,
                "rows": rows,
                "row_count": len(rows),
                "page": page_number,
                "page_size": page_size,
                "total_pages": total_pages,
                "filtered_row_count": filtered_row_count,
                "total_rows": total_rows,
                "total_columns": total_columns,
                "source": "parquet",
                "masked": mask_sensitive,
            }
            return Response(data, status=status.HTTP_200_OK)
        except Exception as e:
            logger.exception("Unexpected error in preview endpoint")
            return Response({"error": f"Unexpected error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @swagger_auto_schema(
        operation_summary="Download the previewed data as CSV",
        operation_description=(
            "Exports the same (masked, optionally searched/sorted) data as the preview "
            "endpoint, as a CSV attachment. Unlike preview, this is not page-limited — "
            "it downloads every row currently matching the search, respecting sensitive-"
            "field masking."
        ),
        tags=["Data Products"],
        manual_parameters=[
            openapi.Parameter("search", openapi.IN_QUERY, type=openapi.TYPE_STRING),
            openapi.Parameter("sort_by", openapi.IN_QUERY, type=openapi.TYPE_STRING),
            openapi.Parameter(
                "sort_dir", openapi.IN_QUERY, type=openapi.TYPE_STRING, enum=["asc", "desc"], default="asc"
            ),
        ],
        responses={200: "CSV file", 403: "Preview disabled", 404: "Not found"},
        security=[{"Bearer": []}],
    )
    @_cached_team_org_membership_required
    def download_preview(self, request, pk=None):
        try:
            data_product, bucket_name, parquet_path, has_full_access, err = self._resolve_preview_access(
                request, pk, use_scope_cache=False
            )
            if err:
                return err

            search_query = (request.GET.get("search") or "").strip()
            sort_by = (request.GET.get("sort_by") or "").strip()
            sort_dir = (request.GET.get("sort_dir") or "asc").strip().lower()

            try:
                obj = client.get_object(bucket_name, parquet_path)
                parquet_bytes = obj.read()
                df = pd.read_parquet(io.BytesIO(parquet_bytes))
            except Exception as e:
                logger.error(f"Failed to read parquet for preview download: {e}")
                return Response(
                    {"error": "Failed to read data for preview"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
                )

            working_df, _mask_sensitive = self._mask_sensitive_dataframe(df, data_product)

            # Same hard cap as preview(): a viewer here only via enable_preview
            # (no real own/edit/consume grant) never gets more than a small
            # sample, even through the "download everything matching" export.
            working_df = apply_preview_filters(
                working_df,
                has_full_access=has_full_access,
                search_query=search_query,
                sort_by=sort_by,
                sort_dir=sort_dir,
                row_cap=self.PREVIEW_ONLY_ROW_CAP,
            )

            csv_buffer = io.StringIO()
            sanitize_dataframe_for_csv(working_df).to_csv(csv_buffer, index=False)
            csv_bytes = csv_buffer.getvalue().encode("utf-8")

            http_response = HttpResponse(csv_bytes, content_type="text/csv")
            http_response["Content-Disposition"] = f'attachment; filename="{data_product.name}_preview.csv"'
            http_response["Content-Length"] = len(csv_bytes)
            return http_response
        except Exception as e:
            logger.exception("Unexpected error in preview download endpoint")
            return Response({"error": f"Unexpected error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @swagger_auto_schema(
        operation_summary="Check data product name availability",
        operation_description="Returns whether the given name is valid and available.",
        tags=["Data Products"],
        manual_parameters=[
            openapi.Parameter(
                "name", openapi.IN_QUERY, type=openapi.TYPE_STRING, required=True, description="Name to check"
            ),
        ],
        responses={
            200: openapi.Schema(
                type=openapi.TYPE_OBJECT,
                properties={
                    "valid": openapi.Schema(type=openapi.TYPE_BOOLEAN),
                    "exists": openapi.Schema(type=openapi.TYPE_BOOLEAN),
                    "message": openapi.Schema(type=openapi.TYPE_STRING),
                },
            )
        },
    )
    @team_org_membership_required
    def check_name(self, request):
        """
        Check if a data product name is available
        """
        name = request.query_params.get("name", "").strip()
        if not name:
            return Response({"message": "Name parameter is required"}, status=status.HTTP_400_BAD_REQUEST)
        if not self.permitted_characters_regex.match(name):
            return Response(
                {"valid": False, "exists": None, "message": "Name contains invalid characters"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        name_exists = DataProduct.objects.filter(name__iexact=name).exists()
        return Response(
            {
                "valid": True,
                "exists": name_exists,
                "message": "Name already taken" if name_exists else "Name is available",
            },
            status=status.HTTP_200_OK,
        )

    @team_org_membership_required
    @swagger_auto_schema(
        operation_summary="Create a lightweight data product",
        tags=["Data Products"],
        request_body=LightweightDataProductSerializer,
        responses={201: DataProductSerializer()},
    )
    @action(detail=False, methods=["post"], url_path="create-lightweight")
    @team_org_membership_required
    def create_lightweight(self, request):
        """Create a lightweight data product with minimal required fields"""
        try:
            current_user = get_current_user(request)
            if current_user is None:
                return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)

            payload = request.data.copy() if hasattr(request.data, "copy") else dict(request.data or {})

            # Enforce unique DataProduct name (case-insensitive) before proceeding
            name_value = (payload.get("name") or "").strip()
            if not name_value:
                return Response(
                    {"status": "error", "message": "name is required"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if DataProduct.objects.filter(name__iexact=name_value).exists():
                return Response(
                    {"status": "error", "message": f"DataProduct '{name_value}' already exists"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # The data contract may be sent at the top level or nested in output_ports[*].
            try:
                data_contract_id = take_data_contract_reference(payload)
            except MalformedOutputPorts:
                return Response(
                    {"status": "error", "message": "output_ports must be a list of objects."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            except DataContractReferenceError as exc:
                return Response({"status": "error", "message": exc.message}, status=exc.status_code)
            if not data_contract_id:
                return Response(
                    {"status": "error", "message": "data_contract_id is required"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if not DataContract.objects.filter(id=data_contract_id).exists():
                return Response(
                    {"status": "error", "message": "DataContract not found"},
                    status=status.HTTP_404_NOT_FOUND,
                )

            # SPEED-920: attaching a contract requires owning it.
            if not caller_owns_contract(current_user["id"], data_contract_id):
                return Response(
                    {"status": "error", "message": "You do not have permission to use this data contract."},
                    status=status.HTTP_403_FORBIDDEN,
                )

            # Validate and create the data product. The team's id must resolve
            # to one of the caller's own memberships (SPEED-821) — the name,
            # organization and any members the client sent are discarded and
            # replaced with server-verified values.
            submitted_team = payload.get("team") or {}
            if not isinstance(submitted_team, dict):
                return Response(
                    {"status": "error", "message": "Invalid team payload."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            raw_team_id = submitted_team.get("id")
            submitted_team_id = str(raw_team_id).strip() if raw_team_id is not None else ""
            if not submitted_team_id:
                return Response(
                    {"status": "error", "message": "Team is required."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            owned_team = resolve_owned_team(current_user["id"], submitted_team_id)
            if owned_team is None:
                return Response(
                    {"status": "error", "message": "User not member of the specified team."},
                    status=status.HTTP_403_FORBIDDEN,
                )

            owner_member = {
                "id": str(current_user["id"]),
                "name": current_user.get("name") or current_user.get("username", "Unknown"),
                "role": "owner",
            }
            owner_username = str(current_user.get("username") or current_user.get("preferred_username") or "").strip()
            if owner_username:
                owner_member["username"] = owner_username
            payload["team"] = {
                "id": owned_team["id"],
                "name": owned_team.get("name") or "",
                "members": [owner_member],
            }
            # Unconditional, matching the full create path: the caller's
            # organization is always server-verified, never client-sent.
            payload["organization"] = str(owned_team.get("organization") or "")

            serializer = LightweightDataProductSerializer(data=payload, context={"owner_id": current_user["id"]})
            if not serializer.is_valid():
                return Response(
                    {"status": "error", "errors": serializer.errors},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            try:
                with transaction.atomic():
                    data_product = serializer.save(
                        version="1.0.0", data_contract_version=latest_data_contract_version(data_contract_id)
                    )
            except DataContractReferenceError as exc:
                return Response({"status": "error", "message": exc.message}, status=exc.status_code)
            create_governing_contract_binding(data_product, current_user["id"])
            # The row is committed from here on, whatever the steps below say next.
            hooks.metadata_changed_on_commit("product", data_product.id, "created")

            # Use the pipeline name provided in the request
            if not getattr(data_product, "data_pipeline", None):
                return Response(
                    {"status": "error", "message": "data_pipeline is required"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            log_data_product_created(
                data_product_id=data_product.id,
                request=request,
                user_id=current_user["id"],
                metadata={
                    "data_product_name": data_product.name,
                    "team": data_product.team,
                    "organization": data_product.organization,
                    "access_type": data_product.access_type,
                },
            )

            # Upload YAML metadata to MinIO (same as standard create flow)
            try:
                bucket_name = os.getenv("DATA_PRODUCTS_BUCKET") or "data-products"
                if not client.bucket_exists(bucket_name):
                    client.make_bucket(bucket_name)
                yaml_generator = DataProductYamlGenerator()
                yaml_string = yaml_generator.generateDataProductYaml(data_product)
                yaml_content = yaml_string.encode("utf-8")
                yaml_file = io.BytesIO(yaml_content)
                object_name = f"{current_user['id']}/{data_product.name}/{data_product.name}.yaml"
                client.put_object(
                    bucket_name=bucket_name,
                    object_name=object_name,
                    data=yaml_file,
                    length=len(yaml_content),
                    content_type="application/x-yaml",
                    metadata={"uploaded": f"{timezone.now()}"},
                )
            except S3Error as minio_e:
                logger.warning(
                    "Lightweight DP created but YAML upload to MinIO failed: %s",
                    minio_e,
                    exc_info=True,
                )

            try:
                trigger_keycloak_resource_creation(data_product, current_user["id"])
                trigger_notify_users_of_data_product_creation(data_product, current_user, self.notification_service)
            except Exception as hook_e:
                logger.warning(
                    "Lightweight DP created but post-create hooks failed: %s",
                    hook_e,
                    exc_info=True,
                )

            response_data = {
                "status": "success",
                "data_product": DataProductSerializer(data_product).data,
            }
            superset_root_url, _api_base = compute_superset_urls()
            if superset_root_url:
                response_data["superset_root_url"] = superset_root_url

            return Response(response_data, status=status.HTTP_201_CREATED)

        except Exception as e:
            logger.error("Error creating lightweight data product: %s", str(e), exc_info=True)
            return Response(
                {"status": "error", "message": str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @swagger_auto_schema(
        operation_summary="Batch fetch DAG run status",
        operation_description="Returns the latest Airflow DAG run state for each named data product.",
        tags=["Data Products"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["names"],
            properties={
                "names": openapi.Schema(
                    type=openapi.TYPE_ARRAY,
                    items=openapi.Schema(type=openapi.TYPE_STRING),
                    description="List of data product names (DAG IDs)",
                ),
            },
        ),
        responses={
            200: openapi.Schema(
                type=openapi.TYPE_OBJECT, properties={"statuses": openapi.Schema(type=openapi.TYPE_OBJECT)}
            )
        },
    )
    @action(detail=False, methods=["post"], url_path="batch-dag-status")
    @team_org_membership_required
    def batch_dag_status(self, request):
        """Batch fetch latest DAG run state for multiple data product names.
        Request body: { "names": ["dp_name_1", "dp_name_2", ...] }
        Response: { "statuses": { "dp_name_1": "success|running|failed|pending|unknown", ... } }
        """
        try:
            payload = request.data or {}
            names = payload.get("names", [])
            if not isinstance(names, list):
                return Response({"error": "'names' must be a list of strings"}, status=status.HTTP_400_BAD_REQUEST)

            # Normalize and de-duplicate names
            dag_ids = []
            for n in names:
                if isinstance(n, str) and n.strip():
                    dag_ids.append(n.strip())
            dag_ids = list(dict.fromkeys(dag_ids))

            airflow = get_airflow_client()

            results = {}
            for dag_id in dag_ids:
                state = "pending"
                try:
                    resp = airflow.get(
                        f"/dags/{dag_id}/dagRuns",
                        params={"order_by": DAG_RUN_ORDER_NEWEST_FIRST, "limit": 1},
                        # Fail fast: this endpoint is polled by the data-product
                        # list, which must not hang on a slow Airflow the way the
                        # 30s shared default would.
                        timeout=8,
                    )
                    if resp.status_code == 200 and isinstance(resp.json(), dict):
                        runs = resp.json().get("dag_runs", [])
                        if runs:
                            latest = runs[0]
                            state = str(latest.get("state", "unknown")).lower() or "unknown"
                        else:
                            # No runs yet
                            state = "pending"
                    else:
                        state = "pending"
                except (AirflowError, requests.exceptions.RequestException):
                    state = "pending"
                results[dag_id] = state

            return Response({"statuses": results}, status=status.HTTP_200_OK)
        except Exception as e:
            logger.error(f"batch_dag_status error: {str(e)}", exc_info=True)
            return Response({"error": f"Unexpected error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    def _parquet_object_key(self, dp: DataProduct) -> str:
        return data_product_object_key(dp)

    def _datalens_governed_launch(self, request, dp, current_user):
        """The launch token comes from Governance, not from here.

        Signing our own payload handed DataLens a presigned object URL up
        front, which put the data outside every governance decision: no
        session to revoke, no budget reserved, nothing in the audit trail,
        and a URL that stayed valid for its whole TTL regardless. The
        governed launch reserves budget and records the session first, and
        DataLens fetches the data afterwards through the scoped exchange
        endpoint, which re-checks the session on every call.
        """
        user_id = str((current_user or {}).get("id") or "")
        if not user_id:
            return self._datalens_create_governed_launch(request, dp, current_user)

        dedupe = _DataLensLaunchDedupe(user_id, dp.id)
        reused = dedupe.cached_result()
        if reused is not None:
            return Response(reused, status=status.HTTP_200_OK)
        if dedupe.acquire():
            try:
                # A winner may have finished between our first read and the lock.
                reused = dedupe.cached_result()
                if reused is not None:
                    return Response(reused, status=status.HTTP_200_OK)
                response = self._datalens_create_governed_launch(request, dp, current_user)
                # Only a success is handed off; an error must let the retry create.
                if response.status_code == status.HTTP_200_OK:
                    dedupe.store_result(response.data)
                return response
            finally:
                dedupe.release()

        reused = dedupe.wait_for_result()
        if reused is not None:
            return Response(reused, status=status.HTTP_200_OK)
        return self._datalens_create_governed_launch(request, dp, current_user)

    def _datalens_create_governed_launch(self, request, dp, current_user):
        request_id = getattr(request, "request_id", "")
        try:
            governed_session = create_datalens_ai_session(
                data_product=dp,
                current_user=current_user,
                request_id=request_id,
            )
        except AIGovernanceError as error:
            return Response(
                {
                    "status": "error",
                    "code": error.code,
                    "message": error.message,
                    "request_id": error.request_id or request_id,
                    "retryable": error.retryable,
                },
                status=error.status_code,
            )

        launch_token = governed_session["launch_token"]
        data_lens_base_url = (
            os.getenv("DATA_LENS_PUBLIC_URL") or os.getenv("FRONTEND_NEXT_PUBLIC_DATA_LENS_URL") or ""
        ).strip()
        launch_url = ""
        if data_lens_base_url:
            launch_url = f"{data_lens_base_url}#speedymesh_launch={launch_token}"
            # A workspace launch starts empty, so tell DataLens which product to
            # open with. It is a navigation hint only: Core authorizes the
            # resulting add itself, whatever the fragment says.
            initial_product_id = governed_session.get("initial_data_product_id")
            if "workspace_id" in governed_session and initial_product_id:
                launch_url += f"&speedymesh_initial_product={quote(str(initial_product_id), safe='')}"

        payload = {
            "status": "success",
            "contract_version": governed_session["contract_version"],
            "ai_session_id": governed_session["ai_session_id"],
            "launch_token": launch_token,
            "launch_url": launch_url,
            "expires_at": governed_session["expires_at"],
            "ai_session_expires_at": governed_session["ai_session_expires_at"],
            "data_product": {
                "id": str(dp.id),
                "name": dp.name,
                "version": dp.version,
            },
        }
        # A workspace launch (datalens/2): the session is bound to the caller's
        # workspace, and the product is only where the analysis opens. Core
        # authorizes every product itself on each call, whatever this says.
        if "workspace_id" in governed_session:
            payload["workspace_id"] = governed_session["workspace_id"]
            payload["initial_data_product_id"] = governed_session["initial_data_product_id"]
        return Response(payload, status=status.HTTP_200_OK)

    @swagger_auto_schema(
        operation_summary="Create a SpeedyMesh Data Lens launch session",
        tags=["Data Products"],
        responses={
            200: "Launch payload returned",
            403: "Unauthorized",
            404: "No data",
            503: "Data Lens disabled for this deployment",
        },
        security=[{"Bearer": []}],
    )
    @team_org_membership_required
    def datalens_launch(self, request, pk=None):
        try:
            if os.getenv("DATA_LENS_ENABLED", "0").lower() not in ("1", "true", "yes"):
                return Response(
                    {
                        "status": "error",
                        "code": "DATALENS_DISABLED",
                        "message": "SpeedyMesh Data Lens is disabled for this deployment.",
                    },
                    status=status.HTTP_503_SERVICE_UNAVAILABLE,
                )

            current_user = get_current_user(request)
            if current_user is None:
                return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)

            permissions = get_user_dp_permissions(request, pk)
            access_scope = select_datalens_access_scope(
                scope for permission in permissions if str(permission.id) == str(pk) for scope in permission.scopes
            )
            if access_scope is None:
                return Response(
                    {
                        "status": "error",
                        "code": "UNAUTHORIZED",
                        "message": "You do not have permission to analyze this data product in DataLens.",
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )

            try:
                dp = DataProduct.objects.get(id=pk)
            except DataProduct.DoesNotExist:
                return Response(
                    {
                        "status": "error",
                        "code": "DATA_PRODUCT_NOT_FOUND",
                        "message": "Data product not found.",
                    },
                    status=status.HTTP_404_NOT_FOUND,
                )

            bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
            object_key = self._parquet_object_key(dp)

            try:
                stat = client.stat_object(bucket_name, object_key)
            except S3Error as e:
                code = getattr(e, "code", "") or ""
                if code in ("NoSuchKey", "NoSuchObject", "NotFound"):
                    return Response(
                        {
                            "status": "error",
                            "code": "NO_DATA",
                            "message": "No available data was found for this data product.",
                            "object_key": object_key,
                        },
                        status=status.HTTP_404_NOT_FOUND,
                    )
                logger.error("MinIO error during DataLens launch: %s", str(e), exc_info=True)
                return Response(
                    {
                        "status": "error",
                        "code": "STORAGE_ERROR",
                        "message": "DataLens could not access the data product storage.",
                    },
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

            if not stat.size or stat.size <= 0:
                return Response(
                    {
                        "status": "error",
                        "code": "NO_DATA",
                        "message": "The data product output is empty, so DataLens cannot be opened for it yet.",
                        "object_key": object_key,
                    },
                    status=status.HTTP_404_NOT_FOUND,
                )

            # Opt-in governed launch (features.ai_fabric_datalens). The #1271
            # scope gate above has already run for both paths; the flag only
            # picks who issues the launch token. Off (the default) keeps the
            # portal-signed launch below exactly as it was.
            if governed_datalens_enabled():
                return self._datalens_governed_launch(request, dp, current_user)

            try:
                source_url = client.presigned_get_object(bucket_name, object_key, expires=DATALENS_HANDOFF_TTL)
            except S3Error:
                logger.error("Failed to create DataLens presigned URL", exc_info=True)
                return Response(
                    {
                        "status": "error",
                        "code": "PRESIGN_FAILED",
                        "message": "DataLens could not prepare a secure data handoff URL.",
                    },
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

            expires_at = int((timezone.now() + DATALENS_HANDOFF_TTL).timestamp())
            payload = _build_datalens_launch_payload(
                data_product=dp,
                current_user=current_user,
                bucket_name=bucket_name,
                object_key=object_key,
                source_url=source_url,
                stat=stat,
                expires_at=expires_at,
                access_scope=access_scope,
                data_contract=data_product_contract_context(
                    dp, product_scopes={permission.id: permission.scopes for permission in permissions}
                ),
            )

            secret = _get_datalens_session_secret()
            launch_token = _sign_datalens_payload(payload, secret)
            data_lens_base_url = (
                os.getenv("DATA_LENS_PUBLIC_URL") or os.getenv("FRONTEND_NEXT_PUBLIC_DATA_LENS_URL") or ""
            ).strip()
            launch_url = ""
            if data_lens_base_url:
                launch_url = f"{data_lens_base_url}#speedymesh_launch={launch_token}"

            return Response(
                {
                    "status": "success",
                    "launch_token": launch_token,
                    "launch_url": launch_url,
                    "expires_at": expires_at,
                    "data_product": {
                        "id": str(dp.id),
                        "name": dp.name,
                        "version": dp.version,
                    },
                },
                status=status.HTTP_200_OK,
            )
        except DataLensPublishError as e:
            return Response(
                {
                    "status": "error",
                    "code": e.code,
                    "message": e.message,
                },
                status=e.status_code,
            )
        except Exception as e:
            logger.error("Unexpected DataLens launch error: %s", str(e), exc_info=True)
            return Response(
                {
                    "status": "error",
                    "code": "DATALENS_LAUNCH_FAILED",
                    "message": "DataLens launch failed unexpectedly.",
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @swagger_auto_schema(
        operation_summary="Consume a SpeedyMesh Data Lens launch token",
        operation_description=(
            "Validates the portal-signed launch token (signature, expiry, data "
            "product binding) and atomically consumes its nonce so the same "
            "token cannot establish a second session. Returns the trusted "
            "session context DataLens should store. DataLens calls this once "
            "with the token from ?speedymesh_launch=<token> instead of trusting "
            "the token locally."
        ),
        tags=["Data Products"],
        responses={200: "Launch session established", 401: "Invalid/expired/replayed token"},
        security=[],
    )
    def datalens_consume_launch(self, request, pk=None):
        if governed_datalens_enabled():
            return _legacy_datalens_closed_response()
        try:
            try:
                dp = DataProduct.objects.get(id=pk)
            except DataProduct.DoesNotExist:
                return Response(
                    {
                        "status": "error",
                        "code": "DATA_PRODUCT_NOT_FOUND",
                        "message": "Data product not found.",
                    },
                    status=status.HTTP_404_NOT_FOUND,
                )

            # Token-in-body/header only: never accept it from the query string here,
            # or the bearer would land in backend access logs (SPEED-988 analog).
            # DataLens POSTs the ?speedymesh_launch=<token> value in the body.
            token = (
                request.META.get("HTTP_X_SPEEDYMESH_DATALENS_TOKEN")
                or (request.data.get("launch_token") if hasattr(request.data, "get") else None)
                or (request.data.get("datalens_token") if hasattr(request.data, "get") else None)
            )
            secret = _get_datalens_session_secret()
            proof = verify_datalens_launch_token(token, secret, str(dp.id), consume=True)
            if not datalens_user_has_consume_access(proof["user_id"], dp):
                return Response(
                    {
                        "status": "error",
                        "code": "UNAUTHORIZED",
                        "message": "You no longer have permission to consume this data product.",
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )
            return Response(
                {
                    "status": "success",
                    "session": {
                        "data_product_id": str(dp.id),
                        "data_product": {
                            "id": str(dp.id),
                            "name": dp.name,
                        },
                        "user_id": proof["user_id"],
                        "username": proof.get("username"),
                        "email": proof.get("email"),
                        "user": proof.get("user"),
                    },
                },
                status=status.HTTP_200_OK,
            )
        except DataLensPublishError as e:
            return Response(
                {
                    "status": "error",
                    "code": e.code,
                    "message": e.message,
                },
                status=e.status_code,
            )
        except Exception:
            logger.error("Unexpected DataLens launch-consume error", exc_info=True)
            return Response(
                {
                    "status": "error",
                    "code": "DATALENS_LAUNCH_FAILED",
                    "message": "DataLens launch failed unexpectedly.",
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @swagger_auto_schema(
        operation_summary="Publish a DataLens chart to Superset",
        tags=["Data Products"],
        responses={200: "Superset chart created", 401: "Unauthorized", 403: "Forbidden", 422: "Unsupported chart"},
        security=[{"Bearer": []}],
    )
    def datalens_publish_chart(self, request, pk=None):
        try:
            try:
                dp = DataProduct.objects.get(id=pk)
            except DataProduct.DoesNotExist:
                return Response(
                    {
                        "status": "error",
                        "code": "DATA_PRODUCT_NOT_FOUND",
                        "message": "Data product not found.",
                    },
                    status=status.HTTP_404_NOT_FOUND,
                )

            auth_header = request.META.get("HTTP_AUTHORIZATION", "")
            has_bearer = auth_header.lower().startswith("bearer ")
            superset_api = None
            if has_bearer:
                current_user = get_current_user(request)
                if current_user is None:
                    return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)
                username = current_user.get("username")
                user_id = current_user.get("id")
                if not username or not user_id:
                    return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)
                if not user_has_dp_permission(request, pk, DataProductScope.CONSUME):
                    return Response(
                        {
                            "status": "error",
                            "code": "UNAUTHORIZED",
                            "message": "You do not have permission to publish charts for this data product.",
                        },
                        status=status.HTTP_403_FORBIDDEN,
                    )
                superset_api = SupersetUserTokenAPI(username, expected_sub=user_id)
            else:
                token = request.META.get("HTTP_X_SPEEDYMESH_DATALENS_TOKEN") or request.data.get("datalens_token")
                secret = _get_datalens_session_secret()
                proof = verify_datalens_publish_token(token, secret, str(pk))
                if not datalens_user_has_consume_access(proof["user_id"], dp):
                    return Response(
                        {
                            "status": "error",
                            "code": "UNAUTHORIZED",
                            "message": "You no longer have permission to consume this data product.",
                        },
                        status=status.HTTP_403_FORBIDDEN,
                    )
                superset_api = SupersetUserTokenAPI(
                    datalens_superset_requested_subject(proof), expected_sub=proof["user_id"]
                )

            chart_request = request.data.get("chart") or request.data
            normalize_chart_request(chart_request)

            superset_root_url, fallback_api_base = compute_superset_urls()
            superset_api_base = (os.getenv("SUPERSET_BASE_URL") or fallback_api_base or "").strip()
            if not superset_api_base:
                return Response(
                    {
                        "status": "error",
                        "code": "SUPERSET_NOT_CONFIGURED",
                        "message": "Superset API base URL is not configured.",
                    },
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

            client = SupersetChartClient(superset_api_base, superset_root_url, api=superset_api)
            try:
                dataset = client.find_dataset_by_table_name(dp.name)
                chart_payload = build_superset_chart_payload(
                    chart_request=chart_request,
                    dataset_id=int(dataset["id"]),
                    dataset_name=dataset.get("table_name") or dp.name,
                    data_product_name=dp.name,
                    dataset=dataset,
                )
                created_chart = client.create_chart(chart_payload)
            finally:
                # Release the impersonation session once the Superset call has
                # finished, so a governed publish never leaves a Keycloak
                # session open until it expires (SPEED-1822).
                superset_api.release()

            return Response(
                {
                    "status": "success",
                    "chart": {
                        "id": created_chart["id"],
                        "url": created_chart["url"],
                        "name": chart_payload["slice_name"],
                    },
                    "dataset": {
                        "id": int(dataset["id"]),
                        "name": dataset.get("table_name") or dp.name,
                        "url": dataset.get("explore_url"),
                    },
                },
                status=status.HTTP_200_OK,
            )
        except DataLensPublishError as e:
            return Response(
                {
                    "status": "error",
                    "code": e.code,
                    "message": e.message,
                },
                status=e.status_code,
            )
        except Exception as e:
            logger.error("Unexpected DataLens Superset publish error: %s", str(e), exc_info=True)
            return Response(
                {
                    "status": "error",
                    "code": "DATALENS_PUBLISH_FAILED",
                    "message": "DataLens could not publish this chart to Superset.",
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @swagger_auto_schema(
        operation_summary="Check if the data product has a non-empty Parquet file",
        operation_description=(
            "Returns has_data=true if a Parquet object exists and size>0 in MinIO "
            "at owner_id/{name}/{name}.parquet. Uses stat_object (metadata-only, no download)."
        ),
        tags=["Data Products"],
        responses={
            200: openapi.Schema(
                type=openapi.TYPE_OBJECT,
                properties={
                    "has_data": openapi.Schema(type=openapi.TYPE_BOOLEAN),
                    "object_key": openapi.Schema(type=openapi.TYPE_STRING),
                    "size": openapi.Schema(type=openapi.TYPE_INTEGER),
                    "last_modified": openapi.Schema(type=openapi.TYPE_STRING, format="date-time"),
                },
            )
        },
    )
    @team_org_membership_required
    def has_data(self, request, pk=None):
        """
        Fast check (no download) to see if the expected Parquet object exists in MinIO and is non-empty.
        """
        # VIEW, matching get() and preview() on this ViewSet. The answer and the
        # object key it returns describe someone's data product, and that key
        # embeds the owner id and the product name (SPEED-883).
        if not user_has_dp_permission(request, pk, DataProductScope.VIEW):
            return Response({"message": "Unauthorized"}, status=status.HTTP_403_FORBIDDEN)
        try:
            dp = DataProduct.objects.get(id=pk)
        except DataProduct.DoesNotExist:
            return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)

        object_key = self._parquet_object_key(dp)
        bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")

        try:
            stat = client.stat_object(bucket_name, object_key)
            has_data = (stat.size or 0) > 0
            return Response(
                {
                    "has_data": has_data,
                    "object_key": object_key,
                    "size": stat.size,
                    "last_modified": getattr(stat, "last_modified", None),
                },
                status=status.HTTP_200_OK,
            )

        except S3Error as e:
            code = getattr(e, "code", "") or ""
            if code in ("NoSuchKey", "NoSuchObject", "NotFound"):
                return Response({"has_data": False, "object_key": object_key}, status=status.HTTP_200_OK)
            logger.error(f"MinIO error during has-data check: {str(e)}", exc_info=True)
            return Response({"error": f"MinIO error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        except Exception as e:
            logger.error(f"Unexpected error in has-data: {str(e)}", exc_info=True)
            return Response({"error": f"Unexpected error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @swagger_auto_schema(
        operation_summary="Create a data product",
        operation_description="Creates a new data product, uploads a YAML to MinIO, and provisions Keycloak resources.",
        tags=["Data Products"],
        request_body=DataProductSerializer,
        responses={
            201: DataProductSerializer(),
            400: "Validation error or name already exists",
            401: "Not authenticated",
            500: "MinIO error",
        },
    )
    @team_org_membership_required
    def create(self, request):
        current_user = get_current_user(request)
        if current_user is None:
            return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)
        bucket_name = os.getenv("DATA_PRODUCTS_BUCKET") or "data-products"
        name = (request.data.get("name") or "").strip()

        if DataProduct.objects.filter(name__iexact=name).exists():
            return Response({"message": f"DataProduct '{name}' already exists."}, status=status.HTTP_400_BAD_REQUEST)
        if not self.permitted_characters_regex.match(name):
            return Response(
                {"message": "DataProduct name contains invalid characters."}, status=status.HTTP_400_BAD_REQUEST
            )

        try:
            # Ensure bucket exists
            if not client.bucket_exists(bucket_name):
                client.make_bucket(bucket_name)
        except S3Error as e:
            return Response({"error": f"MinIO error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        # Retrieve user information from Keycloak
        owner_id = current_user["id"]
        keycloak_admin = get_keycloak_admin()

        try:
            # Get owner details
            owner_info = keycloak_admin.get_user(owner_id)
            owner_name = f"{owner_info.get('firstName')} {owner_info.get('lastName')}".strip() or "Unknown User"
            owner_username = str(owner_info.get("username") or current_user.get("username") or "").strip()
        except Exception as e:
            return Response(
                {"error": f"Failed to fetch user details from Keycloak: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        team = request.data.get("team") or {}
        if not isinstance(team, dict):
            return Response({"message": "Invalid team payload."}, status=400)
        raw_team_id = team.get("id")
        team_id = str(raw_team_id).strip() if raw_team_id is not None else ""

        if not team_id:
            return Response({"message": "Team is required."}, status=status.HTTP_400_BAD_REQUEST)

        # Resolve against the caller's real Keycloak memberships (SPEED-821) —
        # the submitted name/organization are never trusted, only the id is
        # used to find the caller's own team.
        owned_team = resolve_owned_team(owner_id, team_id)
        if owned_team is None:
            return Response({"message": "User not member of the specified team."}, status=status.HTTP_403_FORBIDDEN)

        owner_member = {"id": owner_id, "name": owner_name, "role": "owner"}
        if owner_username:
            owner_member["username"] = owner_username
        members = [owner_member]
        updated_team = {
            "id": owned_team["id"],
            "name": owned_team.get("name") or "",
            "members": members,
        }
        organization = str(owned_team.get("organization") or "")
        payload = request.data.copy() if hasattr(request.data, "copy") else dict(request.data)

        try:
            data_contract_id = take_data_contract_reference(payload)
        except MalformedOutputPorts:
            return Response(
                {"message": "output_ports must be a list of objects."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except DataContractReferenceError as exc:
            return Response({"message": exc.message}, status=exc.status_code)
        # SPEED-920: attaching a contract requires owning it.
        if data_contract_id and not caller_owns_contract(owner_id, data_contract_id):
            return Response(
                {"message": "You do not have permission to use this data contract."},
                status=status.HTTP_403_FORBIDDEN,
            )

        # Validate payload & Save DataProduct
        serializer = DataProductSerializer(data=payload, context={"owner_id": owner_id})
        # Answered here, not raised: team_org_membership_required turns any
        # exception out of this view, a ValidationError included, into a 500.
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        try:
            with transaction.atomic():
                pinned_version = latest_data_contract_version(data_contract_id) if data_contract_id else None
                data_product = serializer.save(
                    team=updated_team, organization=organization, data_contract_version=pinned_version
                )
        except DataContractReferenceError as exc:
            return Response({"message": exc.message}, status=exc.status_code)
        create_governing_contract_binding(data_product, current_user["id"])

        # Handle tags
        tags_data = request.data.get("tags", [])
        tag_objects = []
        for tag_id in tags_data:
            try:
                # Fetch existing tag by UUID
                tag = Tag.objects.get(id=tag_id)
                tag_objects.append(tag)
            except Tag.DoesNotExist:
                return Response(
                    {"tags": [f"Tag with ID '{tag_id}' does not exist."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        # Associate tags
        data_product.tags.set(tag_objects)
        # The row is committed from here on, whatever the object store says next.
        hooks.metadata_changed_on_commit("product", data_product.id, "created")

        # Generate and upload YAML to MinIO
        yaml_generator = DataProductYamlGenerator()
        yaml_string = yaml_generator.generateDataProductYaml(data_product)

        yaml_content = yaml_string.encode("utf-8")
        yaml_file = io.BytesIO(yaml_content)
        length = len(yaml_content)
        object_name = f"{owner_id}/{data_product.name}/{data_product.name}.yaml"
        yaml_file.seek(0)
        try:
            client.put_object(
                bucket_name=bucket_name,
                object_name=object_name,
                data=yaml_file,
                length=length,
                content_type="application/x-yaml",
                metadata={"uploaded": f"{timezone.now()}"},
            )
        except S3Error as e:
            logger.exception("Failed to upload data product YAML to MinIO")
            return Response(
                {"error": f"Failed to upload YAML to MinIO: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

        log_data_product_created(
            data_product_id=data_product.id,
            request=request,
            user_id=current_user["id"],
            metadata={
                "data_product_name": data_product.name,
                "team": data_product.team,
                "organization": data_product.organization,
                "access_type": data_product.access_type,
            },
        )

        trigger_keycloak_resource_creation(data_product, current_user["id"])
        trigger_notify_users_of_data_product_creation(data_product, current_user, self.notification_service)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @swagger_auto_schema(
        operation_summary="Update a data product",
        operation_description="Updates an existing data product. Bumps the patch version and re-uploads the YAML to MinIO.",
        tags=["Data Products"],
        request_body=DataProductSerializer,
        responses={
            200: DataProductSerializer(),
            400: "Invalid access type transition",
            401: "Not authenticated",
            403: "Insufficient permissions",
            404: "Data product not found",
            500: "Unexpected error",
        },
    )
    @team_org_membership_required
    def update(self, request, pk=None):
        """Update an existing DataProduct"""
        current_user = get_current_user(request)
        if current_user is None:
            return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)
        dp_permission = get_user_dp_permissions(request, pk)
        bucket_name = os.getenv("DATA_PRODUCTS_BUCKET") or "data-products"
        if not dp_permission or len(dp_permission) != 1 or DataProductScope.EDIT not in dp_permission[0].scopes:
            return Response(
                {"message": "Unauthorized: You do not have permission to edit this DataProduct."},
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            data_product = DataProduct.objects.get(id=pk)
        except DataProduct.DoesNotExist:
            return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)

        # Access type transition guards
        requested_access = request.data.get("access_type")
        # If the data product is public, the user cannot edit it to become private or team only
        if data_product.access_type == "public" and requested_access and requested_access != "public":
            return Response(
                {"error": "DataProduct is public, you cannot edit its access type"}, status=status.HTTP_400_BAD_REQUEST
            )
        # If the data product is team-only, it cannot be changed to private (only to public)
        if data_product.access_type == "teamonly" and requested_access == "private":
            return Response(
                {
                    "error": "DataProduct with team-only access cannot be changed to private. Only change to public is allowed."
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        payload = request.data.copy() if hasattr(request.data, "copy") else dict(request.data)
        try:
            requested_contract_id = take_data_contract_reference(payload)
        except MalformedOutputPorts:
            return Response(
                {"message": "output_ports must be a list of objects."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except DataContractReferenceError as exc:
            return Response({"message": exc.message}, status=exc.status_code)
        pinned = data_product.data_contract_version
        attach_contract_id = None
        if requested_contract_id and pinned is None:
            # SPEED-920: attaching a contract requires owning it.
            if not caller_owns_contract(current_user["id"], requested_contract_id):
                return Response(
                    {"message": "You do not have permission to use this data contract."},
                    status=status.HTTP_403_FORBIDDEN,
                )
            attach_contract_id = requested_contract_id
        elif requested_contract_id and str(pinned.data_contract_id) != requested_contract_id:
            # Moving a product to another data contract or version is a separate, explicit upgrade.
            return Response(
                {"message": "A data product's data contract cannot be changed."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Names are unique in any case.
        new_name = payload.get("name")
        if (
            isinstance(new_name, str)
            and new_name != data_product.name
            and DataProduct.objects.filter(name__iexact=new_name.strip()).exclude(id=data_product.id).exists()
        ):
            return Response(
                {"message": f"A data product named '{new_name.strip()}' already exists."},
                status=status.HTTP_409_CONFLICT,
            )

        serializer = DataProductSerializer(
            data_product, data=payload, partial=True, context={"owner_id": current_user["id"]}
        )
        # Answered here, not raised: see create().
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        # bump patch on update
        major, minor, patch = self.parse_version(data_product.version)
        new_version = f"{major}.{minor}.{patch + 1}"

        if request.data.get("access_type") and data_product.access_type != request.data["access_type"]:
            update_dp_access_type_in_keycloak(data_product, request.data["access_type"])
            refresh_superset_roles(everyone=True)

        try:
            with transaction.atomic():
                extra = {}
                if attach_contract_id:
                    extra["data_contract_version"] = latest_data_contract_version(attach_contract_id)
                updated_product = serializer.save(version=new_version, last_update=timezone.now(), **extra)
        except DataContractReferenceError as exc:
            return Response({"message": exc.message}, status=exc.status_code)
        except Exception as e:
            logger.exception("Failed to update data product")
            return Response(
                {"error": f"An error occurred during update: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
        hooks.metadata_changed_on_commit("product", updated_product.id, "updated")
        # Generate and upload new YAML version to MinIO
        try:
            if not client.bucket_exists(bucket_name):
                client.make_bucket(bucket_name)

            yaml_generator = DataProductYamlGenerator()

            yaml_string = yaml_generator.generateDataProductYaml(updated_product)

            yaml_content = yaml_string.encode("utf-8")
            yaml_file = io.BytesIO(yaml_content)
            length = len(yaml_content)
            object_name = f"{updated_product.owner_id}/{updated_product.name}/{updated_product.name}.yaml"
            yaml_file.seek(0)

            client.put_object(
                bucket_name=bucket_name,
                object_name=object_name,
                data=yaml_file,
                length=length,
                content_type="application/x-yaml",
                metadata={"uploaded": f"{timezone.now()}"},
            )

            logger.info(f"Successfully uploaded updated YAML to MinIO for {updated_product.name}")

        except (S3Error, Exception) as e:
            error_type = "S3Error" if isinstance(e, S3Error) else "Error"
            logger.exception("Failed to upload updated data product YAML (%s)", error_type)

        return Response(DataProductSerializer(updated_product).data, status=status.HTTP_200_OK)

    @swagger_auto_schema(
        operation_summary="Delete a data product",
        operation_description="Deletes a data product and cleans up Airflow, Superset, and MinIO resources. Only private or team-only products can be deleted.",
        tags=["Data Products"],
        responses={
            202: "Deleted; external cleanup pending",
            204: "Deleted successfully",
            401: "Not authenticated",
            403: "Forbidden",
            404: "Data product not found",
            409: "Database deletion refused; external resources unchanged",
            500: "Deletion failed",
        },
    )
    @team_org_membership_required
    def destroy(self, request, pk=None):
        """Delete a DataProduct and all its versions from MinIO with role-based access control"""
        """Delete related Airflow DAG and Superset dataset """
        current_user = get_current_user(request)
        if current_user is None:
            return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)

        # Every other addressed action in this viewset asks Keycloak whether this
        # caller holds the scope for THIS product: get and preview and has_data
        # ask for view, update for edit, datalens_launch for consume. Deleting
        # asked for nothing, so membership in any team was enough to destroy
        # another tenant's product, its Superset dataset, its Airflow DAG and
        # its stored objects. Deleting is the most destructive of the set, so it
        # takes the strongest scope.
        if not user_has_dp_permission(request, pk, DataProductScope.OWN):
            # Keycloak may not know about this product yet. The UMA resource
            # that carries `own` is created by a daemon thread after the create
            # transaction commits (data_product/tasks.py), failures are only
            # logged, and the portal offers delete straight away. So a product
            # can exist for a moment, or permanently if that thread failed,
            # with nothing to ask about.
            #
            # The recorded owner closes exactly that window and no more: it is
            # written into the product in the same request that created it, and
            # a stranger is neither the owner nor able to change the team of a
            # product they cannot edit.
            if not _caller_is_recorded_owner(pk, current_user):
                return Response(
                    {"message": "Unauthorized: You do not have permission to delete this DataProduct."},
                    status=status.HTTP_403_FORBIDDEN,
                )

        try:
            data_product = DataProduct.objects.get(id=pk)
        except DataProduct.DoesNotExist:
            return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)

        # Validate access requirements
        if data_product.access_type not in ["private", "teamonly"]:
            return Response(
                {"error": "Only private or team data products can be deleted"}, status=status.HTTP_403_FORBIDDEN
            )

        original_access = data_product.access_type
        # The stored objects live under the OWNER's prefix. Reading it from the
        # caller instead was the same confusion that let a stranger delete this
        # row: it removed nothing belonging to the product and, when the caller
        # happened to own a product of the same name, removed theirs.
        #
        # owner_id and team_id are derived from the team JSON and raise when it
        # carries no owner or no id. A row like that cannot be cleaned up, since
        # nothing can say where its objects are, so say that instead of letting
        # the exception surface as an unexplained 500.
        try:
            owner_id = data_product.owner_id
            team_id = data_product.team_id
        except ValidationError:
            logger.error(
                "Refusing to delete data product %s: its team records no owner or no id",
                pk,
            )
            return Response(
                {"error": "This data product records no owner and cannot be deleted; repair its team first"},
                status=status.HTTP_409_CONFLICT,
            )
        try:
            # A durable transaction must finish before any irreversible external
            # request. This also catches deferred foreign keys at commit time.
            with transaction.atomic(durable=True):
                data_product = DataProduct.objects.select_for_update().get(id=pk)
                if (
                    data_product.access_type != original_access
                    or data_product.owner_id != owner_id
                    or data_product.team_id != team_id
                ):
                    raise ValidationError("Data product ownership or access changed during deletion; retry")
                DataProductCleanup.objects.create(
                    data_product_id=data_product.pk,
                    name=data_product.name,
                    owner_id=owner_id,
                    bucket=os.getenv("DATA_PRODUCTS_BUCKET", "data-products"),
                )
                data_product.delete()
                hooks.metadata_changed_on_commit("product", pk, "deleted")
        except Exception:
            logger.exception("Database deletion failed for data product %s", pk)
            return Response(
                {"error": "Database deletion failed; no external resources were removed"},
                status=status.HTTP_409_CONFLICT,
            )

        log_data_product_deleted(
            data_product_id=pk,
            request=request,
            metadata={
                "data_product_name": data_product.name,
                "team": data_product.team,
                "organization": data_product.organization,
                "access_type": original_access,
            },
        )
        try:
            cleanup_data_product(pk)
        except Exception:
            logger.exception("External cleanup remains pending for data product %s", pk)
            return Response(
                {"message": "Data product deleted; resource cleanup is pending", "data_product_id": str(pk)},
                status=status.HTTP_202_ACCEPTED,
            )

        try:
            # Send notifications for team-only deletions
            if original_access == "teamonly":
                try:
                    # Get recipients (admins + members - owner)
                    keycloak_admin = get_keycloak_admin()
                    team_admins = get_team_admins(team_id)
                    edit_members = keycloak_admin.get_realm_role_members(f"{pk}_editor", query=None)
                    team_members = edit_members

                    recipient_ids = set()
                    for user in team_admins + team_members:
                        if user["id"] != owner_id:
                            recipient_ids.add(user["id"])

                    # Send notifications (translatable via metadata)
                    deleted_by = current_user.get("username", "unknown")
                    for user_id in recipient_ids:
                        self.notification_service.notify_user_sync(
                            user_id=user_id,
                            message=f"Team data product '{data_product.name}' was deleted by {deleted_by}.",
                            title="Data Product",
                            notification_type="team_deletion",
                            metadata=notification_i18n(
                                "notifications.dataProduct.title",
                                "notifications.dataProduct.deletedTeam",
                                name=data_product.name,
                                username=deleted_by,
                            ),
                        )
                except Exception as e:
                    logger.error(f"Notification error: {str(e)}", exc_info=True)

            return Response(status=status.HTTP_204_NO_CONTENT)

        except Exception as e:
            logger.error(f"Deletion process failed: {str(e)}", exc_info=True)
            return Response({"error": f"Deletion failed: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @swagger_auto_schema(
        operation_summary="List YAML versions of a data product",
        operation_description="Lists all MinIO versions of the data product's YAML metadata file.",
        tags=["Data Products"],
        responses={
            200: openapi.Response(description="List of YAML versions"),
            400: "Invalid object name",
            500: "MinIO error",
        },
    )
    def list_object_versions(self, request, object_name, pk=None):
        """
        List all versions of a specific Data Product YAML metadata representation in the MinIO bucket.
        The object name is passed directly as part of the URL.
        """
        current_user = get_current_user(request)
        if current_user is None:
            return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)
        data_product = DataProduct.objects.get(id=pk)
        if not user_has_dp_permission(request, pk, DataProductScope.VIEW):
            return Response({"message": "Unauthorized"}, status=status.HTTP_403_FORBIDDEN)

        owner_id = str(data_product.owner_id)
        object_name = unquote(object_name)
        if not object_name.endswith(".yaml"):
            return Response(
                {"status": "error", "message": "Invalid object name. Must end with .yaml."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        object_path = f"{owner_id}/{data_product.name}/{object_name}"
        bucket_name = os.getenv("DATA_PRODUCTS_BUCKET")
        try:
            versions = client.list_objects(bucket_name, prefix=object_path, include_version=True)
            if not versions:
                return Response(
                    {"status": "success", "versions": [], "message": "No versions found."}, status=status.HTTP_200_OK
                )
            version_list = []
            for version in versions:
                version_list.append(
                    {
                        "object_name": version.object_name,
                        "version_id": version.version_id,
                        "is_latest": version.is_latest,
                        "last_modified": version.last_modified,
                        "size": version.size,
                        "etag": version.etag,
                    }
                )
            return Response({"status": "success", "versions": version_list}, status=status.HTTP_200_OK)
        except S3Error as e:
            return Response(
                {"status": "error", "message": f"Unable to fetch versions for {object_name}: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    def transform_yaml_content(self, yaml_content):
        """
        transform YAML content to clean and normalize it before validation.
        """
        transformed_lines = []
        for line in yaml_content.splitlines():
            line = line.rstrip()
            line = line.replace("\t", "  ")
            if ":" in line and not line.strip().startswith("#"):
                key, sep, value = line.partition(":")
                if value.strip() and not (value.strip().startswith('"') or value.strip().startswith("'")):
                    value = value.strip()
                    if any(char in value for char in [":", "{", "}", "[", "]", ",", "&", "*", "#", "?"]):
                        value = f'"{value}"'
                    line = f"{key}{sep} {value}"
            if line.strip():
                transformed_lines.append(line)
        return "\n".join(transformed_lines)

    def validate_yaml(self, yaml_content):
        """
        transform and validate YAML content.
        """
        transformed_content = self.transform_yaml_content(yaml_content)
        yaml = YAML()
        yaml.preserve_quotes = True
        try:
            yaml_data = yaml.load(transformed_content)
            formatted_yaml_stream = io.StringIO()
            yaml.dump(yaml_data, formatted_yaml_stream)
            formatted_yaml = formatted_yaml_stream.getvalue()

            return {"fixed_yaml": formatted_yaml, "parsed_yaml": yaml_data}
        except Exception as e:
            return {"error": f"Validation failed: {str(e)}"}

    @swagger_auto_schema(
        operation_summary="Get a specific YAML version of a data product",
        operation_description="Fetches and validates the YAML content of a specific MinIO version of the data product metadata.",
        tags=["Data Products"],
        responses={
            200: openapi.Response(description="YAML content"),
            404: "Data product not found",
            500: "MinIO error",
        },
    )
    def get_object_version(self, request, object_name, version_id, pk=None):
        """
        Get the content of a specific version of a Data Product YAML metadata representation.
        """
        current_user = get_current_user(request)
        if current_user is None:
            return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)
        data_product = DataProduct.objects.get(id=pk)
        if not user_has_dp_permission(request, pk, DataProductScope.VIEW):
            return Response({"message": "Unauthorized"}, status=status.HTTP_403_FORBIDDEN)

        owner_id = str(data_product.owner_id)
        object_name = unquote(object_name)
        object_path = f"{owner_id}/{data_product.name}/{object_name}"

        bucket_name = os.getenv("DATA_PRODUCTS_BUCKET")
        if not version_id:
            return Response(
                {"status": "error", "message": "Version ID is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            # Fetch the YAML content for the given version_id
            # obj = client.get_object(bucket_name, f"{object_name}/{version_id}")
            obj = client.get_object(bucket_name, object_path, version_id=version_id)
            yaml_content = obj.data.decode("utf-8")
            validation_result = self.validate_yaml(yaml_content)
            if "error" in validation_result:
                return Response(
                    {
                        "status": "error",
                        "message": "Invalid YAML content.",
                        "details": validation_result["error"],
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            return Response(
                {
                    "status": "success",
                    "yaml_content": validation_result["fixed_yaml"],
                    "parsed_yaml": validation_result["parsed_yaml"],
                },
                status=status.HTTP_200_OK,
            )
        except DataProduct.DoesNotExist:
            return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)
        except S3Error as e:
            return Response(
                {
                    "status": "error",
                    "message": f"Unable to fetch the YAML for {object_name} version {version_id}: {str(e)}",
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @swagger_auto_schema(
        operation_summary="Get all data product permissions for current user",
        operation_description="Returns the list of data products and their permission scopes for the currently authenticated user.",
        tags=["Data Products"],
        responses={200: openapi.Response(description="List of permission objects")},
    )
    def get_user_data_products_permissions(self, request):
        """
        Get the list of data products the user has access to
        """
        dps = [dp.to_dict() for dp in get_user_dp_permissions(request)]
        return Response(dps, status=status.HTTP_200_OK)

    @swagger_auto_schema(
        operation_summary="Get current user's permissions on a specific data product",
        operation_description="Returns the permission scopes the current user has on the specified data product.",
        tags=["Data Products"],
        responses={
            200: openapi.Response(description="Permission object"),
            404: "No access to this data product",
        },
    )
    def get_data_product_permissions(self, request, pk=None):
        """
        Get the list of data products the user has access to
        """
        dps = get_user_dp_permissions(request, data_product_id=pk)
        if not dps:
            return Response({"message": "No access to this data product"}, status=status.HTTP_404_NOT_FOUND)
        dp = dps[0].to_dict()
        return Response(dp, status=status.HTTP_200_OK)


# Endpoint for listing data products that the user have access_to
# This endpoint will be used at a later stage
# def list(self, request):
#         """List all DataProducts"""
#         current_user = get_current_user(request)
#         dps = list_data_products_permissions(current_user)
#         dataproduct_ids = [dataproduct["id"] for dataproduct in dps]
#         data_products = DataProduct.objects.filter(id__in=dataproduct_ids)
#         serializer = DataProductSerializer(data_products, many=True)
#         return Response(serializer.data, status=status.HTTP_200_OK)


class DataProductAccessViewSet(ViewSet):
    """
    ViewSet for managing DataProduct objects in DB.
    """

    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {
        "GET": "data-product:read",
    }

    keycloak_scopes = {
        "GET": "data-product:read",
    }

    @swagger_auto_schema(
        operation_summary="Get authorized entities for a data product",
        operation_description="Returns all users and groups that have viewer or editor access to the specified data product.",
        tags=["Data Products"],
        responses={
            200: openapi.Response(description="Authorized users and groups"),
            400: "Data product not found",
            401: "Not authenticated",
        },
    )
    def get_authorized_entities(self, request, pk=None):

        current_user = get_current_user(request)
        if current_user is None:
            return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)
        keycloak_admin = get_keycloak_admin()

        try:
            data_product = DataProduct.objects.get(id=pk)
        except DataProduct.DoesNotExist:
            return Response({"status": "bad request"}, status=status.HTTP_400_BAD_REQUEST)
        # OWN, not VIEW. This endpoint answers "who else can reach this product"
        # and returns their names and group memberships. That is the owner's
        # information about other people, so being allowed to view the product
        # is not enough to be told who else can (SPEED-883).
        denied = _deny_if_not_owner(request, data_product)
        if denied:
            return denied

        view_groups = keycloak_admin.get_realm_role_groups(f"{pk}_viewer", query=None, brief_representation=True)
        edit_groups = keycloak_admin.get_realm_role_groups(f"{pk}_editor", query=None, brief_representation=True)
        final_groups = lists_merge(view_groups, edit_groups)

        view_members = keycloak_admin.get_realm_role_members(f"{pk}_viewer", query=None)
        edit_members = keycloak_admin.get_realm_role_members(f"{pk}_editor", query=None)
        final_members = lists_merge(view_members, edit_members)

        return Response(
            {"status": "success", "authorized": {"groups": final_groups, "members": final_members}},
            status=status.HTTP_200_OK,
        )


def lists_merge(view, edit):
    final_list = []
    for element in view:
        if element in edit:
            element["access_type"] = ["edit", "view"]
        else:
            element["access_type"] = ["view"]
        final_list.append(element)
    for element in edit:
        if element not in view:
            element["access_type"] = ["edit"]
            final_list.append(element)
    return final_list


class UsersAccessOnDataProductView(APIView):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {
        "GET": "data-product:read",
    }

    @swagger_auto_schema(
        operation_summary="List users with access to a data product",
        operation_description="Returns all users and their assigned roles on a specific data product.",
        tags=["Data Products"],
        responses={
            200: openapi.Response(description="List of users with roles"),
            401: "Not authenticated",
            403: "Only the product's owners may list who has access; also the answer for an unknown product",
            404: "The product was deleted (owners only)",
            409: "Access is still being set up in Keycloak (the recorded owner, right after creation)",
            500: "Internal server error",
        },
    )
    def get(self, request, pk=None):
        """
        Retrieve the list of users with acess rights on a specific DataProduct
        """
        current_user = get_current_user(request)
        if not current_user or not current_user.get("id"):
            return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)

        try:
            # Before any lookup, so an unknown product answers like one the caller does not own. The
            # recorded owner counts too: Keycloak's resource for a new product is created later, in a thread.
            owns_in_keycloak = user_has_dp_permission(request, pk, DataProductScope.OWN)
            if not (owns_in_keycloak or _caller_is_recorded_owner(pk, current_user)):
                return Response({"detail": "Unauthorized"}, status=status.HTTP_403_FORBIDDEN)
            # Only an owner gets here, so this says nothing to anyone else. A deleted product can keep its
            # Keycloak resource until the cleanup ran; its access list is not served.
            try:
                DataProduct.objects.get(id=pk)
            except (DataProduct.DoesNotExist, ValidationError, ValueError):
                return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)

            try:
                user_roles = list_users_with_roles_on_data_product(pk)
            except KeycloakGetError as exc:
                # Keycloak granting OWN proves the resource exists, so a 404 then is a deleted
                # consumer, creator or team, which is an error and not a product still being set up.
                if exc.response_code != 404 or owns_in_keycloak:
                    raise
                # The recorded owner before Keycloak has the product's resource: nothing to list yet.
                return Response(
                    {"detail": "Access for this data product is still being set up.", "code": "access_not_ready"},
                    status=status.HTTP_409_CONFLICT,
                )

            return Response(user_roles, status=status.HTTP_200_OK)

        except Exception:
            logger.exception("Failed to list users with access to data product %s", pk)
            return Response({"error": "Internal server error"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class ValidationResultsView(APIView):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {
        "GET": "data-product:read",
    }

    @swagger_auto_schema(
        operation_summary="Get validation results for a data product",
        operation_description=(
            "Returns the latest validation result(s) for a data product. Callers with own, edit, or consume "
            "access receive the full result. Callers with view-only access receive only `id`, `result`, "
            "`timestamp_start`, `timestamp_end`, `data_contract_version`, the `data_contract` ID, and the "
            "per-dimension summary. Each result identifies its `detailLevel`. Pass `history=true` to get "
            "multiple results (up to `limit`)."
        ),
        tags=["Data Products"],
        manual_parameters=[
            openapi.Parameter(
                "history", openapi.IN_QUERY, type=openapi.TYPE_BOOLEAN, description="Return multiple results"
            ),
            openapi.Parameter(
                "limit",
                openapi.IN_QUERY,
                type=openapi.TYPE_INTEGER,
                description="Max results to return (1-50, default 10)",
            ),
        ],
        responses={
            200: openapi.Response(
                description="Full validation results for consumable callers, or summary results for view-only callers"
            ),
            400: "Invalid parameters",
            403: "Insufficient data product permissions",
        },
    )
    def get(self, request, pk):
        if not pk:
            return Response({"error": "data_product_id is required"}, status=status.HTTP_400_BAD_REQUEST)
        try:
            permissions = get_user_dp_permissions(request, pk)
            granted_scopes = {
                scope for permission in permissions if str(permission.id) == str(pk) for scope in permission.scopes
            }
            # VIEW stays the gate (SPEED-883); access beyond it decides how much is shown.
            if DataProductScope.VIEW not in granted_scopes:
                return Response({"message": "Unauthorized"}, status=status.HTTP_403_FORBIDDEN)
            if granted_scopes & CONSUMABLE_SCOPES:
                serializer_class = ValidationResultSerializer
            else:
                serializer_class = ValidationResultSummarySerializer

            history = request.query_params.get("history", "false").lower() == "true"
            limit = int(request.query_params.get("limit", 10)) if history else 1
            if limit < 1 or limit > 50:
                return Response({"error": "Limit must be between 1 and 50"}, status=400)

            validation_results = ValidationResult.objects.filter(data_product_id=pk).order_by("-timestamp_end")[:limit]
            if not validation_results.exists():
                return Response([], status=status.HTTP_200_OK)

            serializer = serializer_class(validation_results, many=True)
            return Response(serializer.data, status=status.HTTP_200_OK)

        except ValueError:
            return Response({"error": "Invalid limit parameter"}, status=status.HTTP_400_BAD_REQUEST)


class ValidationRunThrottle(SimpleRateThrottle):
    """At most a few starts a minute per person and product: the lock already stops two runs at once,
    this stops a button pressed again and again from queueing work (SPEED-1865)."""

    scope = "validation_run"

    def get_cache_key(self, request, view):
        person = (getattr(request, "userinfo", None) or {}).get("sub") or self.get_ident(request)
        return self.cache_format % {"scope": self.scope, "ident": f"{person}:{view.kwargs.get('pk')}"}


class ValidationRunView(APIView):
    """Run a product's contract validation again (SPEED-1865).

    GET says whether the caller may start a run and whether one is in
    progress; POST starts one in the background (data_product.revalidation).
    Owners and editors may run it; anyone who can view the product may ask.
    Running it never changes the product or its data: it only adds a result.
    """

    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {
        "GET": "data-product:read",
        "POST": "data-product:update",
    }
    RUN_SCOPES = {DataProductScope.OWN, DataProductScope.EDIT}

    def get_throttles(self):
        # Only starting a run is limited: the page asks for the run state every few seconds.
        if self.request.method == "POST":
            return [ValidationRunThrottle()]
        return super().get_throttles()

    def _scopes(self, request, pk):
        return {
            scope
            for permission in get_user_dp_permissions(request, pk)
            if str(permission.id) == str(pk)
            for scope in permission.scopes
        }

    @swagger_auto_schema(
        operation_summary="Whether a data product's validation can be run again, and whether a run is in progress",
        tags=["Data Products"],
        responses={
            200: (
                "`can_run`, `running`, and while a run is going: `running_seconds`, `running_since`, `step` "
                "(`preparing`, `checking` or `saving`) and `usual_seconds` (null before any run); "
                "`contract_busy` when another product on the same data contract is being validated"
            ),
            403: "No view access",
            404: "Data product not found",
        },
    )
    def get(self, request, pk):
        scopes = self._scopes(request, pk)
        if DataProductScope.VIEW not in scopes:
            return Response({"message": "Unauthorized"}, status=status.HTTP_403_FORBIDDEN)
        product = DataProduct.objects.filter(pk=pk).first()
        if product is None:
            return Response({"error": "Data product not found"}, status=status.HTTP_404_NOT_FOUND)
        contract_id = revalidation.contract_id_of(product)
        run = revalidation.run_state(contract_id, product.id) if contract_id else None
        return Response(
            {
                "can_run": bool(scopes & self.RUN_SCOPES),
                "running": run is not None,
                "running_seconds": run["seconds"] if run else None,
                # When the run began, on the server's clock: a result that started after it is this run's.
                "running_since": run["started_at"] if run else None,
                "step": run["step"] if run else None,
                # For the progress bar: how long this product's runs usually take.
                "usual_seconds": revalidation.usual_seconds(product) if run else None,
                # Another product on the same contract is being validated: this one has to wait.
                "contract_busy": bool(contract_id) and revalidation.busy_with_another_product(contract_id, product.id),
            }
        )

    @swagger_auto_schema(
        operation_summary="Run a data product's contract validation again",
        operation_description=(
            "Starts the validation in the background and answers at once. The new result appears with the "
            "other validation results. 409 with `code` when it cannot start: `NO_CONTRACT`, `NO_DATA`, "
            "`VALIDATION_RUNNING` or `OTHER_PRODUCT_RUNNING`."
        ),
        tags=["Data Products"],
        responses={
            202: "Started",
            403: "Only the owner and editors may run it",
            404: "Data product not found",
            409: "Cannot start, with a `code`",
        },
    )
    def post(self, request, pk):
        if not self._scopes(request, pk) & self.RUN_SCOPES:
            return Response({"message": "Unauthorized"}, status=status.HTTP_403_FORBIDDEN)
        product = DataProduct.objects.filter(pk=pk).first()
        if product is None:
            return Response({"error": "Data product not found"}, status=status.HTTP_404_NOT_FOUND)
        try:
            revalidation.start(product)
        except revalidation.CannotRun as cannot:
            return Response({"code": cannot.code}, status=status.HTTP_409_CONFLICT)
        return Response({"status": "started"}, status=status.HTTP_202_ACCEPTED)


class ValidationTrendView(APIView):
    """A product's compliance over a period, one point per validation run (SPEED-1870).

    Only what the health chart draws: each run's date, status, score and
    counts, never its checks or logs, so anyone who can view the product gets
    the same answer. The same VIEW gate as the validation results.
    """

    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {"GET": "data-product:read"}

    PERIOD_DAYS = (7, 30, 90)
    # The most recent runs of the period; far more than a chart can show apart.
    MAX_POINTS = 500
    POINT_FIELDS = ("timestamp_end", "result", "compliance_score", "passed_checks", "ran_checks", "not_run_checks")

    @swagger_auto_schema(
        operation_summary="Get a data product's compliance over a period",
        operation_description=(
            "One point per validation run in the last `days` days (7, 30 or 90, default 30), oldest first: "
            "`timestamp_end`, `result`, `compliance_score` (null when no check ran), `passed_checks`, "
            "`ran_checks` and `not_run_checks`. Requires view access to the data product."
        ),
        tags=["Data Products"],
        manual_parameters=[
            openapi.Parameter("days", openapi.IN_QUERY, type=openapi.TYPE_INTEGER, description="7, 30 or 90"),
        ],
        responses={
            200: openapi.Response(description="The period and its points"),
            400: "Invalid period",
            403: "Insufficient data product permissions",
        },
    )
    def get(self, request, pk):
        try:
            days = int(request.query_params.get("days", 30))
        except ValueError:
            days = None
        if days not in self.PERIOD_DAYS:
            return Response({"error": "days must be 7, 30 or 90"}, status=status.HTTP_400_BAD_REQUEST)

        permissions = get_user_dp_permissions(request, pk)
        granted_scopes = {
            scope for permission in permissions if str(permission.id) == str(pk) for scope in permission.scopes
        }
        if DataProductScope.VIEW not in granted_scopes:
            return Response({"message": "Unauthorized"}, status=status.HTTP_403_FORBIDDEN)

        runs = (
            ValidationResult.objects.filter(data_product_id=pk, timestamp_end__gte=now() - timedelta(days=days))
            .order_by("-timestamp_end")
            .values(*self.POINT_FIELDS)[: self.MAX_POINTS]
        )
        return Response({"days": days, "points": list(reversed(list(runs)))}, status=status.HTTP_200_OK)


def _deny_if_not_owner(request, data_product):
    """Return an error Response when the caller does not own data_product, else None.

    Ownership is always read from data_product.owner_id rather than from a copy
    stored on a token or exposure row, so it stays correct if a data product
    changes hands after the token was minted.
    """
    current_user = get_current_user(request)
    if current_user is None:
        return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)

    denied = Response({"detail": "You do not own this data product."}, status=status.HTTP_403_FORBIDDEN)

    # owner_id is a property, not a column: it scans team.members for the entry
    # carrying the owner role and raises when there is none. A product in that
    # state has no owner to compare against, so the caller cannot be one, and
    # the answer is a denial. Letting the exception travel would instead give a
    # 500, because it is a django.core ValidationError and DRF's default
    # handler only converts its own exception types, with no custom
    # EXCEPTION_HANDLER configured here.
    try:
        owner_id = str(data_product.owner_id)
    except (ValidationError, TypeError, AttributeError):
        logger.warning("Data product %s carries no owner in its team; denying access.", data_product.pk)
        return denied

    if owner_id != str(current_user.get("id")):
        return denied

    return None


class AgentAccessContractBindingView(APIView):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {
        "GET": "data-product:read",
        "PUT": "data-product:update",
        "DELETE": "data-product:update",
    }

    @staticmethod
    def _get_product(pk: str) -> tuple[DataProduct | None, Response | None]:
        try:
            return DataProduct.objects.get(id=pk), None
        except (DataProduct.DoesNotExist, ValidationError, ValueError):
            return None, Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)

    @staticmethod
    def _response(binding: AgentAccessContractBinding | None, product_id: object) -> Response:
        return Response(
            {
                "product_id": str(product_id),
                "contract_id": str(binding.contract_id) if binding else None,
                "set_by": binding.set_by if binding else None,
                "set_at": binding.set_at if binding else None,
            },
            status=status.HTTP_200_OK,
        )

    def get(self, request: Request, pk: str) -> Response:
        product, error = self._get_product(pk)
        if error:
            return error
        if not user_has_dp_permission(request, pk, DataProductScope.VIEW):
            return Response({"message": "Unauthorized"}, status=status.HTTP_403_FORBIDDEN)
        binding = AgentAccessContractBinding.objects.filter(product=product).first()
        return self._response(binding, product.pk)

    def put(self, request: Request, pk: str) -> Response:
        product, error = self._get_product(pk)
        if error:
            return error
        denied = _deny_if_not_owner(request, product)
        if denied:
            return denied

        contract_id = request.data.get("contract_id") if hasattr(request.data, "get") else None
        if not contract_id:
            return Response({"contract_id": ["This field is required."]}, status=status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            # Same row lock as the contract delete, so a bind cannot slip in
            # between its PROTECT preflight and the delete.
            try:
                contract = DataContract.objects.select_for_update().get(id=contract_id)
            except (DataContract.DoesNotExist, ValidationError, ValueError):
                return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)
            subject = str(get_current_user(request)["id"])
            if contract_owner_id(contract) != subject:
                return Response(
                    {"detail": "The governing contract must be owned by the data product owner."},
                    status=status.HTTP_403_FORBIDDEN,
                )
            binding, _ = AgentAccessContractBinding.objects.update_or_create(
                product=product, defaults={"contract": contract, "set_by": subject}
            )
        return self._response(binding, product.pk)

    def delete(self, request: Request, pk: str) -> Response:
        product, error = self._get_product(pk)
        if error:
            return error
        denied = _deny_if_not_owner(request, product)
        if denied:
            return denied
        AgentAccessContractBinding.objects.filter(product=product).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class DataProductTokenViewSet(ViewSet):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {
        "GET": "data-product:read",
        "POST": "data-product:add",
    }

    def read_parquet_from_minio(self, dp_owner_id, dp_name):
        "read the Parquet file associated with the data product id"
        try:
            bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
            extensions = (".parquet",)
            files = []

            prefix = f"{dp_owner_id}/{dp_name}/"
            objects = client.list_objects(bucket_name, prefix=prefix, recursive=True)
            for obj in objects:
                if obj.object_name.lower().endswith(extensions):
                    files.append(obj.object_name)

            if files:
                return files[0]
            else:
                return None

        except S3Error:
            return None

    @swagger_auto_schema(
        operation_summary="Create an access token for a data product",
        operation_description="Creates a time-limited download token (24 h) for a specific data product's Parquet file.",
        tags=["Data Products"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            properties={
                "token_name": openapi.Schema(type=openapi.TYPE_STRING, description="Label for the token"),
            },
        ),
        responses={
            201: AccessTokenSerializer(),
            401: "Not authenticated",
            403: "Caller does not own the data product",
            404: "Data product or file not found",
        },
    )
    def create(self, request, *args, **kwargs):
        "create an access token to share a data product with one click"
        data_product_id = kwargs.get("data_product_id")
        token_name = request.data.get("token_name")

        try:
            data_product = DataProduct.objects.get(id=data_product_id)
        except DataProduct.DoesNotExist:
            return Response({"error": "data product not found"}, status=status.HTTP_404_NOT_FOUND)

        denied = _deny_if_not_owner(request, data_product)
        if denied:
            return denied

        token = secrets.token_urlsafe(32)
        created_at = now()
        expires_at = created_at + timedelta(hours=24)

        files = self.read_parquet_from_minio(data_product.owner_id, data_product.name)
        if not files:
            return Response({"error": "no files found"}, status=status.HTTP_404_NOT_FOUND)

        download_url = f"/api/external/v1/dataproduct/download/{token}"

        access_token = AccessToken.objects.create(
            owner_id=data_product.owner_id,
            data_product_id=data_product.id,
            token_name=token_name,
            token_value=token,
            download_url=download_url,
            created_at=created_at,
            expires_at=expires_at,
        )

        serializer = AccessTokenSerializer(access_token)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @swagger_auto_schema(
        operation_summary="List access tokens for a data product",
        operation_description=(
            "Returns all access tokens created for a specific data product. Restricted to the owner: "
            "download_url embeds the token value, so this listing is enough to download the data."
        ),
        tags=["Data Products"],
        responses={
            200: AccessTokenListSerializer(many=True),
            401: "Not authenticated",
            403: "Caller does not own the data product",
            404: "Data product not found",
        },
    )
    def list(self, request, *args, **kwargs):
        "list access tokens for shared products by product ID"
        data_product_id = kwargs.get("data_product_id")

        if not data_product_id:
            return Response({"error": "data_product_id is required"}, status=status.HTTP_400_BAD_REQUEST)

        try:
            data_product = DataProduct.objects.get(id=data_product_id)
        except DataProduct.DoesNotExist:
            return Response({"error": "data product not found"}, status=status.HTTP_404_NOT_FOUND)

        denied = _deny_if_not_owner(request, data_product)
        if denied:
            return denied

        access_tokens = AccessToken.objects.filter(data_product_id=data_product_id)
        serializer = AccessTokenListSerializer(access_tokens, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

    @swagger_auto_schema(
        operation_summary="Download data product via token",
        operation_description=(
            "Downloads a data product's Parquet file using a valid, non-expired token. "
            "The route is not bearer-auth exempt, so callers must also be authenticated."
        ),
        tags=["Data Products"],
        responses={
            200: openapi.Response(description="File download (binary)"),
            401: "Token expired",
            404: "Token or file not found",
            500: "Download failed",
        },
    )
    @action(detail=False, methods=["get"], url_path="download/(?P<token>[^/.]+)")
    def download(self, request, token=None):
        """
        download endpoint that accepts a token; the caller must also be authenticated
        """
        try:
            access_token = AccessToken.objects.get(token_value=token)

            if access_token.is_expired():
                return Response({"error": "token expired"}, status=status.HTTP_401_UNAUTHORIZED)
            try:
                data_product = DataProduct.objects.get(id=access_token.data_product_id)
            except DataProduct.DoesNotExist:
                return Response(
                    {"error": "the data product associated with this token no longer exists"},
                    status=status.HTTP_404_NOT_FOUND,
                )

            file_path = self.read_parquet_from_minio(data_product.owner_id, data_product.name)
            if not file_path:
                return Response({"error": "file not found"}, status=status.HTTP_404_NOT_FOUND)

            bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
            try:
                response = client.get_object(bucket_name, file_path)

                http_response = HttpResponse(response.read(), content_type="application/octet-stream")
                http_response["Content-Disposition"] = f'attachment; filename="{os.path.basename(file_path)}"'

                # Log data product download event
                log_data_product_downloaded(
                    data_product_id=data_product.id,
                    request=request,
                    metadata={
                        "data_product_name": data_product.name,
                        "file_path": file_path,
                        "download_method": "token_download",
                    },
                )

                return http_response

            except S3Error:
                logger.exception("Failed to download data product file")
                return Response({"error": "download failed"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        except AccessToken.DoesNotExist:
            return Response({"error": "invalid token"}, status=status.HTTP_404_NOT_FOUND)
        except Exception:
            logger.exception("Unexpected data product token error")
            return Response({"error": "internal server error"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @swagger_auto_schema(
        operation_summary="Generate a shareable download link",
        operation_description="Returns a full download URL for an existing access token, along with its expiry and name.",
        tags=["Data Products"],
        responses={
            200: openapi.Schema(
                type=openapi.TYPE_OBJECT,
                properties={
                    "download_link": openapi.Schema(type=openapi.TYPE_STRING),
                    "expires_at": openapi.Schema(type=openapi.TYPE_STRING, format="date-time"),
                    "token_name": openapi.Schema(type=openapi.TYPE_STRING),
                },
            ),
            401: "Token expired",
            403: "Caller does not own the data product",
            404: "Token or data product not found",
        },
    )
    @action(detail=False, methods=["get"], url_path="generate-link/(?P<token_id>[^/.]+)")
    def generate_download_link(self, request, token_id=None):
        """
        generate a download link for a given access token ID; restricted to the owner
        """
        try:
            access_token = AccessToken.objects.get(id=token_id)
        except AccessToken.DoesNotExist:
            return Response({"error": "token not found"}, status=status.HTTP_404_NOT_FOUND)

        try:
            data_product = DataProduct.objects.get(id=access_token.data_product_id)
        except DataProduct.DoesNotExist:
            return Response({"error": "data product not found"}, status=status.HTTP_404_NOT_FOUND)

        # This response contains the raw token, so ownership is checked before
        # anything about the token is disclosed, including whether it expired.
        denied = _deny_if_not_owner(request, data_product)
        if denied:
            return denied

        try:
            if access_token.is_expired():
                return Response({"error": "token expired"}, status=status.HTTP_401_UNAUTHORIZED)

            base_url = request.build_absolute_uri("/").rstrip("/")
            download_link = f"{base_url}/api/external/v1/dataproduct/download/{access_token.token_value}/"

            return Response(
                {
                    "download_link": download_link,
                    "expires_at": access_token.expires_at,
                    "token_name": access_token.token_name,
                }
            )
        except Exception:
            logger.exception("Unexpected data product token error")
            return Response({"error": "internal server error"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class DataProductExposureViewSet(ViewSet):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {
        "GET": "data-product:read",
        "POST": "data-product:update",
        "DELETE": "data-product:update",
    }

    def _get_file_from_minio(self, dp_owner_id, dp_name):
        try:
            bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
            prefix = f"{dp_owner_id}/{dp_name}/"
            objects = client.list_objects(bucket_name, prefix=prefix, recursive=True)
            for obj in objects:
                if obj.object_name.lower().endswith(".parquet"):
                    return obj.object_name
            return None
        except S3Error:
            return None

    def _get_file_size(self, file_path):
        try:
            bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
            stat = client.stat_object(bucket_name, file_path)
            return stat.size
        except S3Error:
            return None

    @swagger_auto_schema(
        operation_summary="Expose a data product publicly",
        operation_description="Creates a public access link for the data product's Parquet file. Existing active exposures are deactivated.",
        tags=["Data Products"],
        request_body=ExposedDataProductSerializer,
        responses={
            201: ExposedDataProductSerializer(),
            401: "Not authenticated",
            403: "Caller does not own the data product",
            404: "Data product or file not found",
            409: "Already exposed",
        },
    )
    def create(self, request, data_product_id=None):
        try:
            data_product = DataProduct.objects.get(id=data_product_id)
        except DataProduct.DoesNotExist:
            return Response({"error": "data product not found"}, status=status.HTTP_404_NOT_FOUND)

        denied = _deny_if_not_owner(request, data_product)
        if denied:
            return denied

        existing = ExposedDataProduct.objects.filter(data_product_id=data_product_id, is_active=True).first()
        if existing and existing.is_accessible():
            return Response(
                {"error": "data product is already exposed", "existing_exposure": existing.id},
                status=status.HTTP_409_CONFLICT,
            )

        ExposedDataProduct.objects.filter(data_product_id=data_product_id).update(is_active=False)

        file_path = self._get_file_from_minio(data_product.owner_id, data_product.name)
        if not file_path:
            return Response({"error": "no files found"}, status=status.HTTP_404_NOT_FOUND)

        file_size = self._get_file_size(file_path)
        token = secrets.token_urlsafe(32)

        serializer = ExposedDataProductSerializer(data=request.data)
        if serializer.is_valid():
            exposure = serializer.save(
                owner_id=data_product.owner_id,
                data_product_id=data_product.id,
                data_product_name=data_product.name,
                token_value=token,
                file_size=file_size,
                file_name=os.path.basename(file_path),
            )
            response_data = ExposedDataProductSerializer(exposure).data
            response_data["public_url"] = f"/api/external/v1/exposed/{token}"
            return Response(response_data, status=status.HTTP_201_CREATED)

        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    @swagger_auto_schema(
        operation_summary="List exposures for a data product",
        operation_description=(
            "Returns all public exposures (active and inactive) for a specific data product. Restricted to the "
            "owner. token_value is never returned here — it is only available in the create() response."
        ),
        tags=["Data Products"],
        responses={
            200: ExposedDataProductListSerializer(many=True),
            401: "Not authenticated",
            403: "Caller does not own the data product",
            404: "Data product not found",
        },
    )
    def list(self, request, data_product_id=None):
        if not data_product_id:
            return Response({"error": "data_product_id is required"}, status=status.HTTP_400_BAD_REQUEST)

        try:
            data_product = DataProduct.objects.get(id=data_product_id)
        except DataProduct.DoesNotExist:
            return Response({"error": "data product not found"}, status=status.HTTP_404_NOT_FOUND)

        denied = _deny_if_not_owner(request, data_product)
        if denied:
            return denied

        exposures = ExposedDataProduct.objects.filter(data_product_id=data_product_id).order_by("-created_at")
        serializer = ExposedDataProductListSerializer(exposures, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

    @swagger_auto_schema(
        operation_summary="Revoke a public data product exposure",
        operation_description="Revokes and deletes a specific public exposure token, immediately cutting off access.",
        tags=["Data Products"],
        responses={
            200: "Access revoked successfully",
            401: "Not authenticated",
            403: "Caller does not own the data product",
            404: "Token or data product not found",
        },
    )
    def revoke_access(self, request, token=None):
        try:
            exposure = ExposedDataProduct.objects.get(token_value=token)
        except ExposedDataProduct.DoesNotExist:
            return Response({"error": "token not found"}, status=status.HTTP_404_NOT_FOUND)

        try:
            data_product = DataProduct.objects.get(id=exposure.data_product_id)
        except DataProduct.DoesNotExist:
            return Response({"error": "data product not found"}, status=status.HTTP_404_NOT_FOUND)

        denied = _deny_if_not_owner(request, data_product)
        if denied:
            return denied

        exposure.delete()
        return Response({"message": "access revoked successfully"}, status=status.HTTP_200_OK)


class PublicDataProductViewSet(ViewSet):
    # NOTE: not currently wired up in urls.py (dead code as of this fix) — the
    # live public/token-based download path is data_product.api_views instead.
    # Scoped here so it fails closed if it's ever routed.
    keycloak_scopes = {
        "GET": "data-product:read",
    }

    def _get_file_from_minio(self, dp_owner_id, dp_name):
        try:
            bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
            prefix = f"{dp_owner_id}/{dp_name}/"
            objects = client.list_objects(bucket_name, prefix=prefix, recursive=True)
            for obj in objects:
                if obj.object_name.lower().endswith(".parquet"):
                    return obj.object_name
            return None
        except S3Error:
            return None

    def _convert_parquet_to_format(self, parquet_data, output_format):
        # One conversion for every spreadsheet download, formula prefixes neutralised.
        return convert_parquet_to_format(parquet_data, output_format)

    @swagger_auto_schema(
        operation_summary="Retrieve public data product metadata",
        operation_description="Public endpoint. Returns metadata and download URLs for a data product exposed via a token.",
        tags=["Data Products"],
        responses={
            200: openapi.Response(description="File metadata and download links"),
            403: "Access expired or revoked",
            404: "Invalid token",
        },
    )
    def retrieve(self, request, token=None):
        try:
            exposure = ExposedDataProduct.objects.get(token_value=token)
            if not exposure.is_accessible():
                return Response({"error": "access expired" if exposure.is_expired() else "access revoked"}, status=403)

            base_url = request.build_absolute_uri("/").rstrip("/")

            base_download_url = f"{base_url}/api/external/v1/exposed/{token}/download"
            download_urls = {
                "parquet": f"{base_download_url}?format=parquet",
                "csv": f"{base_download_url}?format=csv",
                "excel": f"{base_download_url}?format=excel",
            }

            metadata = {
                "data_product_id": exposure.data_product_id,
                "data_product_name": exposure.data_product_name,
                "exposure_name": exposure.exposure_name,
                "file_name": exposure.file_name,
                "file_size": exposure.file_size,
                "format": "parquet",
                "created_at": exposure.created_at,
                "expires_at": exposure.expires_at,
                "duration": exposure.get_duration_display(),
                "is_expired": exposure.is_expired(),
                "download_urls": download_urls,
            }

            serializer = FileMetadataSerializer(metadata)
            return Response(serializer.data)

        except ExposedDataProduct.DoesNotExist:
            return Response({"error": "invalid token"}, status=404)

    def download(self, request, token=None):
        """download with format in query parameter or default to parquet"""
        output_format = request.query_params.get("format", "parquet").lower()
        return self._download_file(request, token, output_format)

    def _download_file(self, request, token, output_format):
        """download file method"""

        try:
            exposure = ExposedDataProduct.objects.get(token_value=token)
            if not exposure.is_accessible():
                return Response({"error": "access expired" if exposure.is_expired() else "access revoked"}, status=403)

            data_product = DataProduct.objects.get(id=exposure.data_product_id)

            if output_format not in ["parquet", "csv", "excel"]:
                return Response({"error": "unsupported format!!! use: parquet, csv, or excel"}, status=400)

            file_path = self._get_file_from_minio(data_product.owner_id, data_product.name)
            if not file_path:
                return Response({"error": "file not found"}, status=404)

            bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
            response = client.get_object(bucket_name, file_path)
            parquet_data = response.read()

            converted_data, content_type = self._convert_parquet_to_format(parquet_data, output_format)
            base_filename = os.path.splitext(exposure.file_name or "file")[0]
            extension = {"parquet": ".parquet", "csv": ".csv", "excel": ".xlsx"}[output_format]

            resp = HttpResponse(converted_data, content_type=content_type)
            resp["Content-Disposition"] = f'attachment; filename="{base_filename}{extension}"'
            resp["Content-Length"] = len(converted_data)

            return resp

        except ExposedDataProduct.DoesNotExist:
            return Response({"error": "invalid token"}, status=404)
        except S3Error as e:
            logger.error(f"S3Error: {e}")
            return Response({"error": "download failed"}, status=500)
        except ValueError as e:
            return Response({"error": str(e)}, status=400)
        except Exception as e:
            logger.error(f"Unexpected error: {e}", exc_info=True)
            return Response({"error": "internal server error"}, status=500)

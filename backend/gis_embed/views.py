import logging
from datetime import datetime, timedelta
from uuid import UUID, uuid4

from django.conf import settings
from django.core.cache import caches
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import APIException, Throttled
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.permissions import IsKeycloakAuthenticated, IsNotOrganizationAdmin
from data_product.datalens_catalogue import datalens_subject_has_product_scope
from utils.decorators import team_org_membership_required
from utils.keycloak_auth import DataProductScope, user_has_dp_permission

from .audit import EMBED_TOKEN_ISSUANCE, PRODUCT_DECISION_CALL, audit_gis_call
from .client import GISClient
from .grants import GrantLimitExceeded, delete_grant, live_grant, store_grant, subject_hash
from .serializers import ProductDecisionRequestSerializer
from .service_auth import (
    GISDecisionServiceJWTAuthentication,
    IsGISDecisionServicePrincipal,
    require_service_scope,
)
from .throttling import GISDecisionRateThrottle, GISInvalidGrantRateThrottle

logger = logging.getLogger(__name__)
NO_STORE = {"Cache-Control": "no-store", "Pragma": "no-cache"}


class NoStoreMixin:
    """Never let a browser or intermediary cache an authorization answer."""

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = NO_STORE["Cache-Control"]
        response["Pragma"] = NO_STORE["Pragma"]
        return response


class GISAuditUnavailable(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "GIS Studio is unavailable."


def _feature_available() -> bool:
    return settings.GIS_STUDIO_CONFIGURED and "gis_embed" in settings.ENABLED_APPS


def _not_found() -> Response:
    return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)


def _verified_subject(request) -> str | None:
    userinfo = getattr(request, "userinfo", None)
    subject = userinfo.get("sub") if isinstance(userinfo, dict) else None
    return subject if isinstance(subject, str) and subject else None


def _unavailable() -> Response:
    return Response(
        {"detail": "GIS Studio is unavailable."},
        status=status.HTTP_503_SERVICE_UNAVAILABLE,
        headers=NO_STORE,
    )


def _audit(
    *,
    event_type: str,
    grant_id: UUID,
    sub_hash_value: str | None,
    product_count: int,
    outcome: str,
    request,
) -> None:
    try:
        audit_gis_call(
            event_type=event_type,
            grant_id=grant_id,
            sub_hash=sub_hash_value,
            product_count=product_count,
            outcome=outcome,
            request=request,
        )
        request._gis_decision_audited = True
    except Exception as exc:
        logger.exception("GIS audit write failed")
        raise GISAuditUnavailable from exc


def _decision_cache():
    alias = getattr(settings, "GIS_DECISION_CACHE_ALIAS", None)
    if not alias or alias == "default":
        return None
    try:
        return caches[alias]
    except Exception:
        logger.warning("GIS decision cache is unavailable; decisions will be recomputed", exc_info=True)
        return None


def _decision_audit_context(request) -> tuple[UUID, int]:
    try:
        data = request.data
    except Exception:
        return uuid4(), 0
    try:
        grant_id = UUID(str(data.get("grant_id")))
    except (AttributeError, TypeError, ValueError):
        grant_id = uuid4()
    raw_product_ids = data.get("product_ids") if isinstance(data, dict) else None
    return grant_id, len(raw_product_ids) if isinstance(raw_product_ids, list) else 0


class EmbedTokenView(NoStoreMixin, APIView):
    keycloak_scopes = {"POST": settings.GIS_EMBED_USER_SCOPE}
    throttle_scope = "gis_embed"

    def post(self, request, map_id: UUID) -> Response:
        if not _feature_available():
            return _not_found()
        grant_id = uuid4()
        subject = _verified_subject(request)
        digest = subject_hash(subject) if subject else None
        outcome = "invalid_request"
        try:
            if request.data or request.query_params:
                return Response({"detail": "Request body must be empty."}, status=status.HTTP_400_BAD_REQUEST)
            if subject is None:
                outcome = "unauthenticated"
                return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)

            expires_at = timezone.now() + timedelta(seconds=300)
            try:
                store_grant(grant_id, subject, map_id, expires_at)
            except GrantLimitExceeded:
                outcome = "grant_limit_exceeded"
                return Response(
                    {"detail": "Too many active GIS embed grants."},
                    status=status.HTTP_429_TOO_MANY_REQUESTS,
                    headers=NO_STORE,
                )
            except Exception:
                logger.exception("GIS embed grant storage failed")
                outcome = "unavailable"
                return _unavailable()
            try:
                result = GISClient().mint_ticket(
                    {
                        "grant_id": str(grant_id),
                        "sub": subject,
                        "map_id": str(map_id),
                        "host_id": settings.GIS_EMBED_HOST_ID,
                        "expires_at": expires_at.isoformat(),
                    }
                )
            except Exception:
                try:
                    delete_grant(grant_id)
                except Exception:
                    logger.exception("GIS embed grant cleanup failed")
                logger.exception("GIS embed ticket minting failed")
                outcome = "unavailable"
                return _unavailable()
            outcome = "issued"
            return Response(result, headers=NO_STORE)
        finally:
            try:
                _audit(
                    event_type=EMBED_TOKEN_ISSUANCE,
                    grant_id=grant_id,
                    sub_hash_value=digest,
                    product_count=0,
                    outcome=outcome,
                    request=request,
                )
            except GISAuditUnavailable:
                if outcome == "issued":
                    delete_grant(grant_id)
                raise


class ProductMapsView(NoStoreMixin, APIView):
    keycloak_scopes = {"GET": "data-product:read"}
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]

    @team_org_membership_required
    def get(self, request, product_id: UUID) -> Response:
        if not _feature_available():
            return _not_found()
        if request.query_params:
            return Response({"detail": "Query parameters are not supported."}, status=status.HTTP_400_BAD_REQUEST)
        subject = _verified_subject(request)
        if subject is None:
            return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)
        try:
            allowed = user_has_dp_permission(request, product_id, DataProductScope.CONSUME)
        except Exception:
            logger.exception("GIS product map consume authorization failed")
            allowed = False
        if allowed is not True:
            return Response({"message": "Unauthorized"}, status=status.HTTP_403_FORBIDDEN)
        try:
            maps = GISClient().product_maps(product_id, subject)
        except Exception:
            logger.exception("GIS product map listing failed")
            return _unavailable()
        return Response({"maps": maps}, headers=NO_STORE)


class ProductDecisionsView(NoStoreMixin, APIView):
    authentication_classes = [GISDecisionServiceJWTAuthentication]
    permission_classes = [IsGISDecisionServicePrincipal, IsAuthenticated]
    throttle_classes = [GISDecisionRateThrottle]
    throttle_scope = "gis_decisions"

    def throttled(self, request, wait):
        grant_id, product_count = _decision_audit_context(request)
        _audit(
            event_type=PRODUCT_DECISION_CALL,
            grant_id=grant_id,
            sub_hash_value=None,
            product_count=product_count,
            outcome="rate_limited",
            request=request,
        )
        super().throttled(request, wait)

    def handle_exception(self, exc):
        if isinstance(exc, GISAuditUnavailable):
            return super().handle_exception(exc)
        request = getattr(self, "request", None)
        if request is not None and _feature_available() and not getattr(request, "_gis_decision_audited", False):
            grant_id, product_count = _decision_audit_context(request)
            status_code = getattr(exc, "status_code", 500)
            outcome = {
                400: "invalid_request",
                401: "authentication_failed",
                403: "forbidden",
                429: "rate_limited",
            }.get(status_code, "unavailable")
            try:
                _audit(
                    event_type=PRODUCT_DECISION_CALL,
                    grant_id=grant_id,
                    sub_hash_value=None,
                    product_count=product_count,
                    outcome=outcome,
                    request=request,
                )
            except GISAuditUnavailable as audit_error:
                return super().handle_exception(audit_error)
        return super().handle_exception(exc)

    def post(self, request) -> Response:
        if not _feature_available():
            return _not_found()
        grant_id, product_count = _decision_audit_context(request)
        digest = None
        outcome = "forbidden"
        try:
            require_service_scope(request.user, "gis:product-decisions:read")
            outcome = "invalid_request"
            serializer = ProductDecisionRequestSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            grant_id = serializer.validated_data["grant_id"]
            try:
                grant = live_grant(grant_id)
            except Exception:
                logger.exception("GIS embed grant lookup failed")
                outcome = "unavailable"
                return _unavailable()
            if grant is None:
                invalid_grant_throttle = GISInvalidGrantRateThrottle()
                if not invalid_grant_throttle.allow_request(request, self):
                    outcome = "invalid_grant_rate_limited"
                    raise Throttled(wait=invalid_grant_throttle.wait())
                outcome = "invalid_grant"
                return Response({"detail": "Grant unavailable."}, status=status.HTTP_404_NOT_FOUND)

            digest = grant["sub_hash"]
            product_ids = [str(product_id) for product_id in serializer.validated_data["product_ids"]]
            decisions: dict[str, dict] = {}
            missing = []
            now = timezone.now()
            decision_cache = _decision_cache()
            for product_id in product_ids:
                cached = None
                if decision_cache is not None:
                    try:
                        cached = decision_cache.get(f"gis_embed:decision:{grant_id}:{product_id}")
                    except Exception:
                        logger.warning("GIS decision cache read failed; recomputing", exc_info=True)
                        decision_cache = None
                if isinstance(cached, dict):
                    evaluated_at = cached.get("evaluated_at")
                    if isinstance(evaluated_at, str):
                        try:
                            age = (now - datetime.fromisoformat(evaluated_at)).total_seconds()
                        except (TypeError, ValueError):
                            age = 11
                        if 0 <= age < 10 and type(cached.get("allowed")) is bool:
                            decisions[product_id] = cached
                            continue
                missing.append(product_id)

            if missing:
                allowed_by_product = datalens_subject_has_product_scope(
                    grant["sub"],
                    missing,
                    DataProductScope.CONSUME,
                )
                if not isinstance(allowed_by_product, dict):
                    raise TypeError("Product scope evaluation returned an invalid result")
                evaluated_at = timezone.now().isoformat()
                for product_id in missing:
                    decision = {
                        "allowed": allowed_by_product.get(product_id) is True,
                        "evaluated_at": evaluated_at,
                    }
                    if decision_cache is not None:
                        try:
                            decision_cache.set(
                                f"gis_embed:decision:{grant_id}:{product_id}",
                                decision,
                                timeout=10,
                            )
                        except Exception:
                            logger.warning("GIS decision cache write failed", exc_info=True)
                            decision_cache = None
                    decisions[product_id] = decision

            ordered = [
                {
                    "product_id": product_id,
                    "allowed": decisions[product_id]["allowed"],
                    "evaluated_at": decisions[product_id]["evaluated_at"],
                }
                for product_id in product_ids
            ]
            evaluated_at = min((item["evaluated_at"] for item in ordered), default=timezone.now().isoformat())
            allowed_count = sum(item["allowed"] for item in ordered)
            if not ordered:
                outcome = "empty"
            elif allowed_count == len(ordered):
                outcome = "allowed"
            elif allowed_count == 0:
                outcome = "denied"
            else:
                outcome = "mixed"
        except APIException:
            raise
        except Exception:
            logger.exception("GIS product decision evaluation failed")
            outcome = "unavailable"
            return _unavailable()
        finally:
            _audit(
                event_type=PRODUCT_DECISION_CALL,
                grant_id=grant_id,
                sub_hash_value=digest,
                product_count=product_count,
                outcome=outcome,
                request=request,
            )
        return Response({"decisions": ordered, "evaluated_at": evaluated_at}, headers=NO_STORE)

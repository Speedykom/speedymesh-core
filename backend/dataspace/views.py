import hashlib
import json
import logging
import uuid
import uuid as uuid_module
from datetime import timedelta
from urllib.parse import parse_qs, urlparse

from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import URLValidator
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.http import HttpResponse
from django.utils import timezone
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework import serializers, status
from rest_framework.pagination import CursorPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from audit_log.models import AuditLog
from utils.policy_signing import build_odrl_policy, policy_etag, sign_odrl_policy

from .authentication import ConnectorAllowListPermission, ConnectorAuthentication
from .models import DataspaceConnector, DataspacePublication, DataspaceTransfer
from .policy_rules import policy_urn
from .transfer_credentials import get_credential_resolver
from .transfer_options import (
    FORMATS,
    PSEUDONYMIZATION_RECORD_ONLY,
    SUPPORTED_TARGET_AUTH_TYPES,
    supported_data_planes,
)
from .transfer_target_guard import InvalidTarget, validate_endpoint_scheme

logger = logging.getLogger(__name__)

_DSPACE_CONTEXT = "https://w3id.org/dspace/2024/1/context.json"
_validate_url = URLValidator()
_LD_JSON = "application/ld+json"
_PROBLEM_JSON = "application/problem+json"


def _request_id(request) -> str:
    # RequestIDMiddleware already validated an inbound X-Request-Id and put the
    # effective value on the request (fresh when absent or malformed); prefer it
    # so the audit row, the problem body and the echoed response header agree.
    return getattr(request, "request_id", None) or request.META.get("HTTP_X_REQUEST_ID") or str(uuid_module.uuid4())


def _problem_response(status: int, problem_type: str, title: str, detail: str, request_id: str) -> HttpResponse:
    body = json.dumps(
        {
            "type": f"https://speedymesh.io/problems/{problem_type}",
            "title": title,
            "status": status,
            "detail": detail,
            "request_id": request_id,
        }
    )
    resp = HttpResponse(body, status=status, content_type=_PROBLEM_JSON)
    resp["X-Request-Id"] = request_id
    return resp


# Adapter API contract identifiers.
TRANSFER_URN_PREFIX = "urn:transfer:speedymesh:"
ASSET_URN_PREFIX = "urn:uuid:"
PROBLEM_BASE = "https://speedymesh.io/problems/"
TRANSFER_BASE_PATH = "/api/dataspace/transfers"


def _transfer_urn(provider_pid):
    return f"{TRANSFER_URN_PREFIX}{provider_pid}"


def _transfer_status_href(transfer):
    return f"{TRANSFER_BASE_PATH}/{_transfer_urn(transfer.provider_pid)}"


def _parse_transfer_id(value):
    """Accept the contract URN form or a bare UUID; return a UUID or None."""
    try:
        return uuid.UUID(str(value).removeprefix(TRANSFER_URN_PREFIX))
    except (ValueError, AttributeError):
        return None


def _parse_asset_id(value):
    """Accept a bare UUID or `urn:uuid:<uuid>`; return a UUID or None."""
    try:
        return uuid.UUID(str(value).removeprefix(ASSET_URN_PREFIX))
    except (ValueError, AttributeError):
        return None


# A publication is served on the Adapter API only when it is approved, listed
# and attributed to a tenant that has a DID: the catalogue must name the
# publishing organization, and a host DID may never stand in for it
# (SPEED-1287, ADR 2026-09-24 §7). The queryset predicate and
# ``_tenant_did`` must agree on what "has a DID" means.
_NO_TENANT_DID = Q(sovereign_tenant__isnull=True) | Q(sovereign_tenant__did__isnull=True) | Q(sovereign_tenant__did="")


def _tenant_did(publication) -> str:
    """The publishing tenant's DID, or "" when it has none (SPEED-1287)."""
    tenant = publication.sovereign_tenant
    return (tenant.did or "") if tenant else ""


def _warn_unserved_missing_tenant_did(publication):
    """Warn that a publication is withheld because its tenant has no DID.

    The publication and tenant IDs only, never the tenant name (SPEED-1287).
    """
    logger.warning(
        "Dataspace publication %s (asset %s) is not served on the Adapter API: its tenant %s has no DID",
        publication.pk,
        publication.asset_id,
        publication.sovereign_tenant_id,
    )


def _connector_serves_publication(publication, connector_client_id) -> bool:
    """True when the calling connector serves the publication's tenant (SPEED-1288)."""
    if publication.sovereign_tenant_id is None:
        return False
    return DataspaceConnector.objects.filter(
        client_id=connector_client_id,
        tenants=publication.sovereign_tenant_id,
    ).exists()


def _served_publications(request):
    """The publications the calling connector is served (SPEED-1288).

    Approved and listed publications of tenants that have a DID (SPEED-1287),
    restricted to the tenants the calling connector serves (ADR 2026-09-24 §7:
    the catalogue is per viewer). A connector with no ``DataspaceConnector``
    row serves nothing.
    """
    return (
        DataspacePublication.objects.filter(
            status=DataspacePublication.Status.APPROVED,
            visibility=DataspacePublication.Visibility.LISTED,
        )
        .exclude(_NO_TENANT_DID)
        .filter(sovereign_tenant__dataspace_connectors__client_id=getattr(request, "connector_client_id", "") or "")
    )


def _warn_withheld_for_missing_tenant_did(request, asset_id=None):
    """Warn about in-scope publications withheld only for a missing tenant DID.

    These are mapped to the calling connector and ready to be served, but
    their tenant has no DID (SPEED-1287), so they are withheld. Publication
    and tenant IDs only, never the tenant name.
    """
    withheld = (
        DataspacePublication.objects.filter(
            status=DataspacePublication.Status.APPROVED,
            visibility=DataspacePublication.Visibility.LISTED,
        )
        .filter(_NO_TENANT_DID)
        .filter(sovereign_tenant__dataspace_connectors__client_id=getattr(request, "connector_client_id", "") or "")
        .only("id", "asset_id", "sovereign_tenant_id")
    )
    if asset_id is not None:
        withheld = withheld.filter(asset_id=asset_id)
    for publication in withheld:
        _warn_unserved_missing_tenant_did(publication)


def _transfer_body(transfer):
    """Serialize a transfer to the contract `Transfer` resource (§3.5)."""
    body = {
        "id": _transfer_urn(transfer.provider_pid),
        "state": transfer.state,
        "asset_id": (f"{ASSET_URN_PREFIX}{transfer.publication.asset_id}" if transfer.publication_id else None),
        "agreement_id": transfer.agreement_id,
        "consumer_did": transfer.consumer_did,
        "data_plane": transfer.data_plane,
        "created_at": transfer.created_at.isoformat(),
        "started_at": transfer.started_at.isoformat() if transfer.started_at else None,
        "completed_at": transfer.completed_at.isoformat() if transfer.completed_at else None,
        "bytes_transferred": transfer.bytes_transferred,
        "error": None,
        "status_href": _transfer_status_href(transfer),
    }
    failed_states = (DataspaceTransfer.State.FAILED, DataspaceTransfer.State.TERMINATED)
    if transfer.state in failed_states and transfer.error_code:
        body["error"] = {
            "code": transfer.error_code,
            "reason": transfer.error_reason,
            "occurred_at": (transfer.error_occurred_at.isoformat() if transfer.error_occurred_at else None),
        }
    return body


def _listed(values):
    """The values for a "Supported: ..." message, or "none" when nothing is supported."""
    values = list(values)
    return ", ".join(values) if values else "none"


def _problem(status_code, slug, title, detail, request=None, instance=None):
    """Build an RFC 7807 problem+json response (contract §2)."""
    body = {
        "type": f"{PROBLEM_BASE}{slug}",
        "title": title,
        "status": status_code,
        "detail": detail,
    }
    if instance:
        body["instance"] = instance
    if request is not None:
        # The effective request id (middleware-assigned when the inbound header
        # was absent or malformed), so body and X-Request-Id agree.
        body["request_id"] = _request_id(request)
    return Response(body, status=status_code, content_type="application/problem+json")


_DCAT_CONTEXT = {
    "dcat": "https://www.w3.org/ns/dcat#",
    "dct": "http://purl.org/dc/terms/",
    "odrl": "http://www.w3.org/ns/odrl/2/",
    "xsd": "http://www.w3.org/2001/XMLSchema#",
    "foaf": "http://xmlns.com/foaf/0.1/",
}

_PARQUET_FORMAT_IRI = "https://www.iana.org/assignments/media-types/application/vnd.apache.parquet"


MAX_AUDIT_BATCH_SIZE = 500
DATASPACE_AUDIT_NAMESPACE = uuid.uuid5(uuid.NAMESPACE_URL, "speedymesh:dataspace-audit")


class DataspaceAuditEventSerializer(serializers.Serializer):
    CATALOG_VIEWED = "CATALOG_VIEWED"
    NEGOTIATION_REQUESTED = "NEGOTIATION_REQUESTED"
    NEGOTIATION_AGREED = "NEGOTIATION_AGREED"
    NEGOTIATION_DECLINED = "NEGOTIATION_DECLINED"
    TRANSFER_STARTED = "TRANSFER_STARTED"
    TRANSFER_COMPLETED = "TRANSFER_COMPLETED"
    TRANSFER_FAILED = "TRANSFER_FAILED"
    TRANSFER_TERMINATED = "TRANSFER_TERMINATED"
    POLICY_VIOLATION_OBSERVED = "POLICY_VIOLATION_OBSERVED"
    ASSET_CATALOGUE_REGISTERED = "ASSET_CATALOGUE_REGISTERED"
    ASSET_CATALOGUE_WITHDRAWN = "ASSET_CATALOGUE_WITHDRAWN"

    EVENT_TYPES = [
        CATALOG_VIEWED,
        NEGOTIATION_REQUESTED,
        NEGOTIATION_AGREED,
        NEGOTIATION_DECLINED,
        TRANSFER_STARTED,
        TRANSFER_COMPLETED,
        TRANSFER_FAILED,
        TRANSFER_TERMINATED,
        POLICY_VIOLATION_OBSERVED,
        ASSET_CATALOGUE_REGISTERED,
        ASSET_CATALOGUE_WITHDRAWN,
    ]
    SEVERITIES = ["INFO", "WARN", "ERROR"]

    id = serializers.CharField(max_length=128)
    type = serializers.ChoiceField(choices=EVENT_TYPES)
    occurred_at = serializers.DateTimeField()
    actor_did = serializers.CharField(required=False, allow_null=True, allow_blank=True)
    asset_id = serializers.CharField(required=False, allow_null=True, allow_blank=True)
    agreement_id = serializers.CharField(required=False, allow_null=True, allow_blank=True)
    transfer_id = serializers.CharField(required=False, allow_null=True, allow_blank=True)
    severity = serializers.ChoiceField(choices=SEVERITIES)
    payload = serializers.DictField(required=False, default=dict)

    REQUIRED_FIELDS_BY_TYPE = {
        NEGOTIATION_REQUESTED: ["actor_did", "asset_id"],
        NEGOTIATION_AGREED: ["actor_did", "asset_id", "agreement_id"],
        NEGOTIATION_DECLINED: ["actor_did", "asset_id"],
        TRANSFER_STARTED: ["transfer_id", "agreement_id"],
        TRANSFER_COMPLETED: ["transfer_id"],
        TRANSFER_FAILED: ["transfer_id"],
        TRANSFER_TERMINATED: ["transfer_id"],
        POLICY_VIOLATION_OBSERVED: ["actor_did", "asset_id"],
        ASSET_CATALOGUE_REGISTERED: ["asset_id"],
        ASSET_CATALOGUE_WITHDRAWN: ["asset_id"],
    }

    def validate(self, attrs):
        event_type = attrs["type"]
        missing = [field for field in self.REQUIRED_FIELDS_BY_TYPE.get(event_type, []) if not attrs.get(field)]
        if missing:
            raise serializers.ValidationError(
                {field: "This field is required for this event type." for field in missing}
            )

        payload = attrs.get("payload") or {}
        if event_type == self.NEGOTIATION_DECLINED and not payload.get("reason"):
            raise serializers.ValidationError({"payload.reason": "This field is required for this event type."})
        if event_type == self.TRANSFER_FAILED and not payload.get("error_code"):
            raise serializers.ValidationError({"payload.error_code": "This field is required for this event type."})
        if event_type == self.TRANSFER_TERMINATED and not payload.get("reason"):
            raise serializers.ValidationError({"payload.reason": "This field is required for this event type."})
        return attrs


class DataspaceAuditBatchSerializer(serializers.Serializer):
    events = serializers.ListField(
        child=DataspaceAuditEventSerializer(),
        allow_empty=False,
        max_length=MAX_AUDIT_BATCH_SIZE,
    )

    def validate_events(self, events):
        event_ids = [event["id"] for event in events]
        duplicate_ids = sorted({event_id for event_id in event_ids if event_ids.count(event_id) > 1})
        if duplicate_ids:
            raise serializers.ValidationError(f"Duplicate event IDs in batch: {', '.join(duplicate_ids)}")
        return events


def _stable_dataspace_uuid(value):
    return uuid.uuid5(DATASPACE_AUDIT_NAMESPACE, value)


def _dataspace_actor_uuid(event, request):
    actor = event.get("actor_did")
    if actor:
        return _stable_dataspace_uuid(f"actor:{actor}")
    # No actor_did on the event: attribute it to the calling connector, never
    # to request.user, which is a connector principal here (SPEED-1265).
    client_id = getattr(request, "connector_client_id", "") or "anonymous"
    return _stable_dataspace_uuid(f"connector-client:{client_id}")


def _dataspace_resource_uuid(event):
    identifier = event.get("asset_id") or event.get("agreement_id") or event.get("transfer_id") or event["id"]
    return _stable_dataspace_uuid(f"resource:{identifier}")


def _dataspace_audit_metadata(event, request):
    return {
        "category": "dataspace_federation",
        "source": "dataspace_connector",
        "source_event_id": event["id"],
        "severity": event["severity"],
        "actor_did": event.get("actor_did"),
        "asset_id": event.get("asset_id"),
        "agreement_id": event.get("agreement_id"),
        "transfer_id": event.get("transfer_id"),
        "payload": event.get("payload") or {},
        "request_id": _request_id(request),
    }


def _normalized_idempotency_key(request):
    """The request's Idempotency-Key as a canonical UUID string, or None.

    Only the canonical UUID form is ever stored: the header is
    caller-controlled and could carry a credential, so the audit row must not
    persist it verbatim. A value that is not a UUID is refused by the
    endpoints themselves and is not recorded.
    """
    raw = request.headers.get("Idempotency-Key")
    if not raw:
        return None
    try:
        return str(uuid.UUID(str(raw)))
    except (ValueError, AttributeError, TypeError):
        return None


def _adapter_body_hash(request):
    """SHA-256 of the canonical request body, or None when unresolvable.

    Stored on the per-call audit row so `/audit` can tell a same-key replay
    (same body, 204) from a key reused with different content (409), without a
    table of its own (SPEED-1265).
    """
    if not request.headers.get("Idempotency-Key"):
        return None
    try:
        payload = json.dumps(request.data, sort_keys=True, separators=(",", ":"), default=str)
    except Exception:
        return None
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _previous_adapter_call(request, idempotency_key, connector_client_id, window=timedelta(hours=24)):
    """The connector's most recent *successful* call for this endpoint and key.

    Only a 204 row counts: a refused or failed attempt (401/403/409/500/503)
    must never turn a later retry into a "replay" that skips the work. The
    lookup is scoped to the calling connector so one connector's key can never
    answer another connector's retry.
    """
    return (
        AuditLog.objects.filter(
            event_type="DATASPACE_ADAPTER_CALL",
            metadata__category="dataspace_adapter_call",
            metadata__endpoint=request.path,
            metadata__actor=connector_client_id,
            metadata__status=status.HTTP_204_NO_CONTENT,
            metadata__idempotency_key=str(idempotency_key),
            timestamp__gte=timezone.now() - window,
        )
        .order_by("-timestamp")
        .first()
    )


class AdapterAPIView(APIView):
    """Base class for the six Adapter API views (contract §2, ADR §7).

    * only a connector's active service-account token authenticates;
    * the calling client must be on the allow-list;
    * every call, refused or accepted, writes exactly one
      ``DATASPACE_ADAPTER_CALL`` audit row; a call whose row cannot be written
      fails with 5xx rather than passing unrecorded;
    * authentication and permission failures answer ``application/problem+json``,
      and a 401 carries ``WWW-Authenticate: Bearer``.
    """

    authentication_classes = [ConnectorAuthentication]
    permission_classes = [ConnectorAllowListPermission]

    def dispatch(self, request, *args, **kwargs):
        request_id = _request_id(request)
        try:
            response = super().dispatch(request, *args, **kwargs)
        except Exception:
            # Unhandled failure: record it, then surface the original error.
            try:
                self._record_adapter_call(getattr(self, "request", request), 500, request_id)
            except Exception:
                logger.exception("Failed to record a refused Adapter API call")
            raise
        try:
            self._record_adapter_call(self.request, response.status_code, request_id)
        except Exception:
            logger.exception("Failed to record an Adapter API call")
            problem = _problem(
                500,
                "audit-write-failed",
                "Audit write failed",
                "The call could not be recorded and was refused.",
                request,
            )
            return self.finalize_response(self.request, problem)
        response["X-Request-Id"] = request_id
        return response

    def handle_exception(self, exc):
        response = super().handle_exception(exc)
        if response is None or response.status_code not in (401, 403, 503):
            return response
        slugs = {
            401: ("unauthorized", "Unauthorized"),
            403: ("forbidden", "Forbidden"),
            503: ("identity-provider-unavailable", "Identity provider unavailable"),
        }
        slug, title = slugs[response.status_code]
        detail = response.data.get("detail") if isinstance(response.data, dict) else None
        problem = _problem(response.status_code, slug, title, str(detail or title), request=self.request)
        authenticate = response.get("WWW-Authenticate")
        if authenticate:
            problem["WWW-Authenticate"] = authenticate
        return problem

    def _record_adapter_call(self, request, status_code, request_id=None):
        """One audit row per call: actor, request ID, method, endpoint, status."""
        client_id = getattr(request, "connector_client_id", "") or ""
        actor = client_id or "anonymous"
        AuditLog.objects.create(
            event_type="DATASPACE_ADAPTER_CALL",
            user_id=_stable_dataspace_uuid(f"adapter-connector:{actor}"),
            resource_type="dataspace",
            resource_id=_stable_dataspace_uuid(f"adapter-call:{request.method}:{request.path}"),
            metadata={
                "category": "dataspace_adapter_call",
                "actor": client_id,
                "request_id": request_id or _request_id(request),
                "method": request.method,
                "endpoint": request.path,
                "status": status_code,
                "idempotency_key": _normalized_idempotency_key(request),
                "body_sha256": _adapter_body_hash(request),
            },
        )


class DataspaceAssetSerializer(serializers.ModelSerializer):
    id = serializers.SerializerMethodField()
    title = serializers.CharField(source="data_product.name")
    policy_id = serializers.SerializerMethodField()
    modified = serializers.DateTimeField(source="published_at")
    publisher_did = serializers.SerializerMethodField()
    participant_did = serializers.SerializerMethodField()
    operator_did = serializers.SerializerMethodField()

    def get_id(self, obj):
        # The stable asset URN, the same identifier the detail and policy
        # routes accept unchanged (contract §3.1, SPEED-1287).
        return f"{ASSET_URN_PREFIX}{obj.asset_id}"

    def get_policy_id(self, obj):
        # The policy URN the policy endpoint serves as the document's uid
        # (contract §3.1: policy_id is required and stable per asset version).
        return policy_urn(obj.asset_id)

    def get_publisher_did(self, obj):
        # The publishing organization's DID (ADR 2026-09-24 §7): the tenant,
        # never the host. Only DID-bearing publications are served (SPEED-1287).
        return obj.sovereign_tenant.did

    def get_participant_did(self, obj):
        # The participant the catalogue is served to is the publishing tenant
        # in v1.0-draft (ADR 2026-08-13 §4, SPEED-1287).
        return obj.sovereign_tenant.did

    def get_operator_did(self, obj):
        # The platform host's DID (ADR 2026-09-24 §7): distinct from the
        # tenant's publisher/participant DIDs (SPEED-1287).
        return settings.OPERATOR_DID

    class Meta:
        model = DataspacePublication
        fields = ["id", "title", "policy_id", "modified", "publisher_did", "participant_did", "operator_did"]


class DataspaceAssetCursorPagination(CursorPagination):
    page_size = 50
    ordering = ("-published_at", "asset_id")
    page_size_query_param = "limit"
    max_page_size = 500

    def get_paginated_response(self, data):
        next_link = self.get_next_link()
        next_cursor = None
        if next_link:
            next_cursor = parse_qs(urlparse(next_link).query).get(self.cursor_query_param, [None])[0]
        return Response(
            {
                "items": data,
                "next_cursor": next_cursor,
            }
        )


class DataspaceAssetsView(AdapterAPIView):
    @swagger_auto_schema(
        operation_summary="List published dataspace assets",
        tags=["Dataspace"],
        operation_description=(
            "Returns the approved, listed publications of the tenants the calling connector "
            "serves, as dataspace assets: the catalogue is per viewer (ADR 2026-09-24 §7), and "
            "a connector with no configured scope gets an empty page. Each asset names its "
            "publishing organization: `publisher_did` and `participant_did` are the tenant's "
            "DID, `operator_did` is the platform host's. "
            "Asset `id` values are URNs (`urn:uuid:<uuid>`), usable unchanged on the detail "
            "and policy routes. Filter by dataspace ID or participant DID and paginate with "
            "cursors."
        ),
        manual_parameters=[
            openapi.Parameter(
                "dataspace",
                openapi.IN_QUERY,
                type=openapi.TYPE_STRING,
                required=False,
                description="Filter by dataspace ID",
            ),
            openapi.Parameter(
                "participant",
                openapi.IN_QUERY,
                type=openapi.TYPE_STRING,
                required=False,
                description="Filter by participant DID (the publishing tenant's DID); an unknown DID returns an empty page",
            ),
            openapi.Parameter(
                "limit",
                openapi.IN_QUERY,
                type=openapi.TYPE_INTEGER,
                required=False,
                description="Maximum number of assets to return",
            ),
        ],
        responses={200: openapi.Response("Paginated list of dataspace assets")},
    )
    def get(self, request):
        qs = _served_publications(request).select_related("data_product", "published_by", "sovereign_tenant")
        dataspace = request.query_params.get("dataspace")
        if dataspace:
            qs = qs.filter(dataspace_id=dataspace)
        participant = request.query_params.get("participant")
        if participant:
            qs = qs.filter(sovereign_tenant__did=participant)

        # A publication withheld for a missing tenant DID disappears from the
        # list without a trace unless it is logged (SPEED-1287); the warning
        # covers the calling connector's own scope (SPEED-1288).
        _warn_withheld_for_missing_tenant_did(request)

        paginator = DataspaceAssetCursorPagination()
        page = paginator.paginate_queryset(qs, request)
        serializer = DataspaceAssetSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)


class AssetPolicyView(AdapterAPIView):
    @swagger_auto_schema(
        operation_summary="ODRL policy bound to a published asset",
        tags=["Dataspace"],
        operation_description=(
            "Returns the ODRL policy document governing access to the asset. "
            "The asset id may be sent as its URN (`urn:uuid:<uuid>`) or as a bare UUID. "
            "Only policies for approved publications of tenants that have a DID and that the "
            "calling connector serves can be retrieved; an asset outside the connector's scope "
            "answers the same 404 as an unpublished one. "
            "The document includes a JsonWebSignature2020 proof block signed with "
            "the operator's private key (when DATASPACE_SIGNING_KEY_PEM is configured), "
            "allowing consumers to verify the policy has not been tampered with. "
            "The verification method is {OPERATOR_DID}#policy-signing-key. "
            "Supports ETag revalidation."
        ),
        responses={
            200: openapi.Response("ODRL policy document (application/ld+json)"),
            304: "Not modified",
            401: "Not authenticated",
            404: "No policy found for this asset or asset is not approved",
        },
    )
    def get(self, request, asset_id):
        req_id = _request_id(request)
        # The path carries the id as sent: a malformed one answers a problem
        # 404 that echoes it, never an HTML page (SPEED-1287).
        parsed_asset_id = _parse_asset_id(asset_id)

        pub = None
        if parsed_asset_id is not None:
            pub = (
                _served_publications(request)
                .select_related("data_product", "sovereign_tenant")
                .filter(asset_id=parsed_asset_id)
                .first()
            )
            if pub is None:
                # In scope and ready, withheld only for a missing tenant DID
                # (SPEED-1287); an out-of-scope asset is simply not found
                # (SPEED-1288).
                _warn_withheld_for_missing_tenant_did(request, asset_id=parsed_asset_id)
        if pub is None:
            return _problem_response(
                404,
                "policy-not-found",
                "Policy not found",
                f"No policy is bound to asset {asset_id}",
                req_id,
            )

        policy_doc = build_odrl_policy(pub)

        # ETag is computed before signing so it is stable regardless of the
        # timestamp embedded in the proof block.
        etag = policy_etag(policy_doc)

        # GZipMiddleware (and upstream proxies) rewrite our strong ETag to a
        # weak one (W/"..."), so strip the marker before comparing or 304
        # revalidation would silently never match.
        if_none_match = request.META.get("HTTP_IF_NONE_MATCH", "")
        if if_none_match.startswith("W/"):
            if_none_match = if_none_match[2:]
        if if_none_match == etag:
            resp = HttpResponse(status=304)
            resp["ETag"] = etag
            resp["X-Request-Id"] = req_id
            return resp

        signed_doc = sign_odrl_policy(policy_doc)
        body = json.dumps(signed_doc, default=str)

        resp = HttpResponse(body, content_type=_LD_JSON)
        resp["ETag"] = etag
        resp["X-Request-Id"] = req_id
        return resp


class DataspaceAssetSelfDescriptionSerializer(serializers.ModelSerializer):
    def to_representation(self, pub):
        dp = pub.data_product
        desc = dp.description
        if isinstance(desc, dict):
            desc = desc.get("purpose", desc.get("text", ""))

        distributions = []
        for port in dp.output_ports or []:
            contract_id = port.get("dataContractId")
            if contract_id:
                distributions.append(
                    {
                        "@type": "dcat:Distribution",
                        "dct:format": {"@id": _PARQUET_FORMAT_IRI},
                        "dcat:accessService": {"@id": f"urn:uuid:{contract_id}"},
                    }
                )

        keywords = [t.name for t in dp.tags.all()]

        # The publishing organization is the tenant (ADR 2026-08-13 §4): its
        # DID and name, never the host's (SPEED-1287).
        tenant = pub.sovereign_tenant
        doc = {
            "@context": _DCAT_CONTEXT,
            "@type": "dcat:Dataset",
            "@id": f"urn:uuid:{pub.asset_id}",
            "dct:title": dp.name,
            "dct:description": desc,
            "dct:issued": dp.creation_date.isoformat() if dp.creation_date else None,
            "dct:modified": dp.last_update.isoformat() if dp.last_update else None,
            "dcat:version": dp.version,
            "dct:publisher": {
                "@type": "foaf:Agent",
                "@id": tenant.did,
                "foaf:name": tenant.org_name,
            },
            "dcat:distribution": distributions,
        }

        if keywords:
            doc["dcat:keyword"] = keywords
        if dp.domain_id:
            doc["dcat:theme"] = dp.domain.name
        # Every publication carries a built policy; its URN is the one the
        # policy endpoint serves (contract §3.2/§3.3, SPEED-1267 review). The
        # top-level policy_id links the self-description to that policy
        # without a second call (contract §3.2, SPEED-1287).
        doc["odrl:hasPolicy"] = {"@id": policy_urn(pub.asset_id)}
        doc["policy_id"] = policy_urn(pub.asset_id)

        return doc

    class Meta:
        model = DataspacePublication
        fields = []


class DataspaceAssetDetailView(AdapterAPIView):
    @swagger_auto_schema(
        operation_summary="Get dataspace asset self-description",
        tags=["Dataspace"],
        operation_description=(
            "Returns the full DCAT v3 self-description of a published dataspace asset as JSON-LD. "
            "The asset id may be sent as its URN (`urn:uuid:<uuid>`, as returned by the asset "
            "list) or as a bare UUID; anything else answers a 404 problem. "
            "`dct:publisher` names the publishing organization (the tenant's DID and name), and "
            "the top-level `policy_id` links the asset to its policy. "
            "Returns 404 if the asset does not exist, is not approved and listed, belongs to "
            "a tenant without a DID, or is outside the tenants the calling connector serves."
        ),
        responses={
            200: openapi.Response("DCAT v3 JSON-LD self-description"),
            404: openapi.Response("Asset not found or not published"),
        },
    )
    def get(self, request, asset_id):
        # The path carries the id as sent: a malformed one answers a problem
        # 404 that echoes it, never an HTML page (SPEED-1287).
        parsed_asset_id = _parse_asset_id(asset_id)

        pub = None
        if parsed_asset_id is not None:
            pub = (
                _served_publications(request)
                .select_related("data_product", "data_product__domain", "published_by", "sovereign_tenant")
                .prefetch_related("data_product__tags")
                .filter(asset_id=parsed_asset_id)
                .first()
            )
            if pub is None:
                # In scope and ready, withheld only for a missing tenant DID
                # (SPEED-1287); an out-of-scope asset is simply not found
                # (SPEED-1288).
                _warn_withheld_for_missing_tenant_did(request, asset_id=parsed_asset_id)
        if pub is None:
            return _problem_response(
                404,
                "asset-not-found",
                "Asset not found",
                f"No published asset found for asset_id '{asset_id}'.",
                _request_id(request),
            )
        serializer = DataspaceAssetSelfDescriptionSerializer(pub)
        return Response(serializer.data, content_type="application/ld+json")


class DataspaceTransferRequestView(AdapterAPIView):
    # Minimal per-plane required keys in `target` (contract §3.4 target table).
    _REQUIRED_TARGET_FIELDS = {
        DataspaceTransfer.DataPlane.HTTP_PULL: ["endpoint"],
        DataspaceTransfer.DataPlane.HTTP_PUSH: ["endpoint"],
        DataspaceTransfer.DataPlane.S3: ["bucket", "region"],
        DataspaceTransfer.DataPlane.FHIR_PUSH: ["endpoint", "profile"],
    }

    @swagger_auto_schema(
        operation_summary="Start a data transfer under an agreement",
        tags=["Dataspace"],
        operation_description=(
            "Instructs the adapter to prepare and emit data for a negotiated agreement. "
            "Asynchronous: returns 202 with a Transfer in REQUESTED state; bytes have not "
            "moved yet. Requires an `Idempotency-Key` header (UUID); a repeat with the same "
            "key returns the original transfer. Only assets of the tenants the calling "
            "connector serves may be requested; an out-of-scope asset answers 404, decided "
            "before the 409 for a withdrawn one."
        ),
        manual_parameters=[
            openapi.Parameter(
                "Idempotency-Key",
                openapi.IN_HEADER,
                type=openapi.TYPE_STRING,
                required=True,
                description="UUID; safe retry within 24h",
            ),
        ],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["asset_id", "agreement_id", "consumer_did", "data_plane", "target"],
            properties={
                "asset_id": openapi.Schema(
                    type=openapi.TYPE_STRING, description="Published asset id (UUID or urn:uuid:<uuid>)"
                ),
                "agreement_id": openapi.Schema(
                    type=openapi.TYPE_STRING,
                    description="Negotiated agreement URN; logged, not validated by the adapter",
                ),
                "consumer_did": openapi.Schema(
                    type=openapi.TYPE_STRING, example="did:web:smelter-malaysia.example/connector"
                ),
                "data_plane": openapi.Schema(type=openapi.TYPE_STRING, enum=list(DataspaceTransfer.DataPlane.values)),
                "target": openapi.Schema(type=openapi.TYPE_OBJECT, description="Plane-specific destination descriptor"),
                "options": openapi.Schema(type=openapi.TYPE_OBJECT, description="pseudonymize_fields / format_hint"),
            },
        ),
        responses={
            202: openapi.Response("Transfer accepted (state: REQUESTED)"),
            400: openapi.Response("Malformed request (problem+json)"),
            404: openapi.Response(
                "Asset not found, not published, or outside the tenants this connector serves (problem+json)"
            ),
            409: openapi.Response("Idempotency conflict, or the in-scope asset is withdrawn (problem+json)"),
            422: openapi.Response("Unsupported data_plane or invalid target (problem+json)"),
        },
    )
    def post(self, request):
        instance = TRANSFER_BASE_PATH

        # Idempotency-Key is mandatory on POST (contract §2).
        idem_raw = request.headers.get("Idempotency-Key")
        if not idem_raw:
            return _problem(
                400,
                "missing-idempotency-key",
                "Missing Idempotency-Key",
                "POST /transfers requires an Idempotency-Key header (UUID).",
                request,
                instance,
            )
        try:
            idem_key = uuid.UUID(str(idem_raw))
        except ValueError:
            return _problem(
                400,
                "invalid-idempotency-key",
                "Invalid Idempotency-Key",
                "Idempotency-Key must be a UUID.",
                request,
                instance,
            )

        data = request.data
        asset_id_raw = data.get("asset_id")
        agreement_id = data.get("agreement_id")
        consumer_did = data.get("consumer_did")
        data_plane = data.get("data_plane")
        target = data.get("target")
        options = data.get("options") or {}
        if not isinstance(options, dict):
            return _problem(
                422,
                "invalid-request",
                "Invalid transfer request",
                "options must be an object.",
                request,
                instance,
            )

        missing = [
            f
            for f, v in [
                ("asset_id", asset_id_raw),
                ("agreement_id", agreement_id),
                ("consumer_did", consumer_did),
                ("data_plane", data_plane),
                ("target", target),
            ]
            if not v
        ]
        if missing:
            return _problem(
                400,
                "invalid-request",
                "Invalid transfer request",
                f"Missing required field(s): {', '.join(missing)}",
                request,
                instance,
            )

        asset_id = _parse_asset_id(asset_id_raw)
        if asset_id is None:
            return _problem(
                400,
                "invalid-request",
                "Invalid transfer request",
                "asset_id is not a valid asset identifier.",
                request,
                instance,
            )

        if data_plane not in DataspaceTransfer.DataPlane.values:
            return _problem(
                422,
                "unsupported-data-plane",
                "Unsupported data plane",
                f"data_plane '{data_plane}' is not supported. Supported: {_listed(supported_data_planes())}.",
                request,
                instance,
            )

        if not isinstance(target, dict):
            return _problem(
                422,
                "invalid-target",
                "Invalid transfer target",
                "target must be an object.",
                request,
                instance,
            )
        missing_target = [f for f in self._REQUIRED_TARGET_FIELDS[data_plane] if not target.get(f)]
        if missing_target:
            return _problem(
                422,
                "invalid-target",
                "Invalid transfer target",
                f"target missing field(s) for {data_plane}: {', '.join(missing_target)}",
                request,
                instance,
            )
        endpoint = target.get("endpoint")
        if endpoint:
            if not isinstance(endpoint, str):
                return _problem(
                    422,
                    "invalid-target",
                    "Invalid transfer target",
                    "target.endpoint must be a string.",
                    request,
                    instance,
                )
            try:
                _validate_url(endpoint)
            except DjangoValidationError:
                return _problem(
                    422,
                    "invalid-target",
                    "Invalid transfer target",
                    "target.endpoint is not a valid URL.",
                    request,
                    instance,
                )

        # Idempotent replay: same connector and key returns the original
        # descriptor (§3.4). Scoped to the calling connector so connector B
        # reusing connector A's key never receives A's transfer (SPEED-1265).
        connector_client_id = getattr(request, "connector_client_id", "") or ""
        existing = (
            DataspaceTransfer.objects.select_related("publication")
            .filter(connector_client_id=connector_client_id, idempotency_key=idem_key)
            .first()
        )
        if existing is not None:
            existing_asset_id = existing.publication.asset_id if existing.publication else None
            if (
                existing.agreement_id != agreement_id
                or existing.consumer_did != consumer_did
                or existing.data_plane != data_plane
                or existing_asset_id != asset_id
            ):
                return _problem(
                    409,
                    "idempotency-conflict",
                    "Idempotency conflict",
                    "Idempotency-Key already used with different transfer parameters.",
                    request,
                    instance,
                )
            return self._accepted(existing)

        refusal = self._refuse_unsupported_request(request, instance, data_plane, target, options)
        if refusal is not None:
            return refusal

        # Resolve the published asset. agreement_id is logged, not validated (§3.4).
        # Scope comes first (SPEED-1288): a connector requests only assets of
        # the tenants it serves, and an asset outside that scope answers 404
        # before any other rule can speak — so only in-scope withdrawn assets
        # keep SPEED-1286's 409 `asset-revoked`, and a draft's asset id never
        # leaks. Inside the scope, a withdrawn publication answers 409
        # `asset-revoked`, so a connector can tell "no longer published" from
        # "never existed" (contract §3.4). Every other unpublished state —
        # draft, in review, rejected, unlisted — still answers 404. So does an
        # approved asset whose tenant has no DID: the catalogue must name the
        # publisher (SPEED-1287).
        pub = (
            DataspacePublication.objects.select_related("data_product", "sovereign_tenant")
            .filter(asset_id=asset_id)
            .first()
        )
        if pub is None or not _connector_serves_publication(pub, connector_client_id):
            return _problem(
                404,
                "asset-not-found",
                "Asset not found",
                f"No published asset found for asset_id '{asset_id_raw}'.",
                request,
                instance,
            )
        if pub.status == DataspacePublication.Status.REVOKED:
            return _problem(
                409,
                "asset-revoked",
                "Asset no longer published",
                f"Asset '{asset_id_raw}' is no longer published.",
                request,
                instance,
            )
        if (
            pub.status != DataspacePublication.Status.APPROVED
            or pub.visibility != DataspacePublication.Visibility.LISTED
        ):
            return _problem(
                404,
                "asset-not-found",
                "Asset not found",
                f"No published asset found for asset_id '{asset_id_raw}'.",
                request,
                instance,
            )
        if not _tenant_did(pub):
            _warn_unserved_missing_tenant_did(pub)
            return _problem(
                404,
                "asset-not-found",
                "Asset not found",
                f"No published asset found for asset_id '{asset_id_raw}'.",
                request,
                instance,
            )

        pseudonymize_fields = options.get("pseudonymize_fields") or []
        applied_rules = {
            "policy": policy_urn(pub.asset_id),
            "data_contract_ids": [
                port["dataContractId"] for port in (pub.data_product.output_ports or []) if port.get("dataContractId")
            ],
            "pseudonymize_fields": pseudonymize_fields,
            "format_hint": options.get("format_hint"),
        }
        if pseudonymize_fields:
            # Accepted only in record_only mode: the fields are recorded, the data goes out unmodified.
            applied_rules["pseudonymization_applied"] = False

        try:
            transfer = DataspaceTransfer.objects.create(
                agreement_id=agreement_id,
                publication=pub,
                consumer_did=consumer_did,
                data_plane=data_plane,
                target=target,
                options=options,
                connector_client_id=connector_client_id,
                idempotency_key=idem_key,
                applied_rules=applied_rules,
            )
        except IntegrityError:
            # Concurrent request with the same connector and key won the race;
            # return the winner.
            existing = (
                DataspaceTransfer.objects.select_related("publication")
                .filter(connector_client_id=connector_client_id, idempotency_key=idem_key)
                .first()
            )
            if existing is None:
                return _problem(
                    409,
                    "idempotency-conflict",
                    "Idempotency conflict",
                    "Concurrent transfer request conflict; please retry.",
                    request,
                    instance,
                )
            return self._accepted(existing)

        return self._accepted(transfer)

    @staticmethod
    def _refuse_unsupported_request(request, instance, data_plane, target, options):
        """The checks that need no database lookup of the asset. Returns a problem response, or None."""
        supported_planes = supported_data_planes()
        if data_plane not in supported_planes:
            return _problem(
                422,
                "unsupported-data-plane",
                "Unsupported data plane",
                f"data_plane '{data_plane}' is not supported. Supported: {_listed(supported_planes)}.",
                request,
                instance,
            )

        auth_type = target.get("auth_type") or "none"
        if auth_type not in SUPPORTED_TARGET_AUTH_TYPES:
            return _problem(
                422,
                "unsupported-target-auth",
                "Unsupported target authentication",
                f"target.auth_type '{auth_type}' is not supported. Supported: {_listed(SUPPORTED_TARGET_AUTH_TYPES)}.",
                request,
                instance,
            )
        if auth_type == "bearer":
            token_ref = target.get("auth_token_ref")
            # Only whether the reference resolves is checked here; the token itself is never kept.
            if not isinstance(token_ref, str) or not token_ref or get_credential_resolver().resolve(token_ref) is None:
                return _problem(
                    422,
                    "unsupported-target-auth",
                    "Unsupported target authentication",
                    "target.auth_token_ref is missing or does not name a known credential.",
                    request,
                    instance,
                )

        try:
            validate_endpoint_scheme(
                target.get("endpoint"), allow_insecure=settings.DATASPACE_TRANSFER_ALLOW_INSECURE_TARGETS
            )
        except InvalidTarget as exc:
            return _problem(422, "invalid-target", "Invalid transfer target", str(exc), request, instance)

        format_hint = options.get("format_hint")
        if format_hint is not None and (not isinstance(format_hint, str) or format_hint not in FORMATS):
            return _problem(
                422,
                "unsupported-format",
                "Unsupported format",
                f"options.format_hint '{format_hint}' is not supported. Supported: {_listed(FORMATS)}.",
                request,
                instance,
            )

        pseudonymize_fields = options.get("pseudonymize_fields")
        if pseudonymize_fields is not None and (
            not isinstance(pseudonymize_fields, list) or not all(isinstance(f, str) for f in pseudonymize_fields)
        ):
            return _problem(
                422,
                "invalid-request",
                "Invalid transfer request",
                "options.pseudonymize_fields must be a list of field names.",
                request,
                instance,
            )
        if pseudonymize_fields and settings.DATASPACE_TRANSFER_PSEUDONYMIZATION != PSEUDONYMIZATION_RECORD_ONLY:
            return _problem(
                422,
                "pseudonymization-unsupported",
                "Pseudonymization is not supported",
                "options.pseudonymize_fields cannot be applied by this adapter, so the transfer is refused "
                "rather than sending the data unprotected.",
                request,
                instance,
            )
        return None

    @staticmethod
    def _accepted(transfer):
        resp = Response(
            _transfer_body(transfer),
            status=status.HTTP_202_ACCEPTED,
            content_type="application/json",
        )
        resp["Location"] = _transfer_status_href(transfer)
        return resp


class DataspaceTransferDetailView(AdapterAPIView):
    @swagger_auto_schema(
        operation_summary="Transfer status",
        tags=["Dataspace"],
        operation_description=(
            "Returns the current state of a transfer the adapter is managing "
            "and is pollable, but connectors should prefer audit "
            "events for state changes. Failed/terminated transfers carry an `error` "
            "object with code, reason, and occurred_at. Only the transfer's own "
            "requesting connector can read it; another connector gets 404."
        ),
        responses={
            200: openapi.Response("Transfer resource"),
            404: openapi.Response("Transfer not found (problem+json)"),
        },
    )
    def get(self, request, transfer_id):
        instance = f"{TRANSFER_BASE_PATH}/{transfer_id}"
        provider_pid = _parse_transfer_id(transfer_id)
        if provider_pid is None:
            return _problem(
                404,
                "transfer-not-found",
                "Transfer not found",
                f"'{transfer_id}' is not a valid transfer identifier.",
                request,
                instance,
            )
        # A transfer belongs to the connector that requested it (SPEED-1288):
        # another connector asking for it gets the same 404 as an unknown id.
        transfer = (
            DataspaceTransfer.objects.select_related("publication")
            .filter(
                provider_pid=provider_pid,
                connector_client_id=getattr(request, "connector_client_id", "") or "",
            )
            .first()
        )
        if transfer is None:
            return _problem(
                404,
                "transfer-not-found",
                "Transfer not found",
                f"No transfer found with id '{transfer_id}'.",
                request,
                instance,
            )
        return Response(_transfer_body(transfer), content_type="application/json")


class DataspaceAuditView(AdapterAPIView):
    @swagger_auto_schema(
        operation_summary="Record dataspace audit events",
        tags=["Dataspace"],
        operation_description=(
            "Accepts an atomic batch of external dataspace events from the Connector "
            "and persists them to the backend audit log. Existing event IDs are "
            "treated as already recorded. Requires a UUID `Idempotency-Key` "
            "(contract §2): replaying the same key with the same body returns 204 "
            "without adding events; the same key with a different body returns 409."
        ),
        manual_parameters=[
            openapi.Parameter(
                "Idempotency-Key",
                openapi.IN_HEADER,
                type=openapi.TYPE_STRING,
                required=True,
                description="UUID; safe retry within 24h",
            ),
        ],
        request_body=DataspaceAuditBatchSerializer,
        responses={
            204: "Audit events recorded",
            400: "Invalid audit batch or missing/non-UUID Idempotency-Key",
            409: "Idempotency conflict (same key, different body)",
            413: "Batch too large (>500 events)",
        },
    )
    def post(self, request):
        idem_raw = request.headers.get("Idempotency-Key")
        if not idem_raw:
            return _problem(
                400,
                "missing-idempotency-key",
                "Missing Idempotency-Key",
                "POST /audit requires an Idempotency-Key header (UUID).",
                request,
                "/api/dataspace/audit",
            )
        try:
            idem_key = uuid.UUID(str(idem_raw))
        except ValueError:
            return _problem(
                400,
                "invalid-idempotency-key",
                "Invalid Idempotency-Key",
                "Idempotency-Key must be a UUID.",
                request,
                "/api/dataspace/audit",
            )

        raw_events = request.data.get("events") if isinstance(request.data, dict) else None
        if isinstance(raw_events, list) and len(raw_events) > MAX_AUDIT_BATCH_SIZE:
            return _problem(
                413,
                "batch-too-large",
                "Audit batch too large",
                f"A batch may contain at most {MAX_AUDIT_BATCH_SIZE} events.",
                request,
                "/api/dataspace/audit",
            )

        # Safe retry: same key and same body within 24h is the same batch.
        # The key and the body hash live on the per-call audit row, so this
        # needs no table of its own (SPEED-1265). Only the calling connector's
        # successful (204) calls count; refused or failed attempts never make a
        # retry a replay. Different body: 409.
        body_hash = _adapter_body_hash(request)
        previous = _previous_adapter_call(request, idem_key, getattr(request, "connector_client_id", "") or "")
        if previous is not None:
            if previous.metadata.get("body_sha256") == body_hash:
                return Response(status=status.HTTP_204_NO_CONTENT)
            return _problem(
                409,
                "idempotency-conflict",
                "Idempotency conflict",
                "Idempotency-Key already used with a different audit batch.",
                request,
                "/api/dataspace/audit",
            )

        serializer = DataspaceAuditBatchSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        events = serializer.validated_data["events"]

        source_event_ids = [event["id"] for event in events]
        existing_event_ids = set(
            AuditLog.objects.filter(source_event_id__in=source_event_ids).values_list("source_event_id", flat=True)
        )

        with transaction.atomic():
            for event in events:
                if event["id"] in existing_event_ids:
                    continue
                AuditLog.objects.create(
                    event_type=event["type"],
                    user_id=_dataspace_actor_uuid(event, request),
                    timestamp=event["occurred_at"],
                    resource_type="dataspace",
                    resource_id=_dataspace_resource_uuid(event),
                    metadata=_dataspace_audit_metadata(event, request),
                    source_event_id=event["id"],
                )

        return Response(status=status.HTTP_204_NO_CONTENT)

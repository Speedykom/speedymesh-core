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
from tenant_mgmt.models import SovereignTenant
from utils.policy_signing import build_odrl_policy, policy_etag, sign_odrl_policy

from .authentication import ConnectorAllowListPermission, ConnectorAuthentication, ConnectorSwitchedOnPermission
from .models import DataspaceAccessRequest, DataspaceConnector, DataspacePublication, DataspaceTransfer
from .policy_rules import parse_policy_urn, publication_policy_urn
from .served_metadata import served_metadata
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

# The tenant must also take part in the dataspace: a suspended tenant's
# publications leave the catalogue at once (SPEED-1581). Together with a
# missing DID this is every publication withheld for its tenant.
_TENANT_NOT_TAKING_PART = ~SovereignTenant.takes_part_q("sovereign_tenant")
_TENANT_NOT_SERVED = _NO_TENANT_DID | _TENANT_NOT_TAKING_PART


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


def _warn_unserved_tenant_not_taking_part(publication):
    """Warn that a publication is withheld because its tenant does not take part (SPEED-1581).

    The publication and tenant IDs only, never the tenant name, as for a missing DID.
    """
    logger.warning(
        "Dataspace publication %s (asset %s) is not served on the Adapter API: its tenant %s does not take part "
        "in the dataspace",
        publication.pk,
        publication.asset_id,
        publication.sovereign_tenant_id,
    )


def _warn_unserved(publication):
    """Warn about a publication withheld for its tenant, with the reason that applies."""
    if not _tenant_did(publication):
        _warn_unserved_missing_tenant_did(publication)
    else:
        _warn_unserved_tenant_not_taking_part(publication)


def _connector_serves_publication(publication, connector_client_id) -> bool:
    """True when the calling connector serves the publication's tenant (SPEED-1288)."""
    if publication.sovereign_tenant_id is None:
        return False
    # A switched-off connector serves nothing (SPEED-1834); the call itself is
    # refused before this, so this is what the transfer worker relies on.
    return DataspaceConnector.objects.filter(
        client_id=connector_client_id,
        tenants=publication.sovereign_tenant_id,
        enabled=True,
    ).exists()


def _served_publications(request):
    """The publications the calling connector is served (SPEED-1288).

    Approved and listed publications of tenants that have a DID (SPEED-1287)
    and take part in the dataspace (SPEED-1581), restricted to the tenants the
    calling connector serves (ADR 2026-09-24 §7: the catalogue is per viewer).
    A connector with no ``DataspaceConnector`` row serves nothing.
    """
    return (
        DataspacePublication.objects.filter(
            status=DataspacePublication.Status.APPROVED,
            visibility=DataspacePublication.Visibility.LISTED,
        )
        .exclude(_TENANT_NOT_SERVED)
        .filter(sovereign_tenant__dataspace_connectors__client_id=getattr(request, "connector_client_id", "") or "")
    )


def _warn_withheld_for_tenant(request, asset_id=None):
    """Warn about in-scope publications withheld only for their tenant.

    These are mapped to the calling connector and ready to be served, but
    their tenant has no DID (SPEED-1287) or does not take part in the
    dataspace (SPEED-1581), so they are withheld. Publication and tenant IDs
    only, never the tenant name.
    """
    withheld = (
        DataspacePublication.objects.filter(
            status=DataspacePublication.Status.APPROVED,
            visibility=DataspacePublication.Visibility.LISTED,
        )
        .filter(_TENANT_NOT_SERVED)
        .filter(sovereign_tenant__dataspace_connectors__client_id=getattr(request, "connector_client_id", "") or "")
        .select_related("sovereign_tenant")
        .only("id", "asset_id", "sovereign_tenant_id", "sovereign_tenant__did")
    )
    if asset_id is not None:
        withheld = withheld.filter(asset_id=asset_id)
    for publication in withheld:
        _warn_unserved(publication)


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

    # The three events that feed the tenant's received-request queue
    # (SPEED-1291). Every other type is recorded in the audit log only.
    NEGOTIATION_TYPES = (NEGOTIATION_REQUESTED, NEGOTIATION_AGREED, NEGOTIATION_DECLINED)

    # payload.decision_record: the policy engine's decision snapshot. A closed
    # schema at every level — an unknown key must answer 400 rather than ride
    # along into the stored record (SPEED-1291).
    DECISION_RECORD_KEYS = {"policy_id", "evaluated_at", "outcome", "credentials", "clauses"}
    CREDENTIAL_KEYS = {"id", "type", "issuer"}
    CLAUSE_KEYS = {"rule_id", "rule_type", "action", "constraint", "result", "credential_id"}
    CLAUSE_REQUIRED_KEYS = {"rule_type", "action", "result"}
    CLAUSE_RULE_TYPES = ("permission", "prohibition", "obligation")
    CLAUSE_RESULTS = ("PASSED", "FAILED", "NOT_EVALUATED")
    DECISION_OUTCOMES = ("PERMIT", "DENY")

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
        if event_type in self.NEGOTIATION_TYPES:
            self._validate_negotiation_identity(attrs)
            self._validate_negotiation_payload(payload, event_type)
        return attrs

    # The access-request columns a NEGOTIATION_* event is copied into. A value
    # over its column's length answers 400 naming the event, rather than
    # failing the insert and losing the whole batch (SPEED-1291 review).
    NEGOTIATION_FIELD_LIMITS = {"actor_did": 512, "agreement_id": 255}
    NEGOTIATION_PAYLOAD_STRING_LIMITS = {"negotiation_id": 255, "consumer_org": 255, "purpose": None, "reason": None}

    def _validate_negotiation_identity(self, attrs):
        for field, limit in self.NEGOTIATION_FIELD_LIMITS.items():
            value = attrs.get(field)
            if value and len(value) > limit:
                raise serializers.ValidationError({field: f"Must be at most {limit} characters."})

    def _validate_negotiation_payload(self, payload, event_type):
        """The NEGOTIATION_* payload schema (contract §3.6, SPEED-1291)."""
        if not isinstance(payload, dict):
            raise serializers.ValidationError({"payload": "This field must be an object."})

        for key, limit in self.NEGOTIATION_PAYLOAD_STRING_LIMITS.items():
            value = payload.get(key)
            if value is None:
                continue
            if not isinstance(value, str):
                raise serializers.ValidationError({f"payload.{key}": "This field must be a string."})
            if limit is not None and len(value.strip()) > limit:
                raise serializers.ValidationError({f"payload.{key}": f"Must be at most {limit} characters."})

        credentials = payload.get("consumer_credentials")
        if credentials is not None and (
            not isinstance(credentials, list) or not all(isinstance(item, str) for item in credentials)
        ):
            raise serializers.ValidationError({"payload.consumer_credentials": "This field must be a list of strings."})

        record = payload.get("decision_record")
        if record is None:
            # An event without a record is accepted; the request stores null.
            return
        if event_type == self.NEGOTIATION_REQUESTED:
            # The engine has not decided when a negotiation is requested: a
            # record only rides on its outcome, AGREED or DECLINED.
            raise serializers.ValidationError(
                {"payload.decision_record": f"A {event_type} event carries no decision record."}
            )
        self._validate_decision_record(record, event_type)

    def _validate_decision_record(self, record, event_type):
        def error(path, message):
            raise serializers.ValidationError({f"payload.decision_record{path}": message})

        # The closed key sets keep unknown fields out; the string checks keep a
        # known field from carrying an object — a credential's `id` must not
        # carry the whole credential (SPEED-1291 review).
        def require_strings(item, keys, path):
            for key in sorted(keys):
                if key in item and not isinstance(item[key], str):
                    error(f"{path}.{key}", "This field must be a string.")

        if not isinstance(record, dict):
            error("", "This field must be an object.")
        unknown = sorted(set(record) - self.DECISION_RECORD_KEYS)
        if unknown:
            error(f".{unknown[0]}", "Unknown field.")
        for key in sorted(self.DECISION_RECORD_KEYS):
            if key not in record:
                error(f".{key}", "This field is required.")
        require_strings(record, ("policy_id", "evaluated_at", "outcome"), "")

        outcome = record["outcome"]
        if outcome not in self.DECISION_OUTCOMES:
            error(".outcome", f"Must be one of: {', '.join(self.DECISION_OUTCOMES)}.")
        expected = "PERMIT" if event_type == self.NEGOTIATION_AGREED else "DENY"
        if outcome != expected:
            error(".outcome", f"A {event_type} event carries a {expected} decision record.")

        # Credential entries carry references only — never the credential
        # content: the closed key set is what keeps them that way.
        credentials = record["credentials"]
        if not isinstance(credentials, list):
            error(".credentials", "This field must be a list.")
        for index, credential in enumerate(credentials):
            if not isinstance(credential, dict):
                error(f".credentials[{index}]", "Each credential must be an object.")
            unknown = sorted(set(credential) - self.CREDENTIAL_KEYS)
            if unknown:
                error(f".credentials[{index}].{unknown[0]}", "Unknown field.")
            for key in sorted(self.CREDENTIAL_KEYS):
                if key not in credential:
                    error(f".credentials[{index}].{key}", "This field is required.")
            require_strings(credential, self.CREDENTIAL_KEYS, f".credentials[{index}]")

        clauses = record["clauses"]
        if not isinstance(clauses, list):
            error(".clauses", "This field must be a list.")
        for index, clause in enumerate(clauses):
            if not isinstance(clause, dict):
                error(f".clauses[{index}]", "Each clause must be an object.")
            unknown = sorted(set(clause) - self.CLAUSE_KEYS)
            if unknown:
                error(f".clauses[{index}].{unknown[0]}", "Unknown field.")
            for key in sorted(self.CLAUSE_REQUIRED_KEYS):
                if key not in clause:
                    error(f".clauses[{index}].{key}", "This field is required.")
            require_strings(clause, self.CLAUSE_KEYS - {"constraint"}, f".clauses[{index}]")
            if clause["rule_type"] not in self.CLAUSE_RULE_TYPES:
                error(f".clauses[{index}].rule_type", f"Must be one of: {', '.join(self.CLAUSE_RULE_TYPES)}.")
            if clause["result"] not in self.CLAUSE_RESULTS:
                error(f".clauses[{index}].result", f"Must be one of: {', '.join(self.CLAUSE_RESULTS)}.")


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
        "connector_client_id": getattr(request, "connector_client_id", "") or "",
    }


def _negotiation_payload(event):
    payload = event.get("payload") or {}
    return payload if isinstance(payload, dict) else {}


def _queue_publication(event, connector_client_id):
    """The publication whose tenant's queue this NEGOTIATION_* event feeds.

    ``None`` means the event stays in the audit log alone (marked
    ``queue=ignored``): an unknown or non-UUID asset id, no publication for it,
    a tenant the calling connector does not serve (SPEED-1288), a tenant
    without a DID (SPEED-1287), or a publication that is neither live nor just
    revoked — a late event about a just-revoked publication is still recorded
    (SPEED-1291).
    """
    asset_id = _parse_asset_id(event.get("asset_id") or "")
    if asset_id is None:
        return None
    publication = DataspacePublication.objects.select_related("sovereign_tenant").filter(asset_id=asset_id).first()
    if publication is None or not _connector_serves_publication(publication, connector_client_id):
        return None
    if not _tenant_did(publication):
        return None
    if publication.status not in (DataspacePublication.Status.APPROVED, DataspacePublication.Status.REVOKED):
        return None
    return publication


def _record_source_event(access_request, source_event_id):
    access_request.source_event_ids = [*access_request.source_event_ids, source_event_id]


# The engine outcome an AGREED/DECLINED event may move a request to, from each
# current outcome. A pending request takes either outcome. An agreed request
# can still be declined later — the transfer gate fails closed on that
# reversal — but a declined request is final, and a repeated outcome changes
# nothing (SPEED-1291 review).
_ENGINE_TRANSITIONS = {
    DataspaceAccessRequest.EngineOutcome.PENDING: {
        DataspaceAccessRequest.EngineOutcome.AGREED,
        DataspaceAccessRequest.EngineOutcome.DECLINED,
    },
    DataspaceAccessRequest.EngineOutcome.AGREED: {DataspaceAccessRequest.EngineOutcome.DECLINED},
    DataspaceAccessRequest.EngineOutcome.DECLINED: set(),
}


def _negotiation_request(connector_client_id, negotiation_id):
    """The request of a (connector, negotiation), locked until the batch commits."""
    return (
        DataspaceAccessRequest.objects.select_for_update()
        .filter(connector_client_id=connector_client_id, negotiation_id=negotiation_id)
        .first()
    )


def _open_access_request(**fields):
    """Create a request, or return ``None`` when a concurrent batch already
    opened the same (connector, negotiation) — the caller then pairs with it.
    """
    try:
        with transaction.atomic():
            return DataspaceAccessRequest.objects.create(**fields)
    except IntegrityError:
        if not fields.get("negotiation_id"):
            raise
        return None


def _unidentified_outcome_match(connector_client_id, publication, requester_did, *, is_agreed, agreement_id):
    """The request an AGREED/DECLINED event without a negotiation id finishes.

    The newest still-pending request from the same connector for the same
    requester and asset. A ``NEGOTIATION_DECLINED`` can also come after the
    agreement (§3.6: a later decline still refuses the transfer), so without a
    pending request it matches the newest agreed one. A decline that names an
    ``agreement_id`` matches the request with that agreement first, whatever
    its outcome, since only a decided request carries one: a repeated decline
    then finds the request it already declined and changes nothing, instead
    of falling through to an unrelated pending request (SPEED-1291 review).
    Locked until the batch commits.
    """
    same_requester = DataspaceAccessRequest.objects.select_for_update().filter(
        connector_client_id=connector_client_id,
        publication=publication,
        requester_did=requester_did,
    )
    newest_first = ("-requested_at", "-id")
    agreed = same_requester.filter(engine_outcome=DataspaceAccessRequest.EngineOutcome.AGREED)
    if not is_agreed and agreement_id:
        named = same_requester.filter(agreement_id=agreement_id).order_by(*newest_first).first()
        if named is not None:
            return named
    pending = (
        same_requester.filter(engine_outcome=DataspaceAccessRequest.EngineOutcome.PENDING)
        .order_by(*newest_first)
        .first()
    )
    if pending is not None or is_agreed or agreement_id:
        return pending
    return agreed.order_by(*newest_first).first()


def _ingest_negotiation_event(event, publication, connector_client_id):
    """Feed one NEGOTIATION_* event into the tenant's received-request queue.

    ``NEGOTIATION_REQUESTED`` opens a request (one per connector and
    negotiation). ``NEGOTIATION_AGREED`` / ``NEGOTIATION_DECLINED`` update the
    request they finish — same connector and negotiation id, or without one see
    ``_unidentified_outcome_match`` — and open a new request when nothing
    matches (SPEED-1291).

    Returns ``"ignored"`` when the event changed no request: its negotiation id
    names a request for another asset or requester, or its outcome is not a
    move the request may make (see ``_ENGINE_TRANSITIONS``). Two batches
    carrying the same negotiation at once pair with one request rather than
    failing on the (connector, negotiation) constraint.
    """
    payload = _negotiation_payload(event)
    negotiation_id = (payload.get("negotiation_id") or "").strip()
    requester_did = event.get("actor_did") or ""
    source_event_id = event["id"]

    review_required = publication.manual_review_required
    review_status = (
        DataspaceAccessRequest.ReviewStatus.PENDING
        if review_required
        else DataspaceAccessRequest.ReviewStatus.NOT_REQUIRED
    )
    new_request_fields = {
        "publication": publication,
        "sovereign_tenant": publication.sovereign_tenant,
        "connector_client_id": connector_client_id,
        "requester_did": requester_did,
        "requester_org": (payload.get("consumer_org") or "").strip(),
        "negotiation_id": negotiation_id,
        "purpose": payload.get("purpose") or "",
        "consumer_credentials": payload.get("consumer_credentials") or [],
        "requested_at": event["occurred_at"],
        "review_required": review_required,
        "review_status": review_status,
        "source_event_ids": [source_event_id],
    }

    def same_request(access_request):
        return access_request.publication_id == publication.pk and access_request.requester_did == requester_did

    if event["type"] == DataspaceAuditEventSerializer.NEGOTIATION_REQUESTED:
        existing = _negotiation_request(connector_client_id, negotiation_id) if negotiation_id else None
        if existing is None:
            if _open_access_request(**new_request_fields, engine_outcome=DataspaceAccessRequest.EngineOutcome.PENDING):
                return None
            existing = _negotiation_request(connector_client_id, negotiation_id)
        if not same_request(existing):
            return "ignored"
        # A second REQUESTED for the same negotiation opens nothing new;
        # only the event id is added (SPEED-1291).
        _record_source_event(existing, source_event_id)
        existing.save(update_fields=["source_event_ids", "updated_at"])
        return None

    is_agreed = event["type"] == DataspaceAuditEventSerializer.NEGOTIATION_AGREED
    decided_outcome = (
        DataspaceAccessRequest.EngineOutcome.AGREED if is_agreed else DataspaceAccessRequest.EngineOutcome.DECLINED
    )
    decision_fields = {
        "engine_outcome": decided_outcome,
        "engine_decided_at": event["occurred_at"],
        "decision_record": payload.get("decision_record"),
    }
    if is_agreed:
        decision_fields["agreement_id"] = event.get("agreement_id") or ""
    else:
        decision_fields["engine_reason"] = payload.get("reason") or ""

    if negotiation_id:
        match = _negotiation_request(connector_client_id, negotiation_id)
    else:
        match = _unidentified_outcome_match(
            connector_client_id,
            publication,
            requester_did,
            is_agreed=is_agreed,
            agreement_id=(event.get("agreement_id") or "").strip(),
        )

    if match is None:
        if _open_access_request(**new_request_fields, **decision_fields):
            return None
        match = _negotiation_request(connector_client_id, negotiation_id)

    if not same_request(match) or decided_outcome not in _ENGINE_TRANSITIONS[match.engine_outcome]:
        return "ignored"

    for field, value in decision_fields.items():
        setattr(match, field, value)
    _record_source_event(match, source_event_id)
    match.save(update_fields=[*decision_fields, "source_event_ids", "updated_at"])
    return None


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


def _previous_adapter_call(
    request,
    idempotency_key,
    connector_client_id,
    window=timedelta(hours=24),
    statuses=(status.HTTP_204_NO_CONTENT,),
):
    """The connector's most recent *successful* call for this endpoint and key.

    Only a success row counts (a 204 by default; an endpoint that answers with a body
    names its own 200): a refused or failed attempt (401/403/409/500/503)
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
            metadata__status__in=list(statuses),
            metadata__idempotency_key=str(idempotency_key),
            timestamp__gte=timezone.now() - window,
        )
        .order_by("-timestamp")
        .first()
    )


class AdapterAPIView(APIView):
    """Base class for the six Adapter API views (contract §2, ADR §7).

    * only a connector's active service-account token authenticates;
    * the calling client must be on the allow-list, and not switched off by
      the platform operator (SPEED-1834);
    * every call, refused or accepted, writes exactly one
      ``DATASPACE_ADAPTER_CALL`` audit row; a call whose row cannot be written
      fails with 5xx rather than passing unrecorded;
    * authentication and permission failures answer ``application/problem+json``,
      and a 401 carries ``WWW-Authenticate: Bearer``.
    """

    authentication_classes = [ConnectorAuthentication]
    permission_classes = [ConnectorAllowListPermission, ConnectorSwitchedOnPermission]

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


def _live_since(publication):
    """When the publication went live, as served to connectors.

    ``approved_at`` is set once, when the organization approval made the
    publication live, so later edits to the data product never move the
    served dates (SPEED-1285). A row made live without the decide endpoint
    (the admin, a seed) has none and falls back to ``published_at``.
    """
    return publication.approved_at or publication.published_at


class DataspaceAssetSerializer(serializers.ModelSerializer):
    id = serializers.SerializerMethodField()
    title = serializers.SerializerMethodField()
    policy_id = serializers.SerializerMethodField()
    modified = serializers.SerializerMethodField()
    publisher_did = serializers.SerializerMethodField()
    participant_did = serializers.SerializerMethodField()
    operator_did = serializers.SerializerMethodField()

    def get_id(self, obj):
        # The stable asset URN, the same identifier the detail and policy
        # routes accept unchanged (contract §3.1, SPEED-1287).
        return f"{ASSET_URN_PREFIX}{obj.asset_id}"

    def get_title(self, obj):
        # The title the organization approved, never the product's live name
        # (SPEED-1285 review).
        return served_metadata(obj)["title"]

    def get_modified(self, obj):
        return serializers.DateTimeField().to_representation(_live_since(obj))

    def get_policy_id(self, obj):
        # The policy URN the policy endpoint serves as the document's uid
        # (contract §3.1: policy_id is required and stable per asset version).
        return publication_policy_urn(obj)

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

        # A publication withheld for its tenant (no DID, SPEED-1287, or not
        # taking part, SPEED-1581) disappears from the list without a trace
        # unless it is logged; the warning covers the calling connector's own
        # scope (SPEED-1288).
        _warn_withheld_for_tenant(request)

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
            "Only policies for approved publications of tenants that have a DID, take part in the "
            "dataspace and that the calling connector serves can be retrieved; an asset outside the connector's scope "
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
        # The path carries the id as sent: a policy URN names one revision of
        # the policy, a bare UUID or urn:uuid names the current one. A malformed
        # id answers a problem 404 that echoes it, never an HTML page
        # (SPEED-1287). An old policy URN stays resolvable after the policy
        # moves to a new revision (SPEED-1362 review).
        policy_revision = None
        parsed_policy = parse_policy_urn(asset_id)
        if parsed_policy is not None:
            parsed_asset_id, policy_revision = parsed_policy
            parsed_asset_id = uuid.UUID(parsed_asset_id)
        else:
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
                # In scope and ready, withheld only for its tenant (no DID,
                # SPEED-1287, or not taking part, SPEED-1581); an out-of-scope
                # asset is simply not found (SPEED-1288).
                _warn_withheld_for_tenant(request, asset_id=parsed_asset_id)
        if pub is None:
            return _problem_response(
                404,
                "policy-not-found",
                "Policy not found",
                f"No policy is bound to asset {asset_id}",
                req_id,
            )

        policy_doc = build_odrl_policy(pub, version=policy_revision)
        if policy_doc is None:
            return _problem_response(
                404,
                "policy-not-found",
                "Policy not found",
                f"No policy revision is bound to {asset_id}",
                req_id,
            )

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
        # Everything about the product is served as the organization approved
        # it, output ports included: a port, tag or title added to the product
        # afterwards reaches no other organization until a new publication is
        # reviewed (SPEED-1285 review).
        product = served_metadata(pub)
        # The description the tenant approved, when the drafter wrote one;
        # otherwise the product's, as approved (SPEED-1285).
        desc = pub.description.strip() or product["description"]
        live_since = _live_since(pub).isoformat()

        distributions = [
            {
                "@type": "dcat:Distribution",
                "dct:format": {"@id": _PARQUET_FORMAT_IRI},
                "dcat:accessService": {"@id": f"urn:uuid:{contract_id}"},
            }
            for contract_id in product["data_contract_ids"]
        ]

        keywords = product["keywords"]

        # The publishing organization is the tenant (ADR 2026-08-13 §4): its
        # DID and name, never the host's (SPEED-1287).
        tenant = pub.sovereign_tenant
        doc = {
            "@context": _DCAT_CONTEXT,
            "@type": "dcat:Dataset",
            "@id": f"urn:uuid:{pub.asset_id}",
            "dct:title": product["title"],
            "dct:description": desc,
            # When the approval made it live, never the product's own dates,
            # which move with every later edit (SPEED-1285).
            "dct:issued": live_since,
            "dct:modified": live_since,
            "dcat:version": product["version"],
            "dct:publisher": {
                "@type": "foaf:Agent",
                "@id": tenant.did,
                "foaf:name": tenant.org_name,
            },
            "dcat:distribution": distributions,
        }

        if keywords:
            doc["dcat:keyword"] = keywords
        if product["theme"]:
            doc["dcat:theme"] = product["theme"]
        # Every publication carries a built policy; its URN is the one the
        # policy endpoint serves (contract §3.2/§3.3, SPEED-1267 review). The
        # top-level policy_id links the self-description to that policy
        # without a second call (contract §3.2, SPEED-1287).
        doc["odrl:hasPolicy"] = {"@id": publication_policy_urn(pub)}
        doc["policy_id"] = publication_policy_urn(pub)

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
                # In scope and ready, withheld only for its tenant (no DID,
                # SPEED-1287, or not taking part, SPEED-1581); an out-of-scope
                # asset is simply not found (SPEED-1288).
                _warn_withheld_for_tenant(request, asset_id=parsed_asset_id)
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
        # publisher (SPEED-1287), or whose tenant does not take part in the
        # dataspace, such as a suspended one (SPEED-1581).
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
        if not _tenant_did(pub) or not pub.sovereign_tenant.takes_part:
            _warn_unserved(pub)
            return _problem(
                404,
                "asset-not-found",
                "Asset not found",
                f"No published asset found for asset_id '{asset_id_raw}'.",
                request,
                instance,
            )

        # Manual review (SPEED-1291): when the publication asks for it, the
        # transfer only goes ahead with an access request this connector has
        # been cleared on — for this requester and this agreement, approved by
        # a dataspace_manager, or not required when it arrived (the flag was
        # switched on later). The policy engine's current `AGREED` is part of
        # that clearance: a later `NEGOTIATION_DECLINED` rewrites
        # `engine_outcome` to `declined` while leaving `agreement_id` and a
        # prior human `approved` intact, and that reversal must not let the
        # transfer through. A reviewer's decline refuses the transfer; a
        # request still waiting, or none yet, answers "review pending". An
        # engine-declined request, with or without a reviewer hand-down,
        # answers "access request declined". Both are problem+json and name no
        # reviewer.
        #
        # A request keeps the setting it arrived under: the gate also runs
        # when the flag is off now but a matching request arrived while it
        # was on, so switching review off never releases a request a manager
        # declined or has not decided yet. That includes a request still
        # waiting for the engine: it has no agreement_id to match yet, so a
        # transfer arriving before its NEGOTIATION_AGREED is held as well.
        # Trimmed like the audit events the requests were fed from, so a
        # stray space never leaves a cleared request unmatched.
        same_requester = DataspaceAccessRequest.objects.filter(
            publication=pub,
            connector_client_id=connector_client_id,
            requester_did=str(consumer_did).strip(),
        )
        matching = same_requester.filter(agreement_id=str(agreement_id).strip())
        if (
            pub.manual_review_required
            or matching.filter(review_required=True).exists()
            or same_requester.filter(
                review_required=True, engine_outcome=DataspaceAccessRequest.EngineOutcome.PENDING
            ).exists()
        ):
            cleared = matching.filter(
                engine_outcome=DataspaceAccessRequest.EngineOutcome.AGREED,
                review_status__in=[
                    DataspaceAccessRequest.ReviewStatus.APPROVED,
                    DataspaceAccessRequest.ReviewStatus.NOT_REQUIRED,
                ],
            ).exists()
            if not cleared:
                if (
                    matching.filter(engine_outcome=DataspaceAccessRequest.EngineOutcome.DECLINED).exists()
                    or matching.filter(review_status=DataspaceAccessRequest.ReviewStatus.DECLINED).exists()
                ):
                    return _problem(
                        409,
                        "access-request-declined",
                        "Access request declined",
                        "The access request for this agreement was declined.",
                        request,
                        instance,
                    )
                return _problem(
                    409,
                    "access-review-pending",
                    "Access review pending",
                    "The access request for this agreement is still awaiting manual review.",
                    request,
                    instance,
                )

        pseudonymize_fields = options.get("pseudonymize_fields") or []
        applied_rules = {
            "policy": publication_policy_urn(pub),
            # The output ports the organization approved, never the product's
            # live ones: a port added after approval is not transferable until
            # a new publication is reviewed (SPEED-1285 review).
            "data_contract_ids": served_metadata(pub)["data_contract_ids"],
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

        connector_client_id = getattr(request, "connector_client_id", "") or ""
        with transaction.atomic():
            for event in events:
                if event["id"] in existing_event_ids:
                    continue
                try:
                    # One savepoint per event: when a concurrent batch records
                    # the same event first, this one is skipped as the
                    # duplicate it is and the rest of the batch still lands.
                    with transaction.atomic():
                        self._record_event(event, request, connector_client_id)
                except IntegrityError:
                    if not AuditLog.objects.filter(source_event_id=event["id"]).exists():
                        raise

        return Response(status=status.HTTP_204_NO_CONTENT)

    @staticmethod
    def _record_event(event, request, connector_client_id):
        metadata = _dataspace_audit_metadata(event, request)
        if event["type"] in DataspaceAuditEventSerializer.NEGOTIATION_TYPES:
            publication = _queue_publication(event, connector_client_id)
            if publication is None:
                # Out of the queue's scope: recorded in the audit log, marked
                # `ignored`, and no request is opened. The 204 is the same as a
                # queued event's, so the connector cannot tell out of scope
                # from unknown (SPEED-1291). An event that changed no request
                # (another asset or requester, or a final outcome) is marked
                # the same way.
                metadata["queue"] = "ignored"
            elif _ingest_negotiation_event(event, publication, connector_client_id) == "ignored":
                metadata["queue"] = "ignored"
        AuditLog.objects.create(
            event_type=event["type"],
            user_id=_dataspace_actor_uuid(event, request),
            timestamp=event["occurred_at"],
            resource_type="dataspace",
            resource_id=_dataspace_resource_uuid(event),
            metadata=metadata,
            source_event_id=event["id"],
        )

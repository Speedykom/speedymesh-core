"""The tenant connector's side of the requests a tenant sends (SPEED-1712).

A dataspace user drafts a request, a dataspace manager sends it, accepts or refuses the agreement that
comes back (SPEED-1294). What this module adds is what the tenant's connector does in between: it lists
the sent requests waiting for it, claims one, and reports each step until the data has arrived or the
request has failed.

The same rules as the other Adapter API endpoints apply: the connector signs in with its client
credentials, sees only the tenants it serves (a request of another tenant answers 404), every call writes
one ``DATASPACE_ADAPTER_CALL`` audit row, and every ``POST`` needs an ``Idempotency-Key``. On top of that,
every step a report *changes* writes its own audit row in the same transaction as the change, the way the
steps people take do, so no step is recorded without its change and no change without its record.

Each report moves the request only along the steps ``DataspaceOutgoingRequest.ALLOWED_MOVES`` allows, as a
single conditional UPDATE, so of two callers racing for one request exactly one wins and a wrong step
changes nothing. A report that leaves the request in the same status (a long negotiation or transfer that
keeps reporting) only restarts the silence clock the expiry uses, so such a request is not failed.
"""

import json
import logging
import re
import uuid
from datetime import timezone as dt_timezone
from urllib.parse import parse_qs, urlparse

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework import status
from rest_framework.pagination import CursorPagination
from rest_framework.response import Response

from audit_log.models import AuditLog

from .models import DataspaceOutgoingRequest
from .views import (
    _TENANT_NOT_SERVED,
    AdapterAPIView,
    _adapter_body_hash,
    _normalized_idempotency_key,
    _previous_adapter_call,
    _problem,
    _stable_dataspace_uuid,
)

logger = logging.getLogger(__name__)

Status = DataspaceOutgoingRequest.Status

# The contract names things with URNs, never a database key, so a request is
# `urn:uuid:<uuid>`; the bare UUID is accepted in a path too, as for assets.
REQUEST_URN_PREFIX = "urn:uuid:"

# What a step may carry, so a connector cannot fill a row with an unbounded document.
MAX_DOCUMENT_BYTES = 64 * 1024
MAX_REASON_CHARS = 1000

_ERROR_CODE = re.compile(r"^[A-Z][A-Z0-9_]{1,99}$")
_SHA256 = re.compile(r"^[0-9a-f]{64}$")
DECLINED_CODE = "DECLINED_BY_OUTSIDE_ENGINE"

# The audit event of each step that changes a request. A report that only restarts the silence clock is
# recorded by the per-call row alone.
AUDIT_EVENT_CLAIMED = "DATASPACE_OUTGOING_REQUEST_CLAIMED"
STEP_AUDIT_EVENT = {
    "negotiating": "DATASPACE_OUTGOING_REQUEST_NEGOTIATING",
    "agreement": "DATASPACE_OUTGOING_REQUEST_AGREEMENT_RECEIVED",
    "declined": "DATASPACE_OUTGOING_REQUEST_DECLINED",
    "transferring": "DATASPACE_OUTGOING_REQUEST_TRANSFERRING",
    "received": "DATASPACE_OUTGOING_REQUEST_RECEIVED",
    "failed": "DATASPACE_OUTGOING_REQUEST_FAILED",
}

# step -> (statuses it moves a request from, the status it moves it to, statuses where repeating it is only a
# sign of life). Everything else is a wrong step.
_STEPS = {
    "negotiating": ((Status.CLAIMED,), Status.NEGOTIATING, (Status.NEGOTIATING,)),
    "agreement": ((Status.NEGOTIATING,), Status.AGREEMENT_PENDING, (Status.AGREEMENT_PENDING,)),
    "declined": ((Status.NEGOTIATING,), Status.DECLINED, ()),
    # Only an accepted request starts a transfer: the manager decides, the connector waits.
    "transferring": ((Status.ACCEPTED,), Status.TRANSFERRING, (Status.TRANSFERRING,)),
    "received": ((Status.TRANSFERRING,), Status.RECEIVED, ()),
    "failed": (
        (Status.CLAIMED, Status.NEGOTIATING, Status.AGREEMENT_PENDING, Status.ACCEPTED, Status.TRANSFERRING),
        Status.FAILED,
        (),
    ),
}


def _iso(moment):
    if moment is None:
        return None
    return moment.astimezone(dt_timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _body(outgoing):
    """What the connector sees of a request. Never who drafted, sent or accepted it, nor the note: the note is
    written for the manager who sends the request, so it stays inside Core and never reaches the publisher."""
    return {
        "id": f"{REQUEST_URN_PREFIX}{outgoing.id}",
        "status": outgoing.status,
        "consumer_did": outgoing.sovereign_tenant.did,
        "publisher_did": outgoing.publisher_did,
        "asset_id": outgoing.asset_id,
        "purpose": outgoing.purpose,
        "sent_at": _iso(outgoing.sent_at),
        "negotiation_id": outgoing.negotiation_id or None,
        "agreement_id": outgoing.agreement_id or None,
        "transfer_id": outgoing.transfer_id or None,
        "accepted_at": _iso(outgoing.accepted_at),
        "updated_at": _iso(outgoing.updated_at),
    }


def _client_id(request):
    return getattr(request, "connector_client_id", "") or ""


def _served(request):
    """The requests of the tenants the calling connector serves and that take part in the dataspace."""
    return (
        DataspaceOutgoingRequest.objects.select_related("sovereign_tenant")
        .filter(sovereign_tenant__dataspace_connectors__client_id=_client_id(request))
        .exclude(_TENANT_NOT_SERVED)
    )


def _parse_id(value):
    """A request id as the contract URN or a bare UUID; a UUID, or None when it is neither."""
    try:
        return uuid.UUID(str(value).removeprefix(REQUEST_URN_PREFIX))
    except ValueError:
        return None


def _not_found(request):
    return _problem(
        404,
        "outgoing-request-not-found",
        "Request not found",
        "No such request is waiting for, or claimed by, this connector.",
        request,
    )


def _conflict(request, slug, title, detail):
    return _problem(409, slug, title, detail, request)


def _invalid(request, detail):
    return _problem(422, "invalid-report", "Invalid report", detail, request)


class OutgoingRequestCursorPagination(CursorPagination):
    page_size = 50
    ordering = ("sent_at", "id")
    page_size_query_param = "limit"
    max_page_size = 200

    def get_paginated_response(self, data):
        next_link = self.get_next_link()
        next_cursor = None
        if next_link:
            next_cursor = parse_qs(urlparse(next_link).query).get(self.cursor_query_param, [None])[0]
        return Response({"items": data, "next_cursor": next_cursor})


class ConnectorOutgoingRequestsView(AdapterAPIView):
    @swagger_auto_schema(
        operation_summary="List the sent requests waiting for the connector",
        tags=["Dataspace"],
        operation_description=(
            "The requests of the tenants the calling connector serves that a dataspace manager has sent and "
            "no connector has claimed yet, oldest first. A request of a tenant this connector does not "
            "serve never appears. Paginate with cursors."
        ),
        responses={200: openapi.Response("Paginated list of sent requests")},
    )
    def get(self, request):
        waiting = _served(request).filter(status=Status.SENT).order_by("sent_at", "id")
        paginator = OutgoingRequestCursorPagination()
        page = paginator.paginate_queryset(waiting, request)
        return paginator.get_paginated_response([_body(outgoing) for outgoing in page])


class _OutgoingRequestStepView(AdapterAPIView):
    """What claim and report share: the idempotency key, finding the request, and replays."""

    def _idempotency_key(self, request):
        raw = request.headers.get("Idempotency-Key")
        if not raw:
            return None, _problem(
                400,
                "missing-idempotency-key",
                "Missing Idempotency-Key",
                "This request requires an Idempotency-Key header (UUID).",
                request,
            )
        key = _normalized_idempotency_key(request)
        if key is None:
            return None, _problem(
                400, "invalid-idempotency-key", "Invalid Idempotency-Key", "Idempotency-Key must be a UUID.", request
            )
        return key, None

    def _replay(self, request, key, outgoing):
        """The answer to a repeat of a call that already succeeded, or None when this is a new call.

        The step is not done twice. A key reused with a different body is not a repeat, so it is refused
        (it would otherwise hide a different report behind the first one).
        """
        previous = _previous_adapter_call(request, key, _client_id(request), statuses=(status.HTTP_200_OK,))
        if previous is None:
            return None
        if previous.metadata.get("body_sha256") != _adapter_body_hash(request):
            return _conflict(
                request,
                "idempotency-conflict",
                "Idempotency conflict",
                "Idempotency-Key already used with a different report.",
            )
        outgoing.refresh_from_db()
        return Response(_body(outgoing))

    def _record(self, request, event_type, outgoing, **extra):
        """The audit row of a change being made, in the same transaction: if it cannot be written, the change is
        not made and the call fails, so no step is ever taken without its trail."""
        AuditLog.objects.create(
            event_type=event_type,
            user_id=_stable_dataspace_uuid(f"adapter-connector:{_client_id(request) or 'anonymous'}"),
            resource_type="dataspace_outgoing_request",
            resource_id=outgoing.id,
            metadata={
                "sovereign_tenant": outgoing.sovereign_tenant.org_name,
                "team_id": outgoing.team_id,
                "publisher_did": outgoing.publisher_did,
                "asset_id": outgoing.asset_id,
                "status": outgoing.status,
                "connector": _client_id(request),
                "source": "adapter_api",
                **extra,
            },
        )

    def _refused(self, request, request_id):
        """Why a step was not taken: the request ended, or it is not in a status that allows it."""
        current = DataspaceOutgoingRequest.objects.filter(pk=request_id).values_list("status", flat=True).first()
        if current in DataspaceOutgoingRequest.END_STATES:
            return _conflict(
                request,
                "outgoing-request-ended",
                "Request ended",
                f"The request is {current} and can no longer be changed.",
            )
        return None


class ConnectorOutgoingRequestDetailView(AdapterAPIView):
    @swagger_auto_schema(
        operation_summary="Read a request the connector may work on",
        tags=["Dataspace"],
        operation_description=(
            "A sent request waiting for a connector, or a request this connector has claimed. The connector "
            "reads it to learn whether the manager accepted or refused the agreement, or cancelled the "
            "request, before it starts or stops a transfer."
        ),
        responses={200: openapi.Response("The request"), 404: "Not found, or not this connector's"},
    )
    def get(self, request, request_id):
        pk = _parse_id(request_id)
        visible = Q(status=Status.SENT) | Q(connector_client_id=_client_id(request))
        outgoing = _served(request).filter(visible).filter(pk=pk).first() if pk else None
        if outgoing is None:
            return _not_found(request)
        return Response(_body(outgoing))


class ConnectorOutgoingRequestClaimView(_OutgoingRequestStepView):
    @swagger_auto_schema(
        operation_summary="Claim a sent request",
        tags=["Dataspace"],
        operation_description=(
            "Takes a sent request for the calling connector. A request can be claimed once: a second claim, or "
            "two at the same moment, answers 409 and the first stays. Requires an `Idempotency-Key`; a repeat "
            "with the same key and body answers the same, without claiming twice."
        ),
        responses={200: openapi.Response("The claimed request"), 404: "Not found", 409: "Already claimed or ended"},
    )
    def post(self, request, request_id):
        key, problem = self._idempotency_key(request)
        if problem is not None:
            return problem
        pk = _parse_id(request_id)
        # A request of a served tenant that another connector already holds is a second claim (409), not a
        # request that does not exist for this connector (404).
        outgoing = _served(request).filter(pk=pk).first() if pk else None
        if outgoing is None:
            return _not_found(request)
        replay = self._replay(request, key, outgoing)
        if replay is not None:
            return replay

        with transaction.atomic():
            moved = DataspaceOutgoingRequest.move(
                outgoing.pk, (Status.SENT,), Status.CLAIMED, connector_client_id=_client_id(request)
            )
            if moved:
                outgoing.refresh_from_db()
                self._record(request, AUDIT_EVENT_CLAIMED, outgoing)
        if not moved:
            ended = self._refused(request, outgoing.pk)
            return ended or _conflict(
                request,
                "outgoing-request-already-claimed",
                "Request already claimed",
                "The request has already been claimed by a connector.",
            )
        return Response(_body(outgoing))


def _document(data, name, request):
    """An optional JSON object, bounded in size. Returns (value, problem)."""
    value = data.get(name)
    if value is None:
        return None, None
    if not isinstance(value, dict):
        return None, _invalid(request, f"{name} must be an object.")
    if len(json.dumps(value, separators=(",", ":"), default=str)) > MAX_DOCUMENT_BYTES:
        return None, _invalid(request, f"{name} is larger than {MAX_DOCUMENT_BYTES // 1024} KB.")
    return value, None


def _text(data, name, request, *, maximum=255, required=True):
    value = data.get(name)
    if value is None or value == "":
        return ("", None) if not required else (None, _invalid(request, f"{name} is required."))
    if not isinstance(value, str):
        return None, _invalid(request, f"{name} must be a string.")
    if len(value) > maximum:
        return None, _invalid(request, f"{name} must be at most {maximum} characters.")
    return value, None


def _reference(data, name, request):
    """An opaque reference: never a URL that carries credentials or a signed query (ADR §8)."""
    value, problem = _text(data, name, request, maximum=255)
    if problem is not None:
        return None, problem
    if re.search(r"[@?#\s]", value):
        return None, _invalid(request, f"{name} must be an opaque reference, not a URL with credentials.")
    return value, None


def _parse_report(data, request):
    """The step and the fields it sets on the request. Returns (step, fields, problem)."""
    if not isinstance(data, dict):
        return None, None, _invalid(request, "The report must be a JSON object.")
    step = data.get("step")
    if step not in _STEPS:
        return None, None, _invalid(request, f"step must be one of: {', '.join(sorted(_STEPS))}.")

    fields = {}
    if step == "negotiating":
        value, problem = _reference(data, "negotiation_id", request)
        if problem is None:
            fields["negotiation_id"] = value
    elif step == "agreement":
        value, problem = _reference(data, "agreement_id", request)
        if problem is None:
            fields["agreement_id"] = value
            for name in ("decision_record", "policy_snapshot"):
                document, problem = _document(data, name, request)
                if problem is not None:
                    break
                fields[name] = document
    elif step == "declined":
        reason, problem = _text(data, "reason", request, maximum=MAX_REASON_CHARS)
        if problem is None:
            code = data.get("error_code") or DECLINED_CODE
            if not isinstance(code, str) or not _ERROR_CODE.match(code):
                problem = _invalid(request, "error_code must be capital letters, digits and underscores.")
            else:
                document, problem = _document(data, "decision_record", request)
                fields.update(error_code=code, error_reason=reason, decision_record=document)
    elif step == "transferring":
        value, problem = _reference(data, "transfer_id", request)
        if problem is None:
            fields["transfer_id"] = value
    elif step == "received":
        problem = None
        receipt = data.get("receipt")
        if not isinstance(receipt, dict):
            problem = _invalid(request, "receipt is required and must be an object.")
        else:
            digest = receipt.get("sha256")
            size = receipt.get("bytes")
            if not isinstance(digest, str) or not _SHA256.match(digest):
                problem = _invalid(request, "receipt.sha256 must be 64 lowercase hexadecimal characters.")
            elif isinstance(size, bool) or not isinstance(size, int) or size < 0:
                problem = _invalid(request, "receipt.bytes must be a whole number of bytes, zero or more.")
            else:
                media, problem = _text(receipt, "format", request, maximum=100)
                if problem is None:
                    reference, problem = _reference(receipt, "sink_ref", request)
                if problem is None:
                    fields.update(sha256=digest, bytes=size, format=media, sink_ref=reference)
    else:  # failed
        code = data.get("error_code")
        if not isinstance(code, str) or not _ERROR_CODE.match(code):
            problem = _invalid(request, "error_code is required: capital letters, digits and underscores.")
        else:
            reason, problem = _text(data, "reason", request, maximum=MAX_REASON_CHARS)
            if problem is None:
                fields.update(error_code=code, error_reason=reason)
    if problem is not None:
        return None, None, problem
    return step, fields, None


class ConnectorOutgoingRequestReportView(_OutgoingRequestStepView):
    @swagger_auto_schema(
        operation_summary="Report a step of a claimed request",
        tags=["Dataspace"],
        operation_description=(
            "One of `negotiating`, `agreement`, `declined`, `transferring`, `received` or `failed`. Each moves "
            "the request only along the steps the platform allows; a wrong step answers 409 and changes "
            "nothing. Repeating `negotiating`, `agreement` or `transferring` while the request is in that "
            "status is a sign of life and restarts the silence clock. A transfer is reported only after the "
            "manager accepted the agreement. Requires an `Idempotency-Key`."
        ),
        responses={
            200: openapi.Response("The request after the report"),
            404: "Not found, or not claimed by this connector",
            409: "Wrong step, or the request ended",
            422: "Invalid report",
        },
    )
    def post(self, request, request_id):
        key, problem = self._idempotency_key(request)
        if problem is not None:
            return problem
        pk = _parse_id(request_id)
        # Only the connector that claimed a request reports on it.
        outgoing = _served(request).filter(pk=pk, connector_client_id=_client_id(request)).first() if pk else None
        if outgoing is None:
            return _not_found(request)
        replay = self._replay(request, key, outgoing)
        if replay is not None:
            return replay

        step, fields, problem = _parse_report(request.data, request)
        if problem is not None:
            return problem
        moves_from, to_status, alive_in = _STEPS[step]

        current = outgoing.status
        if current in DataspaceOutgoingRequest.END_STATES:
            return self._refused(request, outgoing.pk)

        if current in moves_from:
            with transaction.atomic():
                moved = DataspaceOutgoingRequest.move(outgoing.pk, moves_from, to_status, **self._set(step, fields))
                if moved:
                    outgoing.refresh_from_db()
                    self._record(request, STEP_AUDIT_EVENT[step], outgoing, **self._audit_extra(step, outgoing))
            done = moved
        elif current in alive_in and self._same_reference(step, fields, outgoing):
            extra = {"agreement_reported_at": timezone.now()} if step == "agreement" else {}
            done = DataspaceOutgoingRequest.touch(outgoing.pk, alive_in, **extra)
            outgoing.refresh_from_db()
        else:
            done = False

        if not done:
            # A report that lost a race to a cancel, a refusal or an expiry is told so, not "wrong step".
            return self._refused(request, outgoing.pk) or _conflict(
                request,
                "invalid-step",
                "Wrong step for this request",
                f"A {step} report is not allowed while the request is {DataspaceOutgoingRequest.objects.get(pk=outgoing.pk).status}.",
            )
        return Response(_body(outgoing))

    @staticmethod
    def _set(step, fields):
        values = dict(fields)
        now = timezone.now()
        if step == "agreement":
            values["agreement_reported_at"] = now
        elif step == "received":
            values["received_at"] = now
        return values

    @staticmethod
    def _same_reference(step, fields, outgoing):
        """A repeat must be about the same negotiation, agreement or transfer, never a different one."""
        if step == "negotiating":
            return fields["negotiation_id"] == outgoing.negotiation_id
        if step == "agreement":
            return fields["agreement_id"] == outgoing.agreement_id
        return fields["transfer_id"] == outgoing.transfer_id

    @staticmethod
    def _audit_extra(step, outgoing):
        extra = {"step": step}
        if outgoing.negotiation_id:
            extra["negotiation_id"] = outgoing.negotiation_id
        if outgoing.agreement_id:
            extra["agreement_id"] = outgoing.agreement_id
        if outgoing.transfer_id:
            extra["transfer_id"] = outgoing.transfer_id
        if step == "failed" or step == "declined":
            extra["error_code"] = outgoing.error_code
        if step == "received":
            extra.update(sha256=outgoing.sha256, bytes=outgoing.bytes, format=outgoing.format)
        return extra

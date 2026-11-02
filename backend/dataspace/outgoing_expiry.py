"""Requests a tenant sent that nobody answered in time (SPEED-1294).

Two things can leave a request waiting for good: a manager who never accepts or refuses the agreement, and a
connector that claimed the request and then went silent. One pass of `expire_overdue_requests` ends both.
"""

import logging
import uuid
from datetime import timedelta

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.db.models import Q
from django.utils import timezone

from audit_log.models import AuditLog

from .connector_management import get_connector_management
from .models import DataspaceOutgoingRequest
from .views import DATASPACE_AUDIT_NAMESPACE

logger = logging.getLogger(__name__)

Status = DataspaceOutgoingRequest.Status

# The person behind these audit rows is the expiry pass, not a user.
EXPIRY_ACTOR_ID = uuid.uuid5(DATASPACE_AUDIT_NAMESPACE, "actor:outgoing-request-expiry")

AGREEMENT_EXPIRED = "AGREEMENT_EXPIRED"
CONNECTOR_TIMEOUT = "CONNECTOR_TIMEOUT"
CONNECTOR_TIMEOUT_REASON = "The connector did not report on this request in time."

# A connector that claimed a request owes a report in these statuses. An accepted request is waiting for the
# connector to start the transfer, and a transferring one for it to say the data arrived; a connector that goes
# silent there would otherwise leave the request stuck for good.
CONNECTOR_OWES_REPORT = (Status.CLAIMED, Status.NEGOTIATING, Status.ACCEPTED, Status.TRANSFERRING)


def check_settings():
    """Refuse settings that would end requests that should not end, or loop on the database.

    A negative number of hours puts the cutoff in the future, so one pass would end every waiting request of
    every tenant, and that cannot be undone. A poll interval under one second turns `--loop` into a busy loop.
    Zero hours stays allowed: it means "end at once". Raised before any query, so nothing is read or moved.
    """
    problems = []
    if settings.DATASPACE_AGREEMENT_ACCEPT_HOURS < 0:
        problems.append("DATASPACE_AGREEMENT_ACCEPT_HOURS must not be negative")
    if settings.DATASPACE_CONNECTOR_SILENCE_HOURS < 0:
        problems.append("DATASPACE_CONNECTOR_SILENCE_HOURS must not be negative")
    if settings.DATASPACE_EXPIRY_POLL_SECONDS < 1:
        problems.append("DATASPACE_EXPIRY_POLL_SECONDS must be at least 1")
    if problems:
        raise ImproperlyConfigured("; ".join(problems) + ".")


def expire_overdue_requests(now=None):
    """One pass. Returns how many requests expired and how many failed."""
    check_settings()
    now = now or timezone.now()
    accept_cutoff = now - timedelta(hours=settings.DATASPACE_AGREEMENT_ACCEPT_HOURS)
    silence_cutoff = now - timedelta(hours=settings.DATASPACE_CONNECTOR_SILENCE_HOURS)
    return {
        "expired": _expire_unanswered_agreements(accept_cutoff, now),
        "failed": _fail_silent_connectors(silence_cutoff, now),
    }


def _expire_unanswered_agreements(cutoff, now):
    waiting = Q(agreement_reported_at__lte=cutoff) | Q(agreement_reported_at__isnull=True, updated_at__lte=cutoff)
    pending = DataspaceOutgoingRequest.objects.filter(waiting, status=Status.AGREEMENT_PENDING)
    count = 0
    for pk in list(pending.values_list("pk", flat=True)):
        # `waiting` is asked again by the UPDATE itself: an agreement the connector reported again since the id
        # was read is not overdue any more.
        if _move(pk, (Status.AGREEMENT_PENDING,), now, Status.EXPIRED, error_code=AGREEMENT_EXPIRED, only_if=waiting):
            count += 1
    return count


def _fail_silent_connectors(cutoff, now):
    still_silent = Q(updated_at__lte=cutoff)
    silent = DataspaceOutgoingRequest.objects.filter(still_silent, status__in=CONNECTOR_OWES_REPORT)
    count = 0
    for pk in list(silent.values_list("pk", flat=True)):
        # The UPDATE asks "still silent?" again, so a report that arrived since the id was read, even one that
        # keeps the request in one of these statuses (claimed to negotiating, accepted to transferring), is
        # never overwritten.
        moved = _move(
            pk,
            CONNECTOR_OWES_REPORT,
            now,
            Status.FAILED,
            error_code=CONNECTOR_TIMEOUT,
            error_reason=CONNECTOR_TIMEOUT_REASON,
            only_if=still_silent,
        )
        if moved:
            count += 1
    return count


def _move(pk, from_statuses, now, to_status, *, error_code, error_reason="", only_if=None):
    """Move one request, only if it is still in one of `from_statuses`. True when this call moved it.

    The status check and the change are one query (`DataspaceOutgoingRequest.move`, which also checks the move
    against the state machine), so a request that was accepted, cancelled or reported on since it was looked up
    is left alone, and two passes can never both move the same request. `only_if` makes the same UPDATE
    re-check that the request is still overdue, which covers a report that leaves the status unchanged.
    """
    moved = DataspaceOutgoingRequest.move(
        pk,
        from_statuses,
        to_status,
        only_if=only_if,
        error_code=error_code if to_status == Status.FAILED else "",
        error_reason=error_reason,
    )
    if not moved:
        return False
    outgoing = DataspaceOutgoingRequest.objects.select_related("sovereign_tenant").get(pk=pk)
    _audit(outgoing, error_code, to_status)
    _tell_the_connector(outgoing, to_status)
    return True


def _tell_the_connector(outgoing, to_status):
    """Tell the connector management the request ended, as it is told about a refusal or a cancellation.

    A failure here is logged and never undoes the change: the request has already ended.
    """
    try:
        management = get_connector_management()
        if to_status == Status.EXPIRED:
            management.on_expired(outgoing)
        else:
            management.on_failed(outgoing)
    except Exception as exc:
        logger.error("outgoing request expiry connector notice failed exception_type=%s", exc.__class__.__name__)


# An agreement nobody answered is not a failure, so it has its own event: anyone filtering the audit log on
# failures does not count it.
AUDIT_EVENT_FOR_STATUS = {
    Status.EXPIRED: "DATASPACE_OUTGOING_REQUEST_EXPIRED",
    Status.FAILED: "DATASPACE_OUTGOING_REQUEST_FAILED",
}


def _audit(outgoing, error_code, to_status):
    """One audit row per transition. A failure to write it is logged and never undoes the change."""
    try:
        AuditLog.objects.create(
            event_type=AUDIT_EVENT_FOR_STATUS[to_status],
            user_id=EXPIRY_ACTOR_ID,
            resource_type="dataspace_outgoing_request",
            resource_id=outgoing.id,
            metadata={
                "sovereign_tenant": outgoing.sovereign_tenant.org_name,
                "team_id": outgoing.team_id,
                "publisher_did": outgoing.publisher_did,
                "asset_id": outgoing.asset_id,
                "status": outgoing.status,
                "error_code": error_code,
                "source": "outgoing_request_expiry",
            },
        )
    except Exception as exc:
        logger.error("outgoing request expiry audit write failed exception_type=%s", exc.__class__.__name__)

"""Deliver accepted HTTP-PUSH transfers to the endpoint the consumer's connector named.

`POST /transfers` only accepts a transfer (state REQUESTED). This worker moves each one on to COMPLETED,
FAILED or TERMINATED without anyone touching it:

    REQUESTED -> PROVISIONING -> STARTED -> COMPLETED | FAILED | TERMINATED

One transfer is handled at a time per worker process. Several workers running concurrently during an upgrade
can poll the same table: a transfer is claimed with a conditional update, so only one wins.
A transfer that was interrupted is never sent again, so it is never re-sent after an interruption. A send that was cut
short after the data left may still have arrived: delivery is at-least-once only in that sense.

Nothing secret leaves this module: the bearer token is resolved right before each attempt and used only for
the request header, and the remote answer is never read, so neither can end up in the database, the logs or
the audit metadata.
"""

import base64
import hashlib
import logging
import time
import uuid
from datetime import timedelta
from urllib.parse import urlsplit

from django.conf import settings
from django.utils import timezone

from audit_log.models import AuditLog
from data_product import exports

from . import transfer_sender
from .models import DataspaceConnector, DataspacePublication, DataspaceTransfer
from .transfer_credentials import get_credential_resolver
from .transfer_options import DEFAULT_FORMAT, FORMATS, HANDLED_DATA_PLANES
from .transfer_target_guard import TargetNotAllowed, resolve_checked_target
from .views import (
    ASSET_URN_PREFIX,
    DATASPACE_AUDIT_NAMESPACE,
    TRANSFER_URN_PREFIX,
    _connector_serves_publication,
    _tenant_did,
)

logger = logging.getLogger(__name__)

ErrorCode = DataspaceTransfer.ErrorCode

# Waits between attempts: three attempts in total.
RETRY_WAITS_SECONDS = (5, 30)

# The audit log needs an acting user: transfers are moved by the worker, not by a person.
WORKER_ACTOR_ID = uuid.uuid5(DATASPACE_AUDIT_NAMESPACE, "actor:transfer-worker")

AUDIT_EVENT_FOR_STATE = {
    DataspaceTransfer.State.STARTED: "DATASPACE_TRANSFER_STARTED",
    DataspaceTransfer.State.COMPLETED: "DATASPACE_TRANSFER_COMPLETED",
    DataspaceTransfer.State.FAILED: "DATASPACE_TRANSFER_FAILED",
    DataspaceTransfer.State.TERMINATED: "DATASPACE_TRANSFER_TERMINATED",
}


class TransferFailed(Exception):
    """The transfer cannot be delivered. `code` and `reason` end up on GET /transfers/{id}."""

    def __init__(self, code, reason, attempts=0):
        super().__init__(code)
        self.code = code
        self.reason = reason
        self.attempts = attempts


class TransferTerminated(TransferFailed):
    """The transfer was stopped before any byte left (its publication is no longer live)."""


def _transfer_urn(transfer):
    return f"{TRANSFER_URN_PREFIX}{transfer.provider_pid}"


def _asset_urn(transfer):
    return f"{ASSET_URN_PREFIX}{transfer.publication.asset_id}"


# ── Audit ────────────────────────────────────────────────────────────────────


def _audit(transfer, state, **extra):
    """One audit row per transition. A failure to write it is logged and never undoes the transfer."""
    publication = transfer.publication
    metadata = {
        "category": "dataspace_transfer",
        "source": "transfer_worker",
        "transfer_id": _transfer_urn(transfer),
        "asset_id": _asset_urn(transfer) if publication else None,
        "publication_id": publication.pk if publication else None,
        "agreement_id": transfer.agreement_id,
        "consumer_did": transfer.consumer_did,
        "connector_client_id": transfer.connector_client_id or None,
        "data_plane": transfer.data_plane,
        "target_host": _target_host(transfer),
        **extra,
    }
    try:
        AuditLog.objects.create(
            event_type=AUDIT_EVENT_FOR_STATE[state],
            user_id=WORKER_ACTOR_ID,
            resource_type="dataspace",
            resource_id=transfer.provider_pid,
            metadata=metadata,
        )
    except Exception as exc:
        logger.error("transfer audit write failed state=%s exception_type=%s", state, exc.__class__.__name__)


def _target_host(transfer):
    """The host the data goes to. Never the full URL: it may carry a path or query worth keeping private."""
    try:
        return urlsplit((transfer.target or {}).get("endpoint") or "").hostname
    except ValueError:
        return None


# ── Claiming and recovery ────────────────────────────────────────────────────


def claim_next():
    """Claim the oldest REQUESTED transfer and return it in PROVISIONING, or None when there is nothing to do."""
    candidates = DataspaceTransfer.objects.filter(
        state=DataspaceTransfer.State.REQUESTED, data_plane__in=HANDLED_DATA_PLANES
    ).order_by("created_at", "provider_pid")
    for candidate in candidates[:5]:
        if DataspaceTransfer.claim_requested(candidate.pk):
            return DataspaceTransfer.objects.select_related("publication__data_product").get(pk=candidate.pk)
    return None


def recover_interrupted(now=None):
    """Fail transfers a worker started but never finished. They are not sent again."""
    now = now or timezone.now()
    cutoff = now - timedelta(seconds=settings.DATASPACE_TRANSFER_LEASE_SECONDS)
    stale = DataspaceTransfer.objects.select_related("publication").filter(
        state__in=(DataspaceTransfer.State.PROVISIONING, DataspaceTransfer.State.STARTED),
        updated_at__lt=cutoff,
    )
    recovered = 0
    for transfer in stale:
        transfer.refresh_from_db()
        if transfer.state not in (DataspaceTransfer.State.PROVISIONING, DataspaceTransfer.State.STARTED):
            continue
        if transfer.updated_at >= cutoff:
            continue
        transfer.mark_failed(
            ErrorCode.WORKER_INTERRUPTED,
            "The transfer was interrupted before it finished. Request a new transfer.",
            now,
        )
        _audit(transfer, DataspaceTransfer.State.FAILED, error_code=ErrorCode.WORKER_INTERRUPTED, attempts=0)
        recovered += 1
    return recovered


# ── One transfer ─────────────────────────────────────────────────────────────


def _check_publication(transfer):
    """The publication must still be served on the Adapter API, else nothing is sent.

    Served means approved, listed, attributed to a tenant with a DID (SPEED-1287), and that tenant still mapped to the
    connector that asked for the transfer (SPEED-1288), as in `views`. A tenant whose DID was cleared, or that was
    unmapped from the connector, after the transfer was accepted gets the same answer as an unlisted publication.
    A connector the platform operator switched off (SPEED-1834) gets its own code, so the tenant reads why.
    """
    if DataspaceConnector.objects.filter(client_id=transfer.connector_client_id, enabled=False).exists():
        raise TransferTerminated(
            ErrorCode.CONNECTOR_SWITCHED_OFF,
            "The platform operator switched the connector off before the data was sent.",
        )
    publication = (
        DataspacePublication.objects.select_related("sovereign_tenant").filter(pk=transfer.publication_id).first()
    )
    if (
        publication is not None
        and publication.status == DataspacePublication.Status.APPROVED
        and publication.visibility == DataspacePublication.Visibility.LISTED
        and _tenant_did(publication)
        and _connector_serves_publication(publication, transfer.connector_client_id)
    ):
        return
    if publication is not None and publication.status == DataspacePublication.Status.REVOKED:
        raise TransferTerminated(ErrorCode.ASSET_REVOKED, "The publication was revoked before the data was sent.")
    raise TransferTerminated(ErrorCode.ASSET_NOT_PUBLISHED, "The publication is no longer published.")


def _check_pseudonymization(transfer):
    """Fields named for pseudonymization are never sent raw by accident.

    The worker cannot pseudonymize. A transfer that names fields is therefore sent only when the request recorded,
    explicitly, that pseudonymization is not applied (`applied_rules.pseudonymization_applied` is `False`, which is
    what `record_only` stores). A row without that record, such as one accepted before the request-time check
    existed, and a row that claims it was applied, both fail here, before any data is read.
    """
    applied_rules = transfer.applied_rules or {}
    fields = applied_rules.get("pseudonymize_fields") or (transfer.options or {}).get("pseudonymize_fields")
    if not fields:
        return
    if applied_rules.get("pseudonymization_applied") is False:
        return
    raise TransferFailed(
        ErrorCode.PSEUDONYMIZATION_UNSUPPORTED,
        "The transfer asks for pseudonymization, which this adapter does not apply. Nothing was sent.",
    )


def _prepare(transfer):
    """Read the product's Parquet file and convert it. Returns (body, content_type)."""
    product = transfer.publication.data_product
    try:
        files = exports.list_parquet_files(product.owner_id, product.name)
    except Exception:
        raise TransferFailed(ErrorCode.DATA_NOT_FOUND, "The data could not be read.") from None
    if not files:
        raise TransferFailed(ErrorCode.DATA_NOT_FOUND, "The published data product has no data file.")
    if len(files) > 1:
        raise TransferFailed(
            ErrorCode.MULTIPLE_DATA_FILES, "The data product has more than one data file. Part of it is never sent."
        )

    max_bytes = settings.DATASPACE_TRANSFER_MAX_BYTES
    format_hint = (transfer.options or {}).get("format_hint") or DEFAULT_FORMAT
    if format_hint not in FORMATS:
        raise TransferFailed(ErrorCode.CONVERSION_FAILED, "The requested format is not supported.")

    try:
        size = exports.object_size(files[0])
    except Exception:
        raise TransferFailed(ErrorCode.DATA_NOT_FOUND, "The data could not be read.") from None
    # Converting a Parquet file does not make it smaller, so a file already over the limit never gets read.
    if size > max_bytes:
        raise TransferFailed(ErrorCode.PAYLOAD_TOO_LARGE, "The data is larger than the transfer limit.")

    try:
        parquet_data = exports.read_object(files[0])
    except Exception:
        raise TransferFailed(ErrorCode.DATA_NOT_FOUND, "The data could not be read.") from None

    export_format = FORMATS[format_hint]
    if export_format is None:
        body = parquet_data
    else:
        try:
            body, _ = exports.convert_parquet_to_format(parquet_data, export_format)
        except Exception:
            raise TransferFailed(
                ErrorCode.CONVERSION_FAILED, "The data could not be converted to the requested format."
            ) from None
    if len(body) > max_bytes:
        raise TransferFailed(ErrorCode.PAYLOAD_TOO_LARGE, "The data is larger than the transfer limit.")
    return body, format_hint


def _headers(transfer, content_type, digest_b64, token):
    headers = {
        "Content-Type": content_type,
        "Content-Digest": f"sha-256=:{digest_b64}:",
        "X-Transfer-Id": _transfer_urn(transfer),
        "X-Agreement-Id": transfer.agreement_id,
        "X-Asset-Id": _asset_urn(transfer),
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _token_for(transfer):
    """The bearer token for this target, resolved from its reference each time. None for `auth_type: none`."""
    target = transfer.target or {}
    if (target.get("auth_type") or "none") != "bearer":
        return None
    token = get_credential_resolver().resolve(target.get("auth_token_ref"))
    if not token:
        raise TransferFailed(ErrorCode.TARGET_NOT_ALLOWED, "No credential is available for the target.")
    return token


def _send(transfer, body, content_type, digest_b64, sleep, heartbeat):
    """Send with up to three attempts. Returns the number of attempts used, or raises TransferFailed."""
    endpoint = (transfer.target or {}).get("endpoint")
    attempts = 0
    while True:
        attempts += 1
        heartbeat()
        try:
            checked = resolve_checked_target(
                endpoint,
                allow_insecure=settings.DATASPACE_TRANSFER_ALLOW_INSECURE_TARGETS,
                private_hosts=settings.DATASPACE_TRANSFER_PRIVATE_TARGET_HOSTS,
            )
        except TargetNotAllowed as exc:
            raise TransferFailed(ErrorCode.TARGET_NOT_ALLOWED, str(exc), attempts) from None
        try:
            headers = _headers(transfer, content_type, digest_b64, _token_for(transfer))
        except TransferFailed as exc:
            exc.attempts = attempts
            raise

        try:
            result = transfer_sender.send(checked, endpoint, body, headers)
            outcome = transfer_sender.classify_status(result.status)
        except transfer_sender.DeliveryError:
            outcome, result = transfer_sender.RETRY, None

        if outcome == transfer_sender.DELIVERED:
            return attempts
        if outcome == transfer_sender.REJECTED:
            raise TransferFailed(
                ErrorCode.TARGET_REJECTED, f"The target answered with status {result.status}.", attempts
            )
        if attempts > len(RETRY_WAITS_SECONDS):
            raise TransferFailed(ErrorCode.TARGET_UNREACHABLE, "The target could not be reached.", attempts)
        sleep(RETRY_WAITS_SECONDS[attempts - 1])


def _deliver(transfer, sleep, heartbeat):
    _check_publication(transfer)
    _check_pseudonymization(transfer)
    heartbeat()
    body, content_type = _prepare(transfer)
    # Reading and converting a large file can take a while: the worker is still alive.
    heartbeat()
    # Right before the first byte: the publication may have been revoked while the data was prepared.
    _check_publication(transfer)
    digest = hashlib.sha256(body).digest()

    # Guard the address and the credential before the transfer is shown as started.
    resolve_checked_target(
        (transfer.target or {}).get("endpoint"),
        allow_insecure=settings.DATASPACE_TRANSFER_ALLOW_INSECURE_TARGETS,
        private_hosts=settings.DATASPACE_TRANSFER_PRIVATE_TARGET_HOSTS,
    )
    _token_for(transfer)

    started_at = timezone.now()
    transfer.mark_started(started_at)
    _audit(transfer, DataspaceTransfer.State.STARTED, format=content_type)

    attempts = _send(transfer, body, content_type, base64.b64encode(digest).decode(), sleep, heartbeat)
    transfer.mark_completed(timezone.now(), bytes_transferred=len(body))
    pseudonymization_applied = bool((transfer.applied_rules or {}).get("pseudonymization_applied", False))
    _audit(
        transfer,
        DataspaceTransfer.State.COMPLETED,
        format=content_type,
        bytes=len(body),
        sha256=digest.hex(),
        pseudonymization_applied=pseudonymization_applied,
        attempts=attempts,
    )


def process(transfer, sleep=time.sleep, heartbeat=lambda: None):
    """Take one claimed (PROVISIONING) transfer to its final state. Never raises."""
    try:
        _deliver(transfer, sleep, heartbeat)
    except TargetNotAllowed as exc:
        _finish(transfer, TransferFailed(ErrorCode.TARGET_NOT_ALLOWED, str(exc)))
    except TransferFailed as exc:
        _finish(transfer, exc)
    except Exception as exc:
        # Only the type is logged: the text of an exception can carry a path, an address or a token.
        logger.error("transfer worker error exception_type=%s", exc.__class__.__name__)
        _finish(transfer, TransferFailed(ErrorCode.INTERNAL_ERROR, "The transfer could not be completed."))


def _finish(transfer, error):
    transfer.refresh_from_db()
    if transfer.state in DataspaceTransfer.TERMINAL_STATES:
        return
    now = timezone.now()
    if isinstance(error, TransferTerminated):
        transfer.mark_terminated(error.reason, now, code=error.code)
        state = DataspaceTransfer.State.TERMINATED
    else:
        transfer.mark_failed(error.code, error.reason, now)
        state = DataspaceTransfer.State.FAILED
    _audit(transfer, state, error_code=error.code, attempts=error.attempts)


# ── Loop ─────────────────────────────────────────────────────────────────────


def run_once(sleep=time.sleep, heartbeat=lambda: None):
    """One pass: recover interrupted transfers, then handle at most one new one. True when one was handled."""
    recover_interrupted()
    transfer = claim_next()
    if transfer is None:
        return False
    process(transfer, sleep=sleep, heartbeat=heartbeat)
    return True

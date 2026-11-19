"""An organization is active only once its membership credential is issued (SPEED-1829).

Provisioning a sovereign tenant creates its DID and asks for its membership credential. The tenant then stays in
``provisioning`` with a ``pending`` credential, which does not take part in the dataspace (``SovereignTenant.takes_part``),
until the credential is issued. This module settles that wait without anybody pressing "refresh":

* ``settle`` makes one check and moves the tenant on: issued -> ``active`` (and the organization admin becomes the
  decider), rejected or past its time limit -> ``failed`` with the reason in ``provisioning_error``.
* ``watch`` repeats ``settle`` in a background thread for one tenant, ``settle_all`` does one pass over every waiting
  tenant (the ``settle_pending_tenants`` command, for a thread lost to a restart).

What "issued" means lives in ``_credential_outcome`` alone. While the host registers the organization itself that is the
Identity Hub's answer; when the dataspace authority admits members (SPEED-1848 / SPEED-1853) only that function changes.

A tenant that was already ``active`` before this change is never demoted: it is not waiting, so nothing here fails it.
Its credential status is still brought up to date, and an "active" tenant whose credential is pending stays active.
"""

import logging
import threading
from datetime import timedelta

from django.conf import settings
from django.db import close_old_connections, transaction
from django.utils.timezone import now

from utils.audit_logger import audit_logger

from . import edc_client
from .decider import DECIDER_ACTOR_ID, give_organization_admin_the_manager_role
from .models import SovereignTenant

logger = logging.getLogger(__name__)

# Why the organization failed, kept in its metadata so the screen can show it (the identity setup in views.py writes
# the same key).
PROVISIONING_ERROR_KEY = "provisioning_error"

ISSUED = "issued"
WAITING = "waiting"
REJECTED = "rejected"

# Statuses the Identity Hub reports for a credential request that will never be issued.
_REJECTED_STATUSES = {"ERROR", "REJECTED"}

REASON_TIMEOUT = "The membership credential was not issued within {minutes} minutes."
REASON_REJECTED = (
    "The membership credential request was rejected by the issuer (status {status}). "
    "Retry will not help until a new credential can be requested."
)
REASON_UNREACHABLE = (
    "The membership credential was not issued within {minutes} minutes: the identity service could not be reached."
)


def issue_timeout():
    return timedelta(seconds=settings.CREDENTIAL_ISSUE_TIMEOUT_SECONDS)


def is_waiting_for_credential(tenant):
    """A tenant whose DID exists and whose credential is pending, and that has not joined yet."""
    return (
        tenant.provisioning_status == SovereignTenant.PROVISIONING_PROVISIONING
        and tenant.vc_status == SovereignTenant.VC_PENDING
    )


def _credential_outcome(tenant):
    """Ask whether the tenant's membership credential is issued. Returns ``(outcome, detail)``.

    The single place that defines "issued". Raises ``EdcClientError`` when the answer cannot be had.
    """
    status_url = tenant.metadata.get("credential_status_url")
    api_key = tenant.metadata.get("identity_hub_api_key")
    if not status_url or not api_key:
        return WAITING, None
    reported = str(edc_client.get_credential_status(status_url, api_key).get("status") or "")
    if reported == "ISSUED":
        return ISSUED, None
    if reported.upper() in _REJECTED_STATUSES:
        return REJECTED, reported
    return WAITING, None


def _find_resource_id(tenant):
    try:
        return edc_client.find_credential_resource_id(tenant.did)
    except edc_client.EdcClientError:
        logger.exception("Failed to look up credential resource id for tenant %s", tenant.id)
        return None


def _actor_id(request):
    """Who an audit row is attributed to: the signed-in person on a refresh; the decider actor when nobody started it
    (the background thread, the commands), so the audit log does not drop the row for want of a user."""
    return None if request is not None else DECIDER_ACTOR_ID


def _fail(tenant, reason, request):
    tenant.provisioning_status = SovereignTenant.PROVISIONING_FAILED
    tenant.metadata = {**tenant.metadata, PROVISIONING_ERROR_KEY: reason}
    tenant.save(update_fields=["provisioning_status", "metadata", "updated_at"])
    audit_logger.log_event(
        event_type="SOVEREIGN_TENANT_PROVISIONING_FAILED",
        resource_type="sovereign_tenant",
        resource_id=tenant.id,
        request=request,
        user_id=_actor_id(request),
        metadata={"org_name": tenant.org_name, "reason": reason},
    )


def _needs_settling(tenant):
    """Waiting for its credential, or an ``active`` tenant from before this change whose credential is still pending."""
    legacy = tenant.vc_status == SovereignTenant.VC_PENDING and tenant.provisioning_status == (
        SovereignTenant.PROVISIONING_ACTIVE
    )
    return is_waiting_for_credential(tenant) or legacy


def settle(tenant_id, request=None):
    """One check of one tenant. Returns the tenant as it now stands, or ``None`` if it no longer exists.

    Safe to call from several places at once (the background thread, the refresh endpoint, the command): the row is
    locked while the answer is applied, and a tenant that is not waiting is only brought up to date, never moved
    backwards. The Identity Hub is asked before the lock is taken, so a slow answer never keeps the row locked.
    ``request`` is the refresh request when there is one; audit rows are attributed to its user, else to the system.
    """
    tenant = SovereignTenant.objects.filter(pk=tenant_id).first()
    if tenant is None:
        return None
    if not _needs_settling(tenant):
        return tenant

    unreachable = False
    try:
        outcome, detail = _credential_outcome(tenant)
    except edc_client.EdcClientError:
        logger.exception("Failed to fetch credential status for tenant %s", tenant.id)
        outcome, detail, unreachable = WAITING, None, True
    resource_id = _find_resource_id(tenant) if outcome == ISSUED else None

    with transaction.atomic():
        tenant = SovereignTenant.objects.select_for_update().filter(pk=tenant_id).first()
        if tenant is None:
            return None
        if not _needs_settling(tenant):
            return tenant
        waiting = is_waiting_for_credential(tenant)

        if outcome == ISSUED:
            tenant.vc_status = SovereignTenant.VC_ISSUED
            if resource_id:
                tenant.credential_resource_id = resource_id
            fields = ["vc_status", "credential_resource_id", "updated_at"]
            if waiting:
                tenant.provisioning_status = SovereignTenant.PROVISIONING_ACTIVE
                tenant.metadata = {k: v for k, v in tenant.metadata.items() if k != PROVISIONING_ERROR_KEY}
                fields += ["provisioning_status", "metadata"]
            tenant.save(update_fields=fields)
            activated = waiting
        else:
            activated = False
            if waiting and outcome == REJECTED:
                _fail(tenant, REASON_REJECTED.format(status=detail), request)
            elif waiting and tenant.provisioned_at and now() - tenant.provisioned_at >= issue_timeout():
                minutes = int(issue_timeout().total_seconds() // 60) or 1
                template = REASON_UNREACHABLE if unreachable else REASON_TIMEOUT
                _fail(tenant, template.format(minutes=minutes), request)

    if activated:
        audit_logger.log_event(
            event_type="SOVEREIGN_TENANT_ACTIVATED",
            resource_type="sovereign_tenant",
            resource_id=tenant.id,
            request=request,
            user_id=_actor_id(request),
            metadata={"org_name": tenant.org_name, "did": tenant.did},
        )
        # The organization has joined the dataspace: its admin becomes its decider. Activation has already succeeded,
        # so a failure here is logged and the grant can be repeated with the backfill command.
        give_organization_admin_the_manager_role(tenant, request=request, actor_id=_actor_id(request))
    return tenant


def settle_all(include_legacy=True):
    """One pass over every tenant still waiting for its credential. Returns how many were checked.

    ``include_legacy`` adds the ``active`` tenants from before this change whose credential is still pending, so their
    credential status is brought up to date. They never fail, so a repeating caller asks for them only once.
    """
    statuses = [SovereignTenant.PROVISIONING_PROVISIONING]
    if include_legacy:
        statuses.append(SovereignTenant.PROVISIONING_ACTIVE)
    ids = list(
        SovereignTenant.objects.filter(
            vc_status=SovereignTenant.VC_PENDING, provisioning_status__in=statuses
        ).values_list("id", flat=True)
    )
    for tenant_id in ids:
        try:
            settle(tenant_id)
        except Exception:
            logger.exception("Settling the credential of tenant %s failed", tenant_id)
    return len(ids)


def wait_for_credential(tenant_id, *, sleep=None):
    """Settle one tenant until it is no longer waiting: issued, failed, or removed. Blocks, so run it off-request."""
    sleep = sleep or threading.Event().wait
    while True:
        tenant = settle(tenant_id)
        if tenant is None or not is_waiting_for_credential(tenant):
            return tenant
        sleep(settings.CREDENTIAL_POLL_SECONDS)


def _watch(tenant_id):
    try:
        wait_for_credential(tenant_id)
    except Exception:
        logger.exception("Watching the credential of tenant %s stopped", tenant_id)
    finally:
        close_old_connections()


def watch(tenant):
    """Check the tenant's credential in the background, with the time limit, once the save is committed."""
    transaction.on_commit(
        lambda: threading.Thread(
            target=_watch, args=(tenant.id,), daemon=True, name=f"credential-watch-{tenant.id}"
        ).start()
    )

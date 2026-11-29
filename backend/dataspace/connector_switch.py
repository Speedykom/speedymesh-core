"""Telling a connector's tenants it was switched off or back on (SPEED-1834).

Switching a connector off withholds every tenant's catalogue it serves, so each
of those tenants' organization admin, who decides for the organization in the
dataspace (SPEED-1445), gets an in-app notification with the reason. Sent once
the switch is committed, and never raises: a Keycloak or notification failure
is logged and does not undo the switch, which the audit row already records.

Each notification is written before ``notify_tenants`` returns, not from
``notify_user_sync``'s daemon thread: ``manage.py switch_dataspace_connector``
exits right after the commit, and Python stops daemon threads at exit, so a
background send could be lost on the emergency path.
"""

import logging

from asgiref.sync import async_to_sync

from tenant_mgmt.decider import organization_admin_id_of
from utils.keycloak_auth import get_keycloak_admin
from utils.notification_i18n import notification_i18n
from utils.notification_service import NotificationService

from .models import DataspaceConnector

logger = logging.getLogger(__name__)

NOTIFICATION_TYPE = "DATASPACE_CONNECTOR_SWITCHED"


def _organization_admin_ids(tenants):
    admin = get_keycloak_admin()
    admin_ids = set()
    for tenant in tenants:
        try:
            admin_id = organization_admin_id_of(tenant, admin=admin)
        except Exception:
            logger.exception("No organization admin found to tell about connector switch, tenant %s", tenant.pk)
            continue
        if admin_id:
            admin_ids.add(str(admin_id))
    return admin_ids


def _message(client_id, switched_off, reason, switched_at):
    if switched_off:
        title = "A dataspace connector was switched off"
        message = (
            f"The platform operator switched off the connector {client_id} on {switched_at}. "
            f"It can no longer read your organization's offers or receive its data. Reason: {reason}"
        )
        keys = ("notifications.dataspace.connectorSwitchedOffTitle", "notifications.dataspace.connectorSwitchedOff")
    else:
        title = "A dataspace connector was switched back on"
        message = (
            f"The platform operator switched the connector {client_id} back on ({switched_at}). "
            "It serves your organization's offers again, as before it was switched off."
        )
        keys = ("notifications.dataspace.connectorSwitchedOnTitle", "notifications.dataspace.connectorSwitchedOn")
    metadata = notification_i18n(*keys, connector=client_id, reason=reason or None, switchedAt=switched_at)
    return title, message, metadata


def notify_tenants(connector_pk, switched_off, reason, switched_at):
    """Tell the organization admin of every tenant the connector serves. Never raises."""
    try:
        connector = DataspaceConnector.objects.filter(pk=connector_pk).first()
        if connector is None:
            return
        admin_ids = _organization_admin_ids(connector.tenants.all())
        if not admin_ids:
            return
        title, message, metadata = _message(connector.client_id, switched_off, reason, switched_at)
        service = NotificationService()
        for admin_id in sorted(admin_ids):
            try:
                async_to_sync(service.notify_user)(
                    user_id=admin_id,
                    message=message,
                    title=title,
                    notification_type=NOTIFICATION_TYPE,
                    metadata=metadata,
                )
            except Exception:
                logger.exception("Could not tell user %s about the connector switch", admin_id)
    except Exception:
        logger.exception("Could not tell the tenants of connector %s about its switch", connector_pk)

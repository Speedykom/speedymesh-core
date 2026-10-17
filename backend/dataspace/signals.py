"""Audit for connector-to-tenant scope changes (SPEED-1288).

Every change to what a connector serves is a scope change: creating or
deleting its ``DataspaceConnector`` row, or mapping/unmapping a tenant. Each
writes exactly one ``DATASPACE_CONNECTOR_SCOPE_CHANGED`` audit row, through
the Django admin or ``manage.py`` alike (both go through the ORM), because
removing a mapping withholds a tenant's catalogue. Tenant IDs only are
recorded, never tenant names.

The actor is set explicitly by whoever writes: the admin as
``admin:<username>`` of the signed-in Django user, the management command as
``manage.py`` (``scope_actor``). It is never read from the Keycloak
thread-locals: ``/admin/`` is exempt from the Keycloak middleware and those
thread-locals are never cleared, so they would name whichever user made the
last API call on the worker thread. A write that sets no actor is recorded as
``unknown``.
"""

import logging
import uuid
from contextlib import contextmanager
from contextvars import ContextVar

from django.db.models.signals import m2m_changed, post_delete, post_save, pre_delete
from django.dispatch import receiver

from .models import DataspaceConnector

logger = logging.getLogger(__name__)

SCOPE_CHANGED_EVENT = "DATASPACE_CONNECTOR_SCOPE_CHANGED"
COMMAND_ACTOR = "manage.py"
UNKNOWN_ACTOR = "unknown"
_ACTOR_NAMESPACE = uuid.uuid5(uuid.NAMESPACE_URL, "speedymesh:dataspace-connector-scope")

# The tenant ids a delete/clear is about to drop, stashed on the instance
# between the pre_ and post_ signals (the rows are gone afterwards).
_PENDING_REMOVAL_ATTR = "_connector_scope_pending_removal"


_actor_var: ContextVar[str | None] = ContextVar("dataspace_connector_scope_actor", default=None)


@contextmanager
def scope_actor(actor: str):
    """Attribute the scope changes written inside the block to ``actor``."""
    token = _actor_var.set(actor)
    try:
        yield
    finally:
        _actor_var.reset(token)


def admin_actor(request) -> str:
    return f"admin:{request.user.get_username()}"


def _actor() -> str:
    return _actor_var.get() or UNKNOWN_ACTOR


def _record_scope_change(*, client_id, added_tenant_ids=(), removed_tenant_ids=()):
    from audit_log.models import AuditLog

    actor = _actor()
    AuditLog.objects.create(
        event_type=SCOPE_CHANGED_EVENT,
        user_id=uuid.uuid5(_ACTOR_NAMESPACE, f"actor:{actor}"),
        resource_type="dataspace",
        resource_id=uuid.uuid5(_ACTOR_NAMESPACE, f"connector:{client_id}"),
        metadata={
            "category": "dataspace_connector_scope",
            "client_id": client_id,
            "added_tenant_ids": sorted(str(pk) for pk in added_tenant_ids),
            "removed_tenant_ids": sorted(str(pk) for pk in removed_tenant_ids),
            "actor": actor,
        },
    )


def _stash_pending_removal(instance):
    setattr(instance, _PENDING_REMOVAL_ATTR, set(instance.tenants.values_list("pk", flat=True)))


def _pop_pending_removal(instance) -> set:
    return set(getattr(instance, _PENDING_REMOVAL_ATTR, set()))


@receiver(post_save, sender=DataspaceConnector, dispatch_uid="dataspace_connector_scope_created")
def connector_created(sender, instance, created, **kwargs):
    if created:
        _record_scope_change(client_id=instance.client_id)


@receiver(pre_delete, sender=DataspaceConnector, dispatch_uid="dataspace_connector_scope_pre_delete")
def connector_pre_delete(sender, instance, **kwargs):
    _stash_pending_removal(instance)


@receiver(post_delete, sender=DataspaceConnector, dispatch_uid="dataspace_connector_scope_deleted")
def connector_deleted(sender, instance, **kwargs):
    _record_scope_change(
        client_id=instance.client_id,
        removed_tenant_ids=_pop_pending_removal(instance),
    )


@receiver(m2m_changed, sender=DataspaceConnector.tenants.through, dispatch_uid="dataspace_connector_scope_tenants")
def connector_tenants_changed(sender, instance, action, pk_set, reverse, **kwargs):
    # Only the forward relation: the host's admin and the management command
    # both maintain the mapping from the connector side.
    if reverse or not isinstance(instance, DataspaceConnector):
        return
    if action == "pre_clear":
        _stash_pending_removal(instance)
    elif action == "post_clear":
        _record_scope_change(client_id=instance.client_id, removed_tenant_ids=_pop_pending_removal(instance))
    elif action == "post_add":
        _record_scope_change(client_id=instance.client_id, added_tenant_ids=pk_set or set())
    elif action == "post_remove":
        _record_scope_change(client_id=instance.client_id, removed_tenant_ids=pk_set or set())

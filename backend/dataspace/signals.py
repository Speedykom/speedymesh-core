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

Switching a connector off or back on (SPEED-1834) writes one
``DATASPACE_CONNECTOR_SWITCHED_OFF`` or ``_ON`` row with the same actor, the
reason and the tenants it serves, and, once committed, tells those tenants
(``dataspace.connector_switch``).
"""

import logging
import uuid
from contextlib import contextmanager
from contextvars import ContextVar

from django.db import transaction
from django.db.models.signals import m2m_changed, post_delete, post_save, pre_delete, pre_save
from django.dispatch import receiver

from .models import DataspaceConnector

logger = logging.getLogger(__name__)

SCOPE_CHANGED_EVENT = "DATASPACE_CONNECTOR_SCOPE_CHANGED"
SWITCHED_OFF_EVENT = "DATASPACE_CONNECTOR_SWITCHED_OFF"
SWITCHED_ON_EVENT = "DATASPACE_CONNECTOR_SWITCHED_ON"
COMMAND_ACTOR = "manage.py"
UNKNOWN_ACTOR = "unknown"
_ACTOR_NAMESPACE = uuid.uuid5(uuid.NAMESPACE_URL, "speedymesh:dataspace-connector-scope")

# The tenant ids a delete/clear is about to drop, stashed on the instance
# between the pre_ and post_ signals (the rows are gone afterwards).
_PENDING_REMOVAL_ATTR = "_connector_scope_pending_removal"
# Whether the row was switched on before this save, stashed between pre_save and post_save.
_PREVIOUSLY_ENABLED_ATTR = "_connector_previously_enabled"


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


def _record_switch(instance):
    from audit_log.models import AuditLog

    actor = _actor()
    AuditLog.objects.create(
        event_type=SWITCHED_ON_EVENT if instance.enabled else SWITCHED_OFF_EVENT,
        user_id=uuid.uuid5(_ACTOR_NAMESPACE, f"actor:{actor}"),
        resource_type="dataspace",
        resource_id=uuid.uuid5(_ACTOR_NAMESPACE, f"connector:{instance.client_id}"),
        metadata={
            "category": "dataspace_connector_switch",
            "client_id": instance.client_id,
            "enabled": instance.enabled,
            "reason": instance.switched_off_reason,
            "tenant_ids": sorted(str(pk) for pk in instance.tenants.values_list("pk", flat=True)),
            "actor": actor,
        },
    )


@receiver(pre_save, sender=DataspaceConnector, dispatch_uid="dataspace_connector_switch_pre_save")
def connector_pre_save(sender, instance, **kwargs):
    if instance.pk is not None:
        previous = DataspaceConnector.objects.filter(pk=instance.pk).values_list("enabled", flat=True).first()
        setattr(instance, _PREVIOUSLY_ENABLED_ATTR, previous)


@receiver(post_save, sender=DataspaceConnector, dispatch_uid="dataspace_connector_switched")
def connector_switched(sender, instance, created, **kwargs):
    previous = getattr(instance, _PREVIOUSLY_ENABLED_ATTR, None)
    if hasattr(instance, _PREVIOUSLY_ENABLED_ATTR):
        delattr(instance, _PREVIOUSLY_ENABLED_ATTR)
    # A row created switched off counts as switched off; one created switched on is just created.
    switched = (not instance.enabled) if created else (previous is not None and previous != instance.enabled)
    if not switched:
        return
    _record_switch(instance)

    from .connector_switch import notify_tenants

    switched_at = (instance.switched_off_at or instance.updated_at).isoformat()
    connector_pk, switched_off, reason = instance.pk, not instance.enabled, instance.switched_off_reason
    transaction.on_commit(lambda: notify_tenants(connector_pk, switched_off, reason, switched_at))

"""Keep the local copy of the Keycloak directory in step with Keycloak.

Keycloak is the source of truth for organizations (and, in later changes, users
and teams). The application database holds a copy so that other tables can join
against it. The copy is updated two ways:

* at write time, by the views that create or rename something in Keycloak
  (``upsert_*``), best-effort: Keycloak already holds the change, so a local
  failure is logged and never fails the request;
* in bulk, by ``manage.py sync_keycloak_directory`` (``sync_*``), which also
  repairs changes made directly in Keycloak and removes rows whose Keycloak
  object is gone.

No Keycloak event listener or plugin is involved; that approach was removed
because it was not used reliably (SPEED-685).
"""

import logging
from contextlib import contextmanager
from dataclasses import dataclass

from django.db import connection, transaction
from django.utils import timezone

from organization.models import Organization

logger = logging.getLogger(__name__)

CREATED = "created"
UPDATED = "updated"
UNCHANGED = "unchanged"


class SyncAlreadyRunning(Exception):
    """Another ``sync_keycloak_directory`` run holds the directory sync lock."""


class EmptyDirectoryError(Exception):
    """Keycloak reported nothing while the local table holds rows.

    That is a failed or mis-scoped read, not a directory that really emptied.
    Removing every local row on that evidence would wipe the table (and, once
    other tables point at it, cascade), so the sync stops instead."""


@contextmanager
def directory_sync_lock():
    """Run the body as the only directory sync, inside one transaction.

    Takes a transaction-scoped Postgres advisory lock, released on commit or
    rollback, and raises ``SyncAlreadyRunning`` at once if another run holds it.
    Callers read Keycloak inside the block, so a run never removes a row on the
    strength of a snapshot older than one another run already wrote."""
    with transaction.atomic():
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_try_advisory_xact_lock(hashtextextended('sync_keycloak_directory', 0))")
            (acquired,) = cursor.fetchone()
        if not acquired:
            raise SyncAlreadyRunning("another sync_keycloak_directory run is in progress")
        yield


@dataclass
class SyncReport:
    created: int = 0
    updated: int = 0
    removed: int = 0
    unchanged: int = 0

    def summary(self):
        return f"{self.created} created, {self.updated} updated, {self.removed} removed, {self.unchanged} unchanged"


def _apply_organization(group, now):
    """Write one Keycloak group into the Organization table and say what happened."""
    organization_id = group["id"]
    name = group["name"]
    with transaction.atomic():
        # Keycloak keeps top-level group names unique, so a different local row
        # holding this name is a leftover of a group that was deleted and
        # recreated under the same name.
        Organization.objects.filter(name=name).exclude(pk=organization_id).delete()
        organization = Organization.objects.filter(pk=organization_id).first()
        if organization is None:
            return Organization.objects.create(id=organization_id, name=name, synced_at=now), CREATED
        if organization.name != name:
            organization.name = name
            organization.synced_at = now
            organization.save(update_fields=["name", "synced_at", "updated_at"])
            return organization, UPDATED
        # Unchanged: record that it was checked, without touching updated_at.
        Organization.objects.filter(pk=organization_id).update(synced_at=now)
        return organization, UNCHANGED


def upsert_organization(group):
    """Create or rename the local Organization for a Keycloak group dict
    (``{"id": ..., "name": ...}``). Idempotent."""
    organization, _ = _apply_organization(group, timezone.now())
    return organization


def sync_organizations(groups, dry_run=False):
    """Make the Organization table match ``groups``, the top-level Keycloak
    groups that are organizations. Rows with no matching group are removed.
    With ``dry_run`` nothing is written and the report says what would change.

    Raises ``EmptyDirectoryError`` instead of emptying a populated table when
    ``groups`` is empty. Run it under ``directory_sync_lock`` so no other run
    writes between the Keycloak read and the removals."""
    wanted = {str(group["id"]): group["name"] for group in groups}
    local = {str(pk): name for pk, name in Organization.objects.values_list("pk", "name")}
    if local and not wanted:
        raise EmptyDirectoryError(
            f"Keycloak returned no organizations but {len(local)} are mirrored locally; refusing to remove them all"
        )
    report = SyncReport()

    gone = [pk for pk in local if pk not in wanted]
    report.removed = len(gone)
    for pk, name in wanted.items():
        if pk not in local:
            report.created += 1
        elif local[pk] != name:
            report.updated += 1
        else:
            report.unchanged += 1
    if dry_run:
        return report

    now = timezone.now()
    with transaction.atomic():
        Organization.objects.filter(pk__in=gone).delete()
        for pk, name in wanted.items():
            _apply_organization({"id": pk, "name": name}, now)
    return report

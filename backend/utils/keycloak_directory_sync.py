"""Keep the local copy of the Keycloak directory in step with Keycloak.

Keycloak is the source of truth for organizations and users (teams follow in a
later change). The application database holds a copy so that other tables can
join against it. The copy is updated two ways:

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
from users.models import User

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


def is_service_account(kc_user):
    """Keycloak creates a user for each client that uses a service account. Those
    are machine identities, not people, and are not mirrored."""
    return bool(kc_user.get("serviceAccountClientId"))


def _user_fields(kc_user):
    return {
        "username": kc_user.get("username") or "",
        "email": kc_user.get("email") or "",
        "first_name": kc_user.get("firstName") or "",
        "last_name": kc_user.get("lastName") or "",
        "enabled": bool(kc_user.get("enabled", True)),
    }


def _changed_user_fields(user, fields):
    return [name for name, value in fields.items() if getattr(user, name) != value]


def _apply_user(kc_user, now):
    """Write one Keycloak user into the User table and say what happened."""
    user_id = kc_user["id"]
    fields = _user_fields(kc_user)
    with transaction.atomic():
        user = User.objects.filter(pk=user_id).first()
        if user is None:
            return User.objects.create(id=user_id, synced_at=now, **fields), CREATED
        changed = _changed_user_fields(user, fields)
        if changed:
            for name in changed:
                setattr(user, name, fields[name])
            user.synced_at = now
            user.save(update_fields=[*changed, "synced_at", "updated_at"])
            return user, UPDATED
        # Unchanged: record that it was checked, without touching updated_at.
        User.objects.filter(pk=user_id).update(synced_at=now)
        return user, UNCHANGED


def upsert_user(kc_user):
    """Create or update the local User for a Keycloak user representation
    (``id``, ``username``, ``email``, ``firstName``, ``lastName``, ``enabled``).
    Idempotent."""
    user, _ = _apply_user(kc_user, timezone.now())
    return user


def sync_users(users, dry_run=False, confirm_gone=None):
    """Make the User table match ``users``, the realm's Keycloak users. Service
    accounts are skipped, and rows whose Keycloak user is gone are removed. With
    ``dry_run`` nothing is written and the report says what would change.

    Raises ``EmptyDirectoryError`` instead of emptying a populated table when
    Keycloak returned no users. ``confirm_gone``, if given, is called with the ids
    about to be removed, before anything is written and also in a dry run; it
    raises if any of them is not proven gone, and then nothing is removed."""
    wanted = {str(user["id"]): user for user in users if not is_service_account(user)}
    local = {str(user.pk): user for user in User.objects.all()}
    if local and not wanted:
        raise EmptyDirectoryError(
            f"Keycloak returned no users but {len(local)} are mirrored locally; refusing to remove them all"
        )
    report = SyncReport()

    gone = [pk for pk in local if pk not in wanted]
    report.removed = len(gone)
    if gone and confirm_gone:
        confirm_gone(gone)
    for pk, kc_user in wanted.items():
        if pk not in local:
            report.created += 1
        elif _changed_user_fields(local[pk], _user_fields(kc_user)):
            report.updated += 1
        else:
            report.unchanged += 1
    if dry_run:
        return report

    now = timezone.now()
    with transaction.atomic():
        User.objects.filter(pk__in=gone).delete()
        for kc_user in wanted.values():
            _apply_user(kc_user, now)
    return report

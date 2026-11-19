"""Keep the local copy of the Keycloak directory in step with Keycloak.

Keycloak is the source of truth for organizations, users, teams and team
membership. The application database holds a copy so that other tables can join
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
from time import monotonic, sleep

from django.db import connection, router, transaction
from django.db.models import ProtectedError
from django.db.models.deletion import Collector
from django.utils import timezone
from keycloak.exceptions import KeycloakError, KeycloakGetError

from organization.models import Organization
from team.models import Team, TeamMembership
from users.models import User
from utils.keycloak_auth import get_all_group_members

logger = logging.getLogger(__name__)

CREATED = "created"
UPDATED = "updated"
UNCHANGED = "unchanged"


class SyncAlreadyRunning(Exception):
    """Another ``sync_keycloak_directory`` run holds the directory sync lock."""


class ReconciliationError(Exception):
    """A destructive mirror change has not been proven safe."""


class EmptyDirectoryError(Exception):
    """Keycloak reported nothing while the local table holds rows.

    That is a failed or mis-scoped read, not a directory that really emptied.
    Removing every local row on that evidence would wipe the table (and, once
    other tables point at it, cascade), so the sync stops instead."""


@contextmanager
def directory_sync_lock(*, wait_seconds=0):
    """Serialize reads and writes in one transaction using the directory lock.

    Bulk runs fail immediately on contention. Write-through can wait briefly;
    its caller defers reconciliation if the deadline expires. Read Keycloak
    inside this block so a waiting writer cannot apply an older snapshot.
    """
    deadline = monotonic() + wait_seconds
    with transaction.atomic():
        while True:
            with connection.cursor() as cursor:
                cursor.execute("SELECT pg_try_advisory_xact_lock(hashtextextended('sync_keycloak_directory', 0))")
                (acquired,) = cursor.fetchone()
            if acquired:
                break
            remaining = deadline - monotonic()
            if remaining <= 0:
                raise SyncAlreadyRunning("another sync_keycloak_directory run is in progress")
            sleep(min(0.05, remaining))
        yield


@dataclass
class SyncReport:
    created: int = 0
    updated: int = 0
    removed: int = 0
    unchanged: int = 0
    pending_removal: int = 0

    def summary(self):
        summary = f"{self.created} created, {self.updated} updated, {self.removed} removed, {self.unchanged} unchanged"
        if self.pending_removal:
            summary += f", {self.pending_removal} pending removal"
        return summary


def _park_renamed(model, rows):
    """Move rows that are about to take a new name to a placeholder.

    A rename can swap two names or take one another row still holds until it is
    applied. Parking every renamed row first frees all the names, so the rows can
    then be applied in any order without a unique-name clash or a deletion."""
    for pk in rows:
        model.objects.filter(pk=pk).update(name=f"renaming-{pk}")


def _park_missing(model, pks):
    """Move rows that Keycloak no longer has, but a product still references, off their name.

    Such a row is kept, so it would hold its name for good and block a group that
    was deleted and recreated under the same name. The placeholder frees the name
    and the row stays until the product is reassigned or deleted."""
    for pk in pks:
        model.objects.filter(pk=pk).update(name=f"missing-{pk}")


def _protected(model, pks):
    """The ids among ``pks`` that another table still protects from deletion.

    Data Products point at their team and owner with ``PROTECT``. The sync keeps
    such a row, and marks it missing where the model has a marker, instead of
    failing the whole run on the delete."""
    protected = set()
    for pk in pks:
        try:
            Collector(using=router.db_for_write(model)).collect(model.objects.filter(pk=pk))
        except ProtectedError:
            protected.add(str(pk))
    if protected:
        logger.warning(
            "Kept %s %s row(s) that Keycloak no longer has: still referenced", len(protected), model.__name__
        )
    return protected


def _confirm_organization_cascades(organizations):
    """Require an individual 404 before an inferred deletion can cascade teams.

    Apply the same check to name replacement and dry runs. Organization rows
    without teams retain the pre-existing reconciliation behavior.
    """
    ids = list(organizations.filter(teams__isnull=False).values_list("pk", flat=True).distinct())
    if not ids:
        return
    from utils.keycloak_auth import get_keycloak_admin

    try:
        admin = get_keycloak_admin()
        for group_id in ids:
            try:
                admin.get_group(str(group_id))
            except KeycloakGetError as error:
                if error.response_code == 404:
                    continue
                raise
            raise ReconciliationError("An organization about to cascade teams still exists in Keycloak; retry the sync")
    except KeycloakError as error:
        raise ReconciliationError("Keycloak could not confirm an organization deletion; nothing was changed") from error


def _apply_organization(group, now):
    """Write one Keycloak group into the Organization table and say what happened."""
    organization_id = group["id"]
    name = group["name"]
    with transaction.atomic():
        # Keycloak keeps top-level group names unique, so a different local row
        # holding this name is a leftover of a group that was deleted and
        # recreated under the same name.
        conflicts = Organization.objects.filter(name=name).exclude(pk=organization_id)
        _confirm_organization_cascades(conflicts)
        held = _protected(Organization, list(conflicts.values_list("pk", flat=True)))
        _park_missing(Organization, held)
        conflicts.exclude(pk__in=held).delete()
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


@transaction.atomic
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
    _confirm_organization_cascades(Organization.objects.filter(pk__in=gone))
    protected = _protected(Organization, gone)
    report.removed = len(gone) - len(protected)
    report.pending_removal = len(protected)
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
        Organization.objects.filter(pk__in=[pk for pk in gone if pk not in protected]).delete()
        # Still in Keycloak under a new name, so not a leftover to delete: park it.
        _park_renamed(Organization, [pk for pk, name in wanted.items() if pk in local and local[pk] != name])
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
            user.missing_since = None
            user.save(update_fields=[*changed, "synced_at", "missing_since", "updated_at"])
            return user, UPDATED
        # Unchanged: record that it was checked, without touching updated_at.
        User.objects.filter(pk=user_id).update(synced_at=now, missing_since=None)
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
    protected = _protected(User, gone)
    report.removed = len(gone) - len(protected)
    report.pending_removal = len(protected)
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
        User.objects.filter(pk__in=[pk for pk in gone if pk not in protected]).delete()
        User.objects.filter(pk__in=protected, missing_since=None).update(missing_since=now)
        for kc_user in wanted.values():
            _apply_user(kc_user, now)
    return report


def team_admin_id(group):
    """The user id recorded in a team group's ``team_admin`` attribute
    (``[full name, username, email, user id]``), or ``None``."""
    attribute = (group.get("attributes") or {}).get("team_admin") or []
    return attribute[3] if len(attribute) > 3 else None


def _desired_memberships(snapshot):
    """``{user id: role}`` for the people in a team snapshot. Service accounts
    are not mirrored, so they get no membership either."""
    admin_id = team_admin_id(snapshot["group"])
    return {
        str(member["id"]): TeamMembership.ROLE_TEAM_ADMIN
        if str(member["id"]) == str(admin_id)
        else TeamMembership.ROLE_MEMBER
        for member in snapshot["members"]
        if not is_service_account(member)
    }


def _apply_team(snapshot, now):
    """Write one team snapshot (its organization, the team, its members and
    their roles) into the local tables, preserving unobserved memberships.

    ``snapshot`` is ``{"organization": {"id", "name"}, "group": <team group>,
    "members": [<user representation>, ...]}``, a read of one team from Keycloak."""
    group = snapshot["group"]
    team_id = group["id"]
    with transaction.atomic():
        organization, _ = _apply_organization(snapshot["organization"], now)
        # Keycloak keeps team names unique within an organization, so a different
        # local row holding this name there is a leftover of a deleted team.
        if Team.objects.filter(organization=organization, name=group["name"]).exclude(pk=team_id).exists():
            raise ReconciliationError(
                "A team name is occupied by an unconfirmed old record; reconcile its deletion first"
            )
        team = Team.objects.filter(pk=team_id).first()
        if team is None:
            team = Team.objects.create(id=team_id, organization=organization, name=group["name"], synced_at=now)
        elif team.name != group["name"] or str(team.organization_id) != str(organization.pk):
            team.organization = organization
            team.name = group["name"]
            team.synced_at = now
            team.save(update_fields=["organization", "name", "synced_at", "updated_at"])
        else:
            # Unchanged: record that it was checked, without touching updated_at.
            Team.objects.filter(pk=team_id).update(synced_at=now)

        Team.objects.filter(pk=team_id).update(missing_since=None)

        desired = _desired_memberships(snapshot)
        members = {str(member["id"]): member for member in snapshot["members"]}
        for user_id in desired:
            # A member who has no row yet (created in Keycloak since the last user sync)
            # gets one here, because the membership points at it.
            if not User.objects.filter(pk=user_id).exists():
                _apply_user(members[user_id], now)
        existing = {str(m.user_id): m for m in TeamMembership.objects.filter(team=team)}
        for user_id, role in desired.items():
            membership = existing.get(user_id)
            if membership is None:
                TeamMembership.objects.create(team=team, user_id=user_id, role=role, synced_at=now)
            elif membership.role != role:
                membership.role = role
                membership.synced_at = now
                membership.save(update_fields=["role", "synced_at", "updated_at"])
            else:
                TeamMembership.objects.filter(pk=membership.pk).update(synced_at=now)
        TeamMembership.objects.filter(team=team, user_id__in=list(desired)).update(missing_since=None)
    return team


def mirror_team(keycloak_admin, team_id):
    """Re-read one team from Keycloak and copy it, with its members and their
    roles, into the local tables. Idempotent, so every place that changes a team
    or its members calls this and the result is the same whichever changed."""
    with directory_sync_lock(wait_seconds=2):
        group = keycloak_admin.get_group(team_id)
        parent_id = group.get("parentId")
        if not parent_id:
            raise ValueError(f"group {team_id} has no parent, so it is not a team")
        organization = keycloak_admin.get_group(parent_id)
        members = get_all_group_members(keycloak_admin, team_id)
        snapshot = {
            "organization": {"id": organization["id"], "name": organization["name"]},
            "group": group,
            "members": members,
        }
        return _apply_team(snapshot, timezone.now())


def delete_mirrored_team(team_id):
    """Mirror a confirmed successful Keycloak deletion, including memberships."""
    with directory_sync_lock(wait_seconds=2):
        if _protected(Team, [team_id]):
            Team.objects.filter(pk=team_id, missing_since=None).update(missing_since=timezone.now())
        else:
            Team.objects.filter(pk=team_id).delete()


def drop_mirrored_membership(team_id, user_id):
    """Mirror a confirmed successful Keycloak removal of one member from one team.

    Confirmed, unlike a re-read's absence, so no two-pass wait is needed."""
    with directory_sync_lock(wait_seconds=2):
        TeamMembership.objects.filter(team_id=team_id, user_id=user_id).delete()


@transaction.atomic
def sync_teams(snapshots, dry_run=False):
    """Reconcile teams; absence must be seen in two successful bulk passes.

    Positive observations clear missing markers. A missing team retains all its
    memberships on the first pass; only the next absence cascades them. Failed
    transactions and dry runs never advance markers. Call under the directory
    lock, with Keycloak reads inside it. Empty populated directories still stop.
    """
    teams_report, memberships_report = SyncReport(), SyncReport()
    wanted = {str(snapshot["group"]["id"]): snapshot for snapshot in snapshots}
    local_teams = {str(team.pk): team for team in Team.objects.all()}
    if local_teams and not wanted:
        raise EmptyDirectoryError(
            f"Keycloak returned no teams but {len(local_teams)} are mirrored locally; refusing to remove them all"
        )
    local_memberships = {}
    for membership in TeamMembership.objects.all():
        local_memberships.setdefault(str(membership.team_id), {})[str(membership.user_id)] = membership

    pending_teams, removed_teams, kept_teams = [], [], []
    pending_members, removed_members = [], []
    protected_teams = _protected(
        Team, [pk for pk, team in local_teams.items() if pk not in wanted and team.missing_since is not None]
    )
    for pk, team in local_teams.items():
        if pk in wanted:
            continue
        members = local_memberships.get(pk, {})
        if team.missing_since is None:
            pending_teams.append(pk)
            memberships_report.pending_removal += len(members)
        elif pk in protected_teams:
            # Already marked missing; Data Products still reference it, so it stays.
            kept_teams.append(pk)
        else:
            removed_teams.append(pk)
            memberships_report.removed += len(members)
    teams_report.pending_removal = len(pending_teams) + len(kept_teams)
    teams_report.removed = len(removed_teams)

    local_names = {(str(team.organization_id), team.name): pk for pk, team in local_teams.items()}
    removed_team_ids = set(removed_teams)
    deferred, parked = set(), set()
    for pk, snapshot in wanted.items():
        group, organization = snapshot["group"], snapshot["organization"]
        # Do not let the uniqueness cleanup bypass the two-pass rule.
        old_pk = local_names.get((str(organization["id"]), group["name"]))
        if old_pk is not None and old_pk != pk and old_pk not in removed_team_ids:
            if old_pk in wanted:
                held = wanted[old_pk]
                if (str(held["organization"]["id"]), held["group"]["name"]) == (str(organization["id"]), group["name"]):
                    raise ReconciliationError("Keycloak returned two teams with the same name in one organization")
                # The holder is being renamed or moved in this same pass; it is parked below.
            elif old_pk in protected_teams:
                # Already marked missing and still referenced by a product, so no pass
                # will remove it: move it off the name instead of waiting for that.
                parked.add(old_pk)
            else:
                # The holder is missing from Keycloak but not yet confirmed gone. It is
                # marked missing below, and this team waits for the run that removes it.
                deferred.add(pk)
                continue
        team = local_teams.get(pk)
        if team is None:
            teams_report.created += 1
        elif team.name != group["name"] or str(team.organization_id) != str(organization["id"]):
            teams_report.updated += 1
        else:
            teams_report.unchanged += 1

        desired = _desired_memberships(snapshot)
        current = local_memberships.get(pk, {})
        for user_id, role in desired.items():
            membership = current.get(user_id)
            if membership is None:
                memberships_report.created += 1
            elif membership.role != role:
                memberships_report.updated += 1
            else:
                memberships_report.unchanged += 1
        for user_id, membership in current.items():
            if user_id not in desired:
                if membership.missing_since is None:
                    pending_members.append(membership.pk)
                else:
                    removed_members.append(membership.pk)
    memberships_report.pending_removal += len(pending_members)
    memberships_report.removed += len(removed_members)
    if dry_run:
        # Organization replacement can cascade teams too; validate without writes.
        for snapshot in wanted.values():
            organization = snapshot["organization"]
            _confirm_organization_cascades(
                Organization.objects.filter(name=organization["name"]).exclude(pk=organization["id"])
            )
        return teams_report, memberships_report

    now = timezone.now()
    Team.objects.filter(pk__in=removed_teams).delete()
    Team.objects.filter(pk__in=pending_teams).update(missing_since=now)
    TeamMembership.objects.filter(pk__in=removed_members).delete()
    TeamMembership.objects.filter(pk__in=pending_members).update(missing_since=now)
    _park_renamed(
        Team,
        [
            pk
            for pk, snapshot in wanted.items()
            if pk in local_teams
            and pk not in deferred
            and (
                local_teams[pk].name != snapshot["group"]["name"]
                or str(local_teams[pk].organization_id) != str(snapshot["organization"]["id"])
            )
        ],
    )
    _park_missing(Team, parked)
    for pk, snapshot in wanted.items():
        if pk not in deferred:
            _apply_team(snapshot, now)
    return teams_report, memberships_report

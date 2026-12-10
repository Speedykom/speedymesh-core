import logging
import uuid

from django.core.management.base import BaseCommand

from audit_log.models import AuditLog
from tenant_mgmt.models import SovereignTenant
from utils.keycloak_auth import get_all_orgs

logger = logging.getLogger(__name__)


def _organization_created_at(group_id):
    """When the app created this organization's group, from its ``ORGANIZATION_CREATED`` audit row, or ``None``
    when there is no such row (a group made before that event was recorded, or straight in Keycloak)."""
    try:
        resource_id = uuid.UUID(str(group_id))
    except ValueError:
        return None
    created = (
        AuditLog.objects.filter(
            event_type="ORGANIZATION_CREATED", resource_type="organization", resource_id=resource_id
        )
        .order_by("timestamp")
        .values_list("timestamp", flat=True)
        .first()
    )
    return created


class Command(BaseCommand):
    help = (
        "Backfill SovereignTenant.keycloak_group_id for tenants provisioned before "
        "SPEED-474 added the link. Tenants are resolved by that id only: an unlinked "
        "tenant is refused everywhere until it is linked (SPEED-1592). The match here "
        "is org_name against the top-level organization groups, so run it with "
        "--dry-run first and check every proposed link: if an organization was renamed "
        "and a new one took its old name, the name now points at the new organization. "
        "A tenant whose name no group carries, whose group is already linked to another "
        "tenant, or whose group was created after the tenant (by its ORGANIZATION_CREATED "
        "audit row) is reported and left unset; link those by hand (Django admin). A "
        "group with no creation record cannot be checked against the tenant, so it is "
        "left unset too unless the tenant is named with --confirm after a hand check. "
        "Idempotent, safe to run repeatedly: a tenant that already carries an id is left alone."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Report what would be set without writing to the database.",
        )
        parser.add_argument(
            "--confirm",
            action="append",
            default=[],
            metavar="TENANT_ID",
            help=(
                "Link this tenant even though its group has no creation record, after checking by hand that the "
                "group is the organization the tenant was added for. Repeat it for each such tenant."
            ),
        )

    def handle(self, *args, **options):
        dry_run = options["dry_run"]
        confirmed = {str(tenant_id).strip() for tenant_id in options["confirm"]}
        group_ids_by_name = {}
        for org in get_all_orgs():
            if org.get("name") and org.get("id"):
                group_ids_by_name.setdefault(org["name"], []).append(str(org["id"]))

        linked_group_ids = set(
            SovereignTenant.objects.exclude(keycloak_group_id="").values_list("keycloak_group_id", flat=True)
        )

        backfilled = kept = unmatched = newer = unconfirmed = 0
        used_confirmations = set()
        for tenant in SovereignTenant.objects.order_by("created_at"):
            if tenant.keycloak_group_id:
                kept += 1
                continue

            group_ids = group_ids_by_name.get(tenant.org_name, [])
            if not group_ids:
                unmatched += 1
                self.stdout.write(
                    self.style.WARNING(f"{tenant.org_name}: no Keycloak organization group with that name, left unset")
                )
                continue
            if len(group_ids) > 1:
                unmatched += 1
                self.stdout.write(
                    self.style.WARNING(
                        f"{tenant.org_name}: {len(group_ids)} Keycloak organization groups carry that name, left unset"
                    )
                )
                continue
            group_id = group_ids[0]

            if group_id in linked_group_ids:
                unmatched += 1
                self.stdout.write(
                    self.style.WARNING(
                        f"{tenant.org_name}: Keycloak group {group_id} is already linked to another tenant, left unset"
                    )
                )
                continue

            # A group created after the tenant cannot be the organization the tenant was added for: the name was
            # most likely taken by a new organization after the old one was renamed. Left for a hand check.
            group_created_at = _organization_created_at(group_id)
            if group_created_at is not None and group_created_at > tenant.created_at:
                newer += 1
                self.stdout.write(
                    self.style.WARNING(
                        f"{tenant.org_name} (tenant {tenant.id}, created {tenant.created_at:%Y-%m-%d}): "
                        f"Keycloak group {group_id} was created after the tenant, on {group_created_at:%Y-%m-%d}, "
                        "so the name may belong to a newer organization; left unset, check it and link it by hand"
                    )
                )
                continue

            # With no creation record, nothing tells an old group from one that took the name after a rename, so
            # the link is only made for a tenant the operator has checked by hand and named with --confirm.
            if group_created_at is None:
                if str(tenant.id) not in confirmed:
                    unconfirmed += 1
                    self.stdout.write(
                        self.style.WARNING(
                            f"{tenant.org_name} (tenant {tenant.id}, created {tenant.created_at:%Y-%m-%d}): "
                            f"no record of when Keycloak group {group_id} was created; left unset. Check by hand that "
                            f"it is this tenant's organization, then run again with --confirm {tenant.id}"
                        )
                    )
                    continue
                used_confirmations.add(str(tenant.id))
                group_age = "no record of when the group was created, confirmed by hand"
            else:
                group_age = f"group created {group_created_at:%Y-%m-%d}"
            linked_group_ids.add(group_id)

            if dry_run:
                self.stdout.write(
                    f"{tenant.org_name} (tenant {tenant.id}, created {tenant.created_at:%Y-%m-%d}): "
                    f"would set keycloak_group_id={group_id} ({group_age})"
                )
                backfilled += 1
                continue

            tenant.keycloak_group_id = group_id
            tenant.save(update_fields=["keycloak_group_id"])
            backfilled += 1
            self.stdout.write(f"{tenant.org_name}: set keycloak_group_id={group_id} ({group_age})")

        for tenant_id in sorted(confirmed - used_confirmations):
            self.stdout.write(
                self.style.WARNING(
                    f"--confirm {tenant_id}: no unlinked tenant with that id waits for a confirmation, nothing done"
                )
            )

        self.stdout.write(
            f"tenant keycloak_group_id backfill{' (dry run)' if dry_run else ''}: "
            f"{backfilled} set, {kept} already set, "
            f"{unmatched} with no matching group, several matching groups or a group already linked, "
            f"{newer} with a group created after the tenant, "
            f"{unconfirmed} with no record of the group's creation waiting for --confirm"
        )

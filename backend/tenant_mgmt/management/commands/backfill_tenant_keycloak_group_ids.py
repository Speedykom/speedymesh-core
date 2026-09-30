import logging

from django.core.management.base import BaseCommand

from tenant_mgmt.models import SovereignTenant
from utils.keycloak_auth import get_all_orgs

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = (
        "Backfill SovereignTenant.keycloak_group_id for tenants provisioned before "
        "SPEED-474 added the link. Approval authority is scoped by that id; until it "
        "is set, the approval views fall back to matching the tenant's org_name "
        "against the caller's Keycloak group names, which breaks on a rename. The "
        "match here is org_name against the top-level organization groups; a tenant "
        "whose group was renamed has no match and is reported. Idempotent, safe to "
        "run repeatedly: a tenant that already carries an id is left alone."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Report what would be set without writing to the database.",
        )

    def handle(self, *args, **options):
        dry_run = options["dry_run"]
        group_ids_by_name = {org.get("name"): org.get("id") for org in get_all_orgs() if org.get("name")}

        backfilled = kept = unmatched = 0
        for tenant in SovereignTenant.objects.all():
            if tenant.keycloak_group_id:
                kept += 1
                continue

            group_id = group_ids_by_name.get(tenant.org_name)
            if not group_id:
                unmatched += 1
                self.stdout.write(
                    self.style.WARNING(f"{tenant.org_name}: no Keycloak organization group with that name, left unset")
                )
                continue

            if dry_run:
                self.stdout.write(f"{tenant.org_name}: would set keycloak_group_id={group_id}")
                backfilled += 1
                continue

            tenant.keycloak_group_id = group_id
            tenant.save(update_fields=["keycloak_group_id"])
            backfilled += 1
            self.stdout.write(f"{tenant.org_name}: set keycloak_group_id={group_id}")

        self.stdout.write(
            f"tenant keycloak_group_id backfill{' (dry run)' if dry_run else ''}: "
            f"{backfilled} set, {kept} already set, {unmatched} with no matching group"
        )

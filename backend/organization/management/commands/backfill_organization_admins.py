import logging

from django.core.management.base import BaseCommand

from organization.views import _record_organization_admin
from utils.keycloak_auth import get_all_orgs, get_keycloak_admin, get_recorded_organization_admin_id

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = (
        "Record the organization_admin attribute on organizations created before "
        "SPEED-995 introduced it. may_create_team_in_org reads that attribute and "
        "nothing else, so on an existing environment every organization admin is "
        "denied team creation until their organization carries it.\n\n"
        "Only organizations without the attribute are touched, and only when "
        "exactly one member holds the organization_admin realm role and belongs "
        "to no other organization: that member is recorded. Anything else is "
        "reported and left alone, because the role is global to the user and a "
        "member may administer a different organization; reassign the admin "
        "explicitly in that case. Idempotent, safe to run on every backend start."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Report what would be recorded without writing to Keycloak.",
        )

    def handle(self, *args, **options):
        dry_run = options["dry_run"]
        keycloak_admin = get_keycloak_admin()
        role_holders = {member["id"] for member in keycloak_admin.get_realm_role_members("organization_admin")}
        # get_all_orgs leaves out the Governance Group, a top-level group that is
        # not an organization and must never be handed an admin.
        organizations = get_all_orgs()
        organization_names = {organization.get("name") for organization in organizations}

        recorded = skipped = ambiguous = failed = 0
        for brief in organizations:
            organization = keycloak_admin.get_group(brief["id"])
            if get_recorded_organization_admin_id(organization):
                skipped += 1
                continue
            members = keycloak_admin.get_group_members(organization["id"]) or []
            admins = [member for member in members if member["id"] in role_holders]
            if len(admins) != 1:
                ambiguous += 1
                self.stdout.write(
                    self.style.WARNING(
                        f"{organization.get('name')}: {len(admins)} members hold organization_admin, "
                        "not recorded; reassign the admin explicitly"
                    )
                )
                continue
            admin = admins[0]
            elsewhere = _other_organizations(keycloak_admin, admin, organization, organization_names)
            if elsewhere:
                ambiguous += 1
                self.stdout.write(
                    self.style.WARNING(
                        f"{organization.get('name')}: {admin.get('username')} also belongs to "
                        f"{', '.join(elsewhere)}, not recorded; reassign the admin explicitly"
                    )
                )
                continue
            if dry_run:
                self.stdout.write(f"{organization.get('name')}: would record {admin.get('username')}")
                recorded += 1
                continue
            if _record_organization_admin(keycloak_admin, organization["id"], admin["id"]):
                recorded += 1
                self.stdout.write(f"{organization.get('name')}: recorded {admin.get('username')}")
            else:
                failed += 1
                self.stdout.write(self.style.ERROR(f"{organization.get('name')}: recording failed, see log"))

        self.stdout.write(
            f"organization_admin backfill{' (dry run)' if dry_run else ''}: "
            f"{recorded} recorded, {skipped} already recorded, {ambiguous} left for manual reassignment, {failed} failed"
        )


def _other_organizations(keycloak_admin, user, organization, organization_names):
    """Names of the other organizations ``user`` belongs to, from the top
    level of each group path Keycloak reports for the user (a team path is
    ``/Organization/Team``). The realm role is global, so a holder sitting in
    several organizations may administer any of them and membership alone
    cannot say which one is theirs."""
    names = set()
    for group in keycloak_admin.get_user_groups(user["id"]) or []:
        top_level = (group.get("path") or "").split("/")[1:2]
        if top_level and top_level[0] in organization_names and top_level[0] != organization.get("name"):
            names.add(top_level[0])
    return sorted(names)

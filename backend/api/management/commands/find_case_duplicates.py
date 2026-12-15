"""List names that exist in more than one case. Read only; exits 1 if it finds any."""

from collections import defaultdict

from django.core.management.base import BaseCommand

from connection.models import Connection
from data_contract.models import DataContract
from data_product.models import DataProduct
from pipeline.models import Pipeline
from tag.models import Tag
from tenant_mgmt.models import SovereignTenant
from utils.keycloak_auth import GOVERNANCE_GROUP, get_keycloak_admin


def duplicates(rows):
    """The groups of rows whose names differ only by case."""
    groups = defaultdict(list)
    for scope, name in rows:
        groups[(scope, str(name or "").strip().casefold())].append(name)
    return {key: names for key, names in groups.items() if len(names) > 1}


class Command(BaseCommand):
    help = "List organization, team, tag, pipeline, product, contract, connection and tenant names duplicated by case."

    def add_arguments(self, parser):
        parser.add_argument("--skip-keycloak", action="store_true", help="Only check the database.")

    def handle(self, *args, **options):
        checks = {
            "tag": [(None, n) for n in Tag.objects.values_list("name", flat=True)],
            "data product": [(None, n) for n in DataProduct.objects.values_list("name", flat=True)],
            "data contract": [(None, n) for n in DataContract.objects.values_list("name", flat=True)],
            "sovereign tenant": [(None, n) for n in SovereignTenant.objects.values_list("org_name", flat=True)],
            "pipeline": [(f"owner {o}", n) for o, n in Pipeline.objects.values_list("owner_id", "name")],
            "data source": [
                (f"team {t}" if s == Connection.SCOPE_TEAM else f"owner {o}", n)
                for s, t, o, n in Connection.objects.values_list("scope", "team_id", "owner_id", "name")
            ],
        }
        if not options["skip_keycloak"]:
            organizations = get_keycloak_admin().get_groups() or []
            checks["organization"] = [(None, g.get("name")) for g in organizations]
            checks["team"] = [
                (f"organization {org.get('name')}", team.get("name"))
                for org in organizations
                if org.get("name") != GOVERNANCE_GROUP
                for team in org.get("subGroups") or []
            ]

        found = 0
        for what, rows in checks.items():
            for (scope, _), names in sorted(duplicates(rows).items(), key=lambda item: str(item[0])):
                found += 1
                where = f" ({scope})" if scope else ""
                self.stdout.write(f"{what}{where}: {', '.join(sorted(names))}")
        if found:
            self.stdout.write(self.style.WARNING(f"{found} name(s) exist in more than one case: rename or merge them."))
            raise SystemExit(1)
        self.stdout.write(self.style.SUCCESS("No names are duplicated by case."))

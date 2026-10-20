"""Give the dataspace manager role to the organization admin of every organization that has joined (SPEED-1445).

The role is given automatically when an organization is provisioned as a sovereign tenant. This is for the tenants
that joined before that, and for any grant that could not be made then. It changes nobody who already holds the role,
so it is safe to run again.
"""

from django.core.management.base import BaseCommand

from tenant_mgmt.decider import (
    ALREADY_HELD,
    DECIDER_ACTOR_ID,
    GRANTED,
    give_organization_admin_the_manager_role,
)
from tenant_mgmt.models import SovereignTenant
from utils.keycloak_auth import get_keycloak_admin


class Command(BaseCommand):
    help = "Give the dataspace manager role to the recorded organization admin of every provisioned tenant."

    def handle(self, *args, **options):
        admin = get_keycloak_admin()
        counts = {}
        tenants = SovereignTenant.objects.filter(provisioning_status=SovereignTenant.PROVISIONING_ACTIVE)
        for tenant in tenants.order_by("created_at"):
            outcome = give_organization_admin_the_manager_role(tenant, actor_id=DECIDER_ACTOR_ID, admin=admin)
            counts[outcome] = counts.get(outcome, 0) + 1
            if outcome not in (GRANTED, ALREADY_HELD):
                self.stdout.write(f"{tenant.org_name}: {outcome}")
        summary = ", ".join(f"{count} {outcome}" for outcome, count in sorted(counts.items())) or "no tenants"
        self.stdout.write(self.style.SUCCESS(f"Dataspace manager role: {summary}."))

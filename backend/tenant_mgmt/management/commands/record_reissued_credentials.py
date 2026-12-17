"""Record the credentials the new issuer has re-issued, during a move from one issuer to another (SPEED-1850).

While a deployment moves to a new issuer, members are re-issued their credential by the new issuer, but SpeedyMesh still
points at the old credential. Suspend and Remove then reach the old issuer only while it is set as the previous issuer.
This command asks the current issuer, for every member whose credential is still recorded at another issuer, whether
it has issued them one, and records it when it has. It then lists who is still on the old issuer: the previous issuer
settings may be emptied only once it lists nobody .

A member still waiting for a credential it requested from the old issuer counts as on the old issuer too: once the
previous settings are emptied, its credential could no longer be found, so it could never be revoked.
"""

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from tenant_mgmt import edc_client
from tenant_mgmt.models import SovereignTenant


class Command(BaseCommand):
    help = "Record the credentials re-issued by the current issuer, and list the members still on the previous one."

    def handle(self, *args, **options):
        current = settings.ISSUERSERVICE_BASE_URL
        members = (
            SovereignTenant.objects.filter(vc_status__in=[SovereignTenant.VC_ISSUED, SovereignTenant.VC_PENDING])
            .exclude(did="")
            .order_by("org_name")
        )
        recorded, remaining, waiting = [], [], []
        for tenant in members:
            if tenant.vc_status == SovereignTenant.VC_PENDING:
                # Requested from the old issuer (or before issuers were recorded): it is settled there, not here.
                if not edc_client.is_current_issuer(tenant.credential_issuer_url):
                    waiting.append(tenant.org_name)
                continue
            if edc_client.is_current_issuer(tenant.credential_issuer_url) and tenant.credential_resource_id:
                continue
            try:
                resource_id = edc_client.find_credential_resource_id(tenant.did, current)
            except edc_client.EdcClientError as exc:
                raise CommandError(f"The current issuer could not be asked about {tenant.org_name}: {exc}") from exc
            if not resource_id:
                remaining.append(tenant.org_name)
                continue
            tenant.credential_resource_id = resource_id
            tenant.credential_issuer_url = current
            tenant.save(update_fields=["credential_resource_id", "credential_issuer_url", "updated_at"])
            recorded.append(tenant.org_name)

        for name in recorded:
            self.stdout.write(f"recorded: {name} now holds a credential from {current}")
        if waiting:
            raise CommandError(
                f"{len(waiting)} member(s) are still waiting for a credential from the previous issuer: "
                f"{', '.join(waiting)}. Keep the BACKEND_ISSUERSERVICE_PREVIOUS_* settings until they have joined "
                "(settle_pending_tenants), then run this again."
                + (f" Also not re-issued by {current} yet: {', '.join(remaining)}." if remaining else "")
            )
        if remaining:
            raise CommandError(
                f"{len(remaining)} member(s) have no credential from {current} yet: {', '.join(remaining)}. "
                "Keep the BACKEND_ISSUERSERVICE_PREVIOUS_* settings until they are re-issued, then run this again."
            )
        self.stdout.write(
            f"Every member holds a credential from {current}. The BACKEND_ISSUERSERVICE_PREVIOUS_* settings may be emptied."
        )

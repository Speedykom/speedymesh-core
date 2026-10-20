import logging

from django.core.management.base import BaseCommand, CommandError
from django.utils.timezone import now

from tenant_mgmt import edc_client
from tenant_mgmt.decider import DECIDER_ACTOR_ID, give_organization_admin_the_manager_role
from tenant_mgmt.models import SovereignTenant
from utils.audit_logger import audit_logger

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    """Command-line tenant provisioning, per Phase 1 of the sovereign tenant
    infrastructure plan"""

    help = "Provisions a sovereign tenant (DID + Verifiable Credential) for an organization."

    def add_arguments(self, parser):
        parser.add_argument("org_name", type=str, help="The organization name to provision.")

    def handle(self, *args, **options):
        org_name = options["org_name"].strip()
        if not org_name:
            raise CommandError("org_name must not be empty.")
        if SovereignTenant.objects.filter(org_name=org_name).exists():
            raise CommandError(f"A tenant with org_name '{org_name}' already exists.")

        tenant = SovereignTenant.objects.create(
            org_name=org_name,
            provisioning_status=SovereignTenant.PROVISIONING_PROVISIONING,
        )

        try:
            result = edc_client.provision_tenant(str(tenant.id), org_name, claims={"name": org_name})
        except edc_client.EdcClientError as exc:
            tenant.provisioning_status = SovereignTenant.PROVISIONING_FAILED
            tenant.save(update_fields=["provisioning_status"])
            audit_logger.log_event(
                event_type="SOVEREIGN_TENANT_PROVISIONING_FAILED",
                resource_type="sovereign_tenant",
                resource_id=tenant.id,
                metadata={"org_name": org_name},
            )
            raise CommandError(f"Failed to provision tenant identity: {exc}") from exc

        tenant.did = result["did"]
        tenant.identity_hub_participant_id = result["participantContextId"]
        tenant.vc_status = SovereignTenant.VC_PENDING
        tenant.provisioning_status = SovereignTenant.PROVISIONING_ACTIVE
        tenant.provisioned_at = now()
        tenant.metadata = {
            **tenant.metadata,
            "identity_hub_api_key": result["apiKey"],
            "credential_status_url": result["credentialStatusUrl"],
        }
        tenant.save()

        audit_logger.log_event(
            event_type="SOVEREIGN_TENANT_PROVISIONED",
            resource_type="sovereign_tenant",
            resource_id=tenant.id,
            metadata={"org_name": org_name, "did": tenant.did},
        )

        outcome = give_organization_admin_the_manager_role(tenant, actor_id=DECIDER_ACTOR_ID)

        self.stdout.write(self.style.SUCCESS(f"Provisioned tenant '{org_name}' (id={tenant.id}, did={tenant.did})"))
        self.stdout.write(f"Dataspace manager role for the organization admin: {outcome}")

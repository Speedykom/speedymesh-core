import logging

from django.core.management.base import BaseCommand, CommandError
from django.utils.timezone import now

from tenant_mgmt import credential_settlement, edc_client
from tenant_mgmt.decider import DECIDER_ACTOR_ID
from tenant_mgmt.models import SovereignTenant
from tenant_mgmt.organization_link import OrganizationLinkError, create_tenant, organization_group_for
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
        if SovereignTenant.objects.filter(org_name__iexact=org_name).exists():
            raise CommandError(f"A tenant with org_name '{org_name}' already exists.")

        try:
            group_id, org_name, link_error = organization_group_for(org_name)
            tenant = create_tenant(
                org_name, group_id, link_error, provisioning_status=SovereignTenant.PROVISIONING_PROVISIONING
            )
        except OrganizationLinkError as exc:
            raise CommandError(str(exc)) from exc

        try:
            result = edc_client.provision_tenant(str(tenant.id), org_name, claims={"name": org_name})
        except edc_client.EdcClientError as exc:
            tenant.provisioning_status = SovereignTenant.PROVISIONING_FAILED
            tenant.save(update_fields=["provisioning_status"])
            audit_logger.log_event(
                event_type="SOVEREIGN_TENANT_PROVISIONING_FAILED",
                resource_type="sovereign_tenant",
                resource_id=tenant.id,
                user_id=DECIDER_ACTOR_ID,  # a command has no signed-in user; keeps the row
                metadata={"org_name": org_name},
            )
            raise CommandError(f"Failed to provision tenant identity: {exc}") from exc

        tenant.did = result["did"]
        tenant.identity_hub_participant_id = result["participantContextId"]
        tenant.vc_status = SovereignTenant.VC_PENDING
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
            user_id=DECIDER_ACTOR_ID,  # a command has no signed-in user; keeps the row
            metadata={"org_name": org_name, "did": tenant.did},
        )

        self.stdout.write(
            f"Provisioned tenant '{org_name}' (id={tenant.id}, did={tenant.did}); waiting for its credential."
        )
        if link_error:
            self.stdout.write(self.style.WARNING(f"Not linked to an organization: {link_error} Link it by hand."))
        else:
            self.stdout.write(f"Linked to the organization's Keycloak group {group_id}")
        # The organization is active only once its membership credential is issued (SPEED-1829). A command has no
        # background thread that outlives it, so it waits here, with the same time limit.
        tenant = credential_settlement.wait_for_credential(tenant.id)
        if tenant is None or tenant.provisioning_status != SovereignTenant.PROVISIONING_ACTIVE:
            reason = tenant.metadata.get("provisioning_error", "") if tenant else "tenant was removed"
            raise CommandError(f"Tenant '{org_name}' is not active: {reason}")
        self.stdout.write(self.style.SUCCESS(f"Tenant '{org_name}' is active (credential issued)."))

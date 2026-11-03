import logging

from django.shortcuts import get_object_or_404
from django.utils.timezone import now
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from utils.audit_logger import audit_logger
from utils.keycloak_auth import get_current_user

from . import edc_client
from .decider import give_organization_admin_the_manager_role
from .models import SovereignTenant
from .serializers import SovereignTenantSerializer

logger = logging.getLogger(__name__)


# Why the identity service refused, kept on the tenant so the screen can show it. Capped so a verbose upstream
# error cannot bloat the row.
PROVISIONING_ERROR_KEY = "provisioning_error"
PROVISIONING_ERROR_MAX_LENGTH = 500


def _run_identity_setup(tenant, request, retry=False):
    """Runs the identity setup for a tenant already marked ``provisioning``, the one path both adding an
    organization and retrying a failed one go through, so a retry ends exactly as adding does.

    Returns None on success, or the 502 response after marking the tenant ``failed`` with its reason."""
    org_name = tenant.org_name
    try:
        result = edc_client.provision_tenant(str(tenant.id), org_name, claims={"name": org_name})
    except edc_client.EdcClientError as exc:
        logger.exception("Failed to provision tenant %s in IdentityHub", tenant.id)
        reason = str(exc)[:PROVISIONING_ERROR_MAX_LENGTH]
        tenant.provisioning_status = SovereignTenant.PROVISIONING_FAILED
        tenant.metadata = {**tenant.metadata, PROVISIONING_ERROR_KEY: reason}
        tenant.save(update_fields=["provisioning_status", "metadata"])
        audit_logger.log_event(
            event_type="SOVEREIGN_TENANT_PROVISIONING_FAILED",
            resource_type="sovereign_tenant",
            resource_id=tenant.id,
            request=request,
            metadata={"org_name": org_name, "reason": reason, "retry": retry},
        )
        return Response(
            {"error": "Failed to provision tenant identity."},
            status=status.HTTP_502_BAD_GATEWAY,
        )

    tenant.did = result["did"]
    tenant.identity_hub_participant_id = result["participantContextId"]
    tenant.vc_status = SovereignTenant.VC_PENDING
    tenant.provisioning_status = SovereignTenant.PROVISIONING_ACTIVE
    tenant.provisioned_at = now()
    tenant.metadata = {
        **{k: v for k, v in tenant.metadata.items() if k != PROVISIONING_ERROR_KEY},
        "identity_hub_api_key": result["apiKey"],
        "credential_status_url": result["credentialStatusUrl"],
    }
    tenant.save()

    audit_logger.log_event(
        event_type="SOVEREIGN_TENANT_PROVISIONED",
        resource_type="sovereign_tenant",
        resource_id=tenant.id,
        request=request,
        metadata={"org_name": org_name, "did": tenant.did, "retry": retry},
    )

    # The organization has joined the dataspace: its admin becomes its decider. Provisioning has already
    # succeeded, so a failure here is logged and the grant can be repeated with the backfill command.
    give_organization_admin_the_manager_role(tenant, request=request)
    return None


class IsSuperAdmin(permissions.BasePermission):
    """Only host administrators may manage sovereign tenants."""

    def has_permission(self, request, view):
        try:
            current_user = get_current_user(request)
            return "super_admin" in current_user.get("roles", [])
        except Exception as e:
            logger.error(f"Permission check failed: {e}")
            return False


class SovereignTenantViewSet(viewsets.ViewSet):
    # KeycloakMiddleware reads this off view_func.cls before DRF ever runs, and
    # treats a missing attribute as a denial (core/middleware.py) - so without
    # it every method here answered 403, for a super admin as much as anyone,
    # and IsSuperAdmin below never executed.
    #
    # The organization:* scopes are the right ones to reuse: a sovereign tenant
    # IS the organization's identity, and Organization Management is the one
    # permission in keycloak/realm/realm.json granted to super_admin_policy
    # alone. The middleware keys only on the HTTP method, so the POST actions
    # (create, refresh-status, suspend) necessarily share one scope; all three
    # are super-admin-only either way, and IsSuperAdmin is the second gate.
    keycloak_scopes = {
        "GET": "organization:read",
        "POST": "organization:add",
        "DELETE": "organization:remove",
    }
    permission_classes = [IsSuperAdmin]

    def list(self, request):
        tenants = SovereignTenant.objects.all()
        return Response(SovereignTenantSerializer(tenants, many=True).data)

    def retrieve(self, request, pk=None):
        tenant = get_object_or_404(SovereignTenant, pk=pk)
        return Response(SovereignTenantSerializer(tenant).data)

    def create(self, request):
        org_name = (request.data.get("org_name") or "").strip()
        if not org_name:
            return Response({"error": "org_name is required"}, status=status.HTTP_400_BAD_REQUEST)
        if SovereignTenant.objects.filter(org_name=org_name).exists():
            return Response(
                {"error": "A tenant with this org_name already exists"},
                status=status.HTTP_409_CONFLICT,
            )

        tenant = SovereignTenant.objects.create(
            org_name=org_name,
            provisioning_status=SovereignTenant.PROVISIONING_PROVISIONING,
        )

        failure = _run_identity_setup(tenant, request)
        if failure is not None:
            return failure

        return Response(SovereignTenantSerializer(tenant).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def retry(self, request, pk=None):
        """Runs the identity setup again on a failed organization, on the same record."""
        get_object_or_404(SovereignTenant, pk=pk)
        # Claim the record with one conditional UPDATE: only the request that flips failed -> provisioning
        # gets a row back, so two retries at once cannot both reach the identity service and mint two
        # identities. The loser (and a retry on a tenant that is not failed) is refused.
        claimed = SovereignTenant.objects.filter(pk=pk, provisioning_status=SovereignTenant.PROVISIONING_FAILED).update(
            provisioning_status=SovereignTenant.PROVISIONING_PROVISIONING
        )
        if not claimed:
            return Response(
                {"error": "Only a failed organization that is not already being retried can be retried."},
                status=status.HTTP_409_CONFLICT,
            )

        tenant = SovereignTenant.objects.get(pk=pk)
        failure = _run_identity_setup(tenant, request, retry=True)
        if failure is not None:
            return failure
        return Response(SovereignTenantSerializer(tenant).data)

    @action(detail=True, methods=["post"], url_path="refresh-status")
    def refresh_status(self, request, pk=None):
        """Polls IdentityHub for the latest Verifiable Credential issuance status."""
        tenant = get_object_or_404(SovereignTenant, pk=pk)
        status_url = tenant.metadata.get("credential_status_url")
        api_key = tenant.metadata.get("identity_hub_api_key")
        if not status_url or not api_key:
            return Response(
                {"error": "Tenant has no pending credential request."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            result = edc_client.get_credential_status(status_url, api_key)
        except edc_client.EdcClientError:
            logger.exception("Failed to fetch credential status for tenant %s", tenant.id)
            return Response(
                {"error": "Failed to fetch credential status."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        if result.get("status") == "ISSUED" and tenant.vc_status != SovereignTenant.VC_ISSUED:
            tenant.vc_status = SovereignTenant.VC_ISSUED
            try:
                resource_id = edc_client.find_credential_resource_id(tenant.did)
                if resource_id:
                    tenant.credential_resource_id = resource_id
            except edc_client.EdcClientError:
                logger.exception("Failed to look up credential resource id for tenant %s", tenant.id)
            tenant.save(update_fields=["vc_status", "credential_resource_id"])

        return Response(SovereignTenantSerializer(tenant).data)

    @action(detail=True, methods=["post"])
    def suspend(self, request, pk=None):
        """Suspends a tenant by revoking its Verifiable Credential. There is no
        reversible resume in v1 -- see plan decision 1."""
        tenant = get_object_or_404(SovereignTenant, pk=pk)
        if not tenant.credential_resource_id:
            return Response(
                {"error": "Tenant has no issued credential to suspend."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            edc_client.revoke_credential(tenant.credential_resource_id)
        except edc_client.EdcClientError:
            logger.exception("Failed to revoke credential for tenant %s", tenant.id)
            return Response({"error": "Failed to suspend tenant."}, status=status.HTTP_502_BAD_GATEWAY)

        tenant.vc_status = SovereignTenant.VC_SUSPENDED
        tenant.provisioning_status = SovereignTenant.PROVISIONING_SUSPENDED
        tenant.suspended_at = now()
        tenant.save(update_fields=["vc_status", "provisioning_status", "suspended_at"])

        audit_logger.log_event(
            event_type="SOVEREIGN_TENANT_SUSPENDED",
            resource_type="sovereign_tenant",
            resource_id=tenant.id,
            request=request,
            metadata={"org_name": tenant.org_name},
        )

        return Response(SovereignTenantSerializer(tenant).data)

    def destroy(self, request, pk=None):
        """Removes a tenant from the platform. If it still has an issued
        credential, it is revoked first so access is denied immediately,
        then the tenant record itself is deleted."""
        tenant = get_object_or_404(SovereignTenant, pk=pk)
        org_name = tenant.org_name

        if tenant.credential_resource_id and tenant.vc_status != SovereignTenant.VC_SUSPENDED:
            try:
                edc_client.revoke_credential(tenant.credential_resource_id)
            except edc_client.EdcClientError:
                logger.exception("Failed to revoke credential for tenant %s during removal", tenant.id)
                return Response(
                    {"error": "Failed to revoke tenant credential; tenant was not removed."},
                    status=status.HTTP_502_BAD_GATEWAY,
                )

        tenant.delete()

        audit_logger.log_event(
            event_type="SOVEREIGN_TENANT_REMOVED",
            resource_type="sovereign_tenant",
            resource_id=pk,
            request=request,
            metadata={"org_name": org_name},
        )

        return Response(status=status.HTTP_204_NO_CONTENT)

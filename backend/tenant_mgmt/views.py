import logging

from django.conf import settings
from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from django.utils.timezone import now
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from utils.audit_logger import audit_logger
from utils.keycloak_auth import get_current_user

from . import credential_settlement, dids, edc_client
from .models import SovereignTenant
from .organization_link import (
    OrganizationAlreadyInDataspace,
    OrganizationsUnreadable,
    create_tenant,
    organization_group_for,
)
from .serializers import SovereignTenantSerializer

logger = logging.getLogger(__name__)


# Why the identity service refused, kept on the tenant so the screen can show it (the same key the credential
# settlement writes). Capped so a verbose upstream error cannot bloat the row.
PROVISIONING_ERROR_KEY = credential_settlement.PROVISIONING_ERROR_KEY
PROVISIONING_ERROR_MAX_LENGTH = 500
# Set when IdentityHub made the participant under another DID than the one asked for. The participant stays there
# and the bridge answers CONFLICT to a second request for the same organization, so a retry cannot succeed.
PARTICIPANT_LEFT_BEHIND_KEY = "identity_hub_participant_left_behind"
PARTICIPANT_LEFT_BEHIND_ERROR = (
    "IdentityHub already holds a participant for this organization under a different DID, and it refuses a second "
    "one, so this cannot be retried. Remove the organization and add it again once IdentityHub honours the DID."
)


def _fail_identity_setup(tenant, request, error, retry, participant_left_behind=False):
    """Marks the tenant ``failed`` with its reason and returns the 502 response."""
    reason = error[:PROVISIONING_ERROR_MAX_LENGTH]
    tenant.provisioning_status = SovereignTenant.PROVISIONING_FAILED
    tenant.metadata = {**tenant.metadata, PROVISIONING_ERROR_KEY: reason}
    if participant_left_behind:
        tenant.metadata[PARTICIPANT_LEFT_BEHIND_KEY] = True
    tenant.save(update_fields=["provisioning_status", "metadata"])
    audit_logger.log_event(
        event_type="SOVEREIGN_TENANT_PROVISIONING_FAILED",
        resource_type="sovereign_tenant",
        resource_id=tenant.id,
        request=request,
        metadata={"org_name": tenant.org_name, "reason": reason, "retry": retry},
    )
    return Response(
        {"error": "Failed to provision tenant identity."},
        status=status.HTTP_502_BAD_GATEWAY,
    )


UNRESOLVED_CREDENTIAL_ERROR = (
    "This organization's credential is issued, but its issuer has not said which credential it is yet, so it cannot "
    "be revoked. Try again in a moment; if it persists, check that its issuer ({issuer}) is reachable."
)


def _resolve_credential(tenant):
    """An issued credential not found at its issuer yet is looked up once more before it has to be revoked."""
    if credential_settlement.is_unresolved(tenant):
        return credential_settlement.settle(tenant.id) or tenant
    return tenant


def _unresolved_response(tenant, suffix=""):
    issuer = tenant.credential_issuer_url or edc_client.issuer_for("").base_url
    return Response(
        {"error": UNRESOLVED_CREDENTIAL_ERROR.format(issuer=issuer) + suffix},
        status=status.HTTP_502_BAD_GATEWAY,
    )


def _issuer_not_configured(exc):
    """Said to the operator when a credential's issuer is neither the current nor the previous one (SPEED-1850)."""
    return (
        f"This organization's credential was issued by {exc.issuer_url}, which this deployment is no longer set up to "
        "reach. Set it as the previous issuer (BACKEND_ISSUERSERVICE_PREVIOUS_*) until its credentials are revoked, "
        "or ask that issuer to revoke the credential."
    )


def _refuse_retry_participant_left_behind():
    return Response({"error": PARTICIPANT_LEFT_BEHIND_ERROR}, status=status.HTTP_409_CONFLICT)


def _resume_credential_wait(tenant, request):
    """A failed organization that already has its identity (its credential timed out or was rejected) is not
    provisioned again: the participant exists, and asking the Identity Hub for it a second time would fail or mint a
    second identity. It waits for its existing credential request again, with a fresh time limit."""
    tenant.provisioning_status = SovereignTenant.PROVISIONING_PROVISIONING
    tenant.vc_status = SovereignTenant.VC_PENDING
    tenant.provisioned_at = now()
    tenant.metadata = {k: v for k, v in tenant.metadata.items() if k != PROVISIONING_ERROR_KEY}
    tenant.save(update_fields=["provisioning_status", "vc_status", "provisioned_at", "metadata", "updated_at"])
    audit_logger.log_event(
        event_type="SOVEREIGN_TENANT_PROVISIONED",
        resource_type="sovereign_tenant",
        resource_id=tenant.id,
        request=request,
        metadata={"org_name": tenant.org_name, "did": tenant.did, "retry": True, "identity_reused": True},
    )
    credential_settlement.watch(tenant)


def _run_identity_setup(tenant, request, retry=False):
    """Runs the identity setup for a tenant already marked ``provisioning``, the one path both adding an
    organization and retrying a failed one go through, so a retry ends exactly as adding does.

    A retry on an organization that already has its identity does not provision it again (see
    ``_resume_credential_wait``).

    Returns None on success, or the 502 response after marking the tenant ``failed`` with its reason."""
    org_name = tenant.org_name
    if (
        retry
        and tenant.did
        and tenant.metadata.get("credential_status_url")
        and tenant.metadata.get("identity_hub_api_key")
    ):
        _resume_credential_wait(tenant, request)
        return None
    # With public DIDs on, the host names the DID; otherwise IdentityHub makes it from its own template.
    wanted_did = dids.requested_did(org_name, tenant.id, tenant.did_domain) if dids.public_dids_enabled() else None
    try:
        result = edc_client.provision_tenant(str(tenant.id), org_name, claims={"name": org_name}, did=wanted_did)
    except edc_client.EdcClientError as exc:
        logger.exception("Failed to provision tenant %s in IdentityHub", tenant.id)
        return _fail_identity_setup(tenant, request, str(exc), retry)

    if wanted_did and result["did"] != wanted_did:
        # IdentityHub did not honour the requested DID, so the public endpoint would never serve this tenant:
        # failing it shows the super admin the reason instead of leaving a member no partner can resolve.
        logger.error("Tenant %s asked for %s but IdentityHub made %s", tenant.id, wanted_did, result["did"])
        return _fail_identity_setup(
            tenant,
            request,
            f"IdentityHub made {result['did']} instead of the requested {wanted_did}. {PARTICIPANT_LEFT_BEHIND_ERROR}",
            retry,
            participant_left_behind=True,
        )

    tenant.did = result["did"]
    tenant.identity_hub_participant_id = result["participantContextId"]
    # The DID exists but the organization is not active until its membership credential is issued (SPEED-1829):
    # it stays ``provisioning`` with a ``pending`` credential until ``credential_settlement`` moves it on.
    tenant.vc_status = SovereignTenant.VC_PENDING
    tenant.provisioned_at = now()
    # IdentityHub requests the credential from the issuer the deployment names now (the same setting). Recorded here,
    # so the credential is looked up and revoked there even if the deployment moves to another issuer before it is
    # issued (SPEED-1850).
    tenant.credential_issuer_url = settings.ISSUERSERVICE_BASE_URL
    tenant.metadata = {
        **{k: v for k, v in tenant.metadata.items() if k != PROVISIONING_ERROR_KEY},
        "identity_hub_api_key": result["apiKey"],
        "credential_status_url": result["credentialStatusUrl"],
    }
    try:
        with transaction.atomic():
            tenant.save()
    except IntegrityError:
        # Another tenant holds this DID (the unique index): the public endpoint could serve only one of them.
        logger.exception("Tenant %s was given the DID %s that another tenant has", tenant.id, result["did"])
        return _fail_identity_setup(
            tenant,
            request,
            f"Another organization already has the DID {result['did']}. {PARTICIPANT_LEFT_BEHIND_ERROR}",
            retry,
            participant_left_behind=True,
        )

    audit_logger.log_event(
        event_type="SOVEREIGN_TENANT_PROVISIONED",
        resource_type="sovereign_tenant",
        resource_id=tenant.id,
        request=request,
        metadata={"org_name": org_name, "did": tenant.did, "did_tier": tenant.did_tier, "retry": retry},
    )

    # The credential is checked in the background; the organization turns active, and its admin becomes its
    # decider, once it is issued, or failed with the reason once the time limit passes.
    credential_settlement.watch(tenant)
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
        if SovereignTenant.objects.filter(org_name__iexact=org_name).exists():
            return Response(
                {"error": "A tenant with this org_name already exists"},
                status=status.HTTP_409_CONFLICT,
            )
        # The domain the organization controls and points at the host; none puts it on the fallback tier.
        try:
            did_domain = dids.normalize_did_domain(request.data.get("did_domain"))
        except dids.InvalidDidDomain as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        if did_domain and SovereignTenant.objects.filter(did_domain=did_domain).exists():
            return Response(
                {"error": "A tenant already uses this did_domain"},
                status=status.HTTP_409_CONFLICT,
            )
        if did_domain and not dids.public_dids_enabled():
            return Response(
                {"error": "This deployment does not serve public DIDs, so did_domain cannot be used"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if did_domain and dids.is_operator_did(dids.requested_did(org_name, None, did_domain)):
            return Response(
                {"error": "This did_domain names the host's own DID, which the host keeps for itself"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Read the organization's group id once, now that the super admin has just picked it, and before anything
        # is created: a failed add keeps it for the retry, so the name is never read again (SPEED-1592).
        try:
            group_id, org_name, link_error = organization_group_for(org_name)
            tenant = create_tenant(
                org_name,
                group_id,
                link_error,
                provisioning_status=SovereignTenant.PROVISIONING_PROVISIONING,
                did_domain=did_domain,
                did_tier=SovereignTenant.DID_TIER_OWN_DOMAIN if did_domain else SovereignTenant.DID_TIER_FALLBACK,
            )
        except OrganizationsUnreadable as exc:
            return Response({"error": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
        except OrganizationAlreadyInDataspace as exc:
            return Response({"error": str(exc)}, status=status.HTTP_409_CONFLICT)

        failure = _run_identity_setup(tenant, request)
        if failure is not None:
            return failure

        return Response(SovereignTenantSerializer(tenant).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def retry(self, request, pk=None):
        """Runs the identity setup again on a failed organization, on the same record."""
        tenant = get_object_or_404(SovereignTenant, pk=pk)
        if tenant.metadata.get(PARTICIPANT_LEFT_BEHIND_KEY):
            # The bridge would answer CONFLICT: the participant from the first attempt is still in IdentityHub.
            return _refuse_retry_participant_left_behind()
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
        if tenant.metadata.get(PARTICIPANT_LEFT_BEHIND_KEY):
            # An attempt that was still running when the check above was made failed with a participant left
            # behind: give the record back as failed and refuse, instead of asking the bridge for a CONFLICT.
            SovereignTenant.objects.filter(pk=pk).update(provisioning_status=SovereignTenant.PROVISIONING_FAILED)
            return _refuse_retry_participant_left_behind()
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

        tenant = credential_settlement.settle(tenant.id, request=request)
        if tenant is None:
            return Response(status=status.HTTP_404_NOT_FOUND)

        return Response(SovereignTenantSerializer(tenant).data)

    @action(detail=True, methods=["post"])
    def suspend(self, request, pk=None):
        """Suspends a tenant by revoking its Verifiable Credential. There is no
        reversible resume in v1 -- see plan decision 1."""
        tenant = _resolve_credential(get_object_or_404(SovereignTenant, pk=pk))
        if credential_settlement.is_unresolved(tenant):
            return _unresolved_response(tenant)
        if not tenant.credential_resource_id:
            return Response(
                {"error": "Tenant has no issued credential to suspend."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            edc_client.revoke_credential(tenant.credential_resource_id, tenant.credential_issuer_url)
        except edc_client.IssuerNotConfiguredError as exc:
            logger.exception("Failed to revoke credential for tenant %s", tenant.id)
            return Response({"error": _issuer_not_configured(exc)}, status=status.HTTP_502_BAD_GATEWAY)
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
        tenant = _resolve_credential(get_object_or_404(SovereignTenant, pk=pk))
        org_name = tenant.org_name
        # Removing it without revoking would leave its issued credential valid.
        if credential_settlement.is_unresolved(tenant):
            return _unresolved_response(tenant, " The organization was not removed.")

        if tenant.credential_resource_id and tenant.vc_status != SovereignTenant.VC_SUSPENDED:
            try:
                edc_client.revoke_credential(tenant.credential_resource_id, tenant.credential_issuer_url)
            except edc_client.IssuerNotConfiguredError as exc:
                logger.exception("Failed to revoke credential for tenant %s during removal", tenant.id)
                return Response(
                    {"error": _issuer_not_configured(exc) + " The organization was not removed."},
                    status=status.HTTP_502_BAD_GATEWAY,
                )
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

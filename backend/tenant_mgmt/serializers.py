from rest_framework import serializers

from .models import SovereignTenant
from .organization_link import ORGANIZATION_LINK_ERROR_KEY


class SovereignTenantSerializer(serializers.ModelSerializer):
    did_portable = serializers.BooleanField(read_only=True)
    # Why the identity setup failed (or the credential was not issued in time), shown on a failed organization only; the rest of ``metadata`` (the identity
    # hub key among it) is never exposed.
    provisioning_error = serializers.SerializerMethodField()
    # Whether the tenant is linked to its organization's Keycloak group. A tenant without the link is refused
    # everywhere in the dataspace (SPEED-1592), so an active organization that can do nothing shows why.
    organization_linked = serializers.SerializerMethodField()
    organization_link_error = serializers.SerializerMethodField()

    def get_provisioning_error(self, obj):
        if obj.provisioning_status != SovereignTenant.PROVISIONING_FAILED:
            return ""
        return obj.metadata.get("provisioning_error", "")

    def get_organization_linked(self, obj):
        return bool(obj.keycloak_group_id)

    def get_organization_link_error(self, obj):
        if obj.keycloak_group_id:
            return ""
        return obj.metadata.get(ORGANIZATION_LINK_ERROR_KEY) or "The tenant is not linked to an organization."

    class Meta:
        model = SovereignTenant
        fields = [
            "id",
            "org_name",
            "did",
            "did_tier",
            "did_domain",
            "did_portable",
            "vc_status",
            "provisioning_status",
            "provisioning_error",
            "keycloak_group_id",
            "organization_linked",
            "organization_link_error",
            "identity_hub_participant_id",
            "identity_hub_issuer_endpoint",
            "credential_service_endpoint",
            "created_at",
            "updated_at",
            "provisioned_at",
            "suspended_at",
        ]
        read_only_fields = [f for f in fields if f != "org_name"]

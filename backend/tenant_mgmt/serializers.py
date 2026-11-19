from rest_framework import serializers

from .models import SovereignTenant


class SovereignTenantSerializer(serializers.ModelSerializer):
    did_portable = serializers.BooleanField(read_only=True)
    # Why the identity setup failed (or the credential was not issued in time), shown on a failed organization only; the rest of ``metadata`` (the identity
    # hub key among it) is never exposed.
    provisioning_error = serializers.SerializerMethodField()

    def get_provisioning_error(self, obj):
        if obj.provisioning_status != SovereignTenant.PROVISIONING_FAILED:
            return ""
        return obj.metadata.get("provisioning_error", "")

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
            "identity_hub_participant_id",
            "identity_hub_issuer_endpoint",
            "credential_service_endpoint",
            "created_at",
            "updated_at",
            "provisioned_at",
            "suspended_at",
        ]
        read_only_fields = [f for f in fields if f != "org_name"]

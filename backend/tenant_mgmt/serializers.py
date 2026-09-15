from rest_framework import serializers

from .models import SovereignTenant


class SovereignTenantSerializer(serializers.ModelSerializer):
    class Meta:
        model = SovereignTenant
        fields = [
            "id",
            "org_name",
            "did",
            "vc_status",
            "provisioning_status",
            "identity_hub_participant_id",
            "identity_hub_issuer_endpoint",
            "credential_service_endpoint",
            "created_at",
            "updated_at",
            "provisioned_at",
            "suspended_at",
        ]
        read_only_fields = [f for f in fields if f != "org_name"]

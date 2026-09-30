from rest_framework import serializers

from dataspace.models import DataspacePublication

from .models import PublicationApprovalDecision


class _DataProductSummarySerializer(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()


class _SovereignTenantSummarySerializer(serializers.Serializer):
    id = serializers.UUIDField()
    org_name = serializers.CharField()


class PendingPublicationSerializer(serializers.ModelSerializer):
    data_product = _DataProductSummarySerializer(read_only=True)
    sovereign_tenant = _SovereignTenantSummarySerializer(read_only=True)

    class Meta:
        model = DataspacePublication
        fields = [
            "id",
            "data_product",
            "dataspace_id",
            "asset_id",
            "visibility",
            "status",
            "published_at",
            "sovereign_tenant",
            "policy_template_ref",
        ]
        read_only_fields = fields


class PublicationApprovalDecisionSerializer(serializers.ModelSerializer):
    class Meta:
        model = PublicationApprovalDecision
        fields = [
            "id",
            "publication",
            "publication_asset_id_snapshot",
            "publication_dataspace_id_snapshot",
            "action_type",
            "stage",
            "decision",
            "reason",
            "decided_by_keycloak_user_id",
            "sovereign_tenant_id_snapshot",
            "sovereign_tenant_org_name_snapshot",
            "decided_at",
        ]
        read_only_fields = fields


# The only roles this endpoint may hand out: the two additive roles the
# dataspace layer is built on (ADR 2026-09-24). Anything else — in
# particular organization_admin or a platform role — is refused, so the
# endpoint can widen nobody's authority beyond the dataspace.
DATASPACE_ROLE_CHOICES = ("dataspace_manager", "dataspace_user")

ROLE_ACTIONS = ("grant", "revoke")


class DataspaceRoleGrantSerializer(serializers.Serializer):
    """A request to give or take back one tenant's dataspace roles.

    Kept deliberately narrow: one organization, one member, one of the two
    dataspace roles, one verb. ``action`` mirrors ``decision`` on the approval
    endpoint so a grant and a revoke travel the same route and are audited the
    same way.
    """

    organization_id = serializers.CharField()
    user_id = serializers.CharField()
    role = serializers.ChoiceField(choices=DATASPACE_ROLE_CHOICES)
    action = serializers.ChoiceField(choices=ROLE_ACTIONS)


class ApprovalDecisionRequestSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["approved", "rejected"])
    reason = serializers.CharField(required=False, allow_blank=True, default="")

    def validate(self, attrs):
        # A rejection must carry a written reason so it can be shown to the
        # drafter; an approval may be silent. Decision 3 of the approval
        # tenant approval authority.
        if attrs["decision"] == "rejected" and not (attrs.get("reason") or "").strip():
            raise serializers.ValidationError({"reason": "A reason is required when rejecting a publication."})
        return attrs

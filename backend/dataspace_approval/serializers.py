from collections.abc import Mapping

from rest_framework import serializers

from dataspace.models import DataspacePublication
from dataspace.policy_rules import ACTIONS, LEFT_OPERANDS, OPERATORS, RULE_TYPE_CHOICES, normalize_rule_type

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


class _StrictSerializer(serializers.Serializer):
    """Refuses any key the serializer does not declare.

    DRF ignores unknown input keys by default. A rule's body is built into
    the ODRL document served outside the organization, so an undeclared key
    must answer 400 rather than silently ride along on the wire.
    """

    def to_internal_value(self, data):
        if isinstance(data, Mapping):
            unknown = sorted(set(data) - set(self.fields))
            if unknown:
                raise serializers.ValidationError({key: ["Unknown field."] for key in unknown})
        return super().to_internal_value(data)


class PublicationConstraintSerializer(_StrictSerializer):
    """One ODRL constraint, as in the Adapter API contract §3.3.

    The left operand and operator vocabularies are closed, like the actions:
    an undeclared one must answer 400 rather than reach a signed policy.
    """

    leftOperand = serializers.ChoiceField(choices=LEFT_OPERANDS)
    operator = serializers.ChoiceField(choices=OPERATORS)
    rightOperand = serializers.JSONField()


class _UniqueRuleIdsListSerializer(serializers.ListSerializer):
    """Refuses two rules carrying the same client-supplied id.

    A rule id is its stable internal identity: the publish wizard sends one so
    a later edit (or a second author) can hold on to the rule. Two rules
    sharing one id in a single request would make that identity ambiguous, so
    they answer 400 rather than being stored (SPEED-1267 review).
    """

    def validate(self, attrs):
        rule_ids = [rule["id"] for rule in attrs if rule.get("id")]
        if len(rule_ids) != len(set(rule_ids)):
            raise serializers.ValidationError("Rule ids must be unique within one request.")
        return attrs


class PublicationRuleSerializer(_StrictSerializer):
    """One structured policy rule.

    ``type`` places the rule in the ODRL document's permission, prohibition
    or obligation array; ``action`` is the ODRL action and ``constraint`` the
    optional list of ODRL constraints (Adapter API contract §3.3). The
    server builds the wire rule as ``{"target": …, "action": …, "constraint": […]}}``.

    ``id`` is the rule's stable internal identity (the publish wizard sends
    one); the server stores it and keeps it off the wire. ``authored_by`` is
    deliberately not a field: the server always takes the author from the
    signed-in person, so a client cannot attribute a rule to someone else
    (SPEED-1267).
    """

    class Meta:
        # DRF reads the list serializer off the child's Meta; this is where
        # the one-request duplicate-id guard hooks in.
        list_serializer_class = _UniqueRuleIdsListSerializer

    id = serializers.CharField(required=False, allow_blank=False, max_length=64)
    type = serializers.ChoiceField(choices=RULE_TYPE_CHOICES)
    action = serializers.ChoiceField(choices=ACTIONS)
    constraint = PublicationConstraintSerializer(many=True, required=False, default=list)

    def validate(self, attrs):
        attrs["type"] = normalize_rule_type(attrs["type"])
        return attrs


class PublicationDraftCreateSerializer(serializers.Serializer):
    """Create a publication draft for one of the caller's own products."""

    data_product = serializers.UUIDField()
    dataspace_id = serializers.CharField(max_length=255)
    visibility = serializers.ChoiceField(
        choices=DataspacePublication.Visibility.choices,
        default=DataspacePublication.Visibility.LISTED,
    )
    description = serializers.CharField(required=False, allow_blank=True, default="")
    policy_template_ref = serializers.CharField(required=False, allow_blank=True, max_length=255, default="")
    rules = PublicationRuleSerializer(many=True, required=False)


class PublicationDraftUpdateSerializer(serializers.Serializer):
    """Edit a draft's metadata and rules. The data product cannot change."""

    dataspace_id = serializers.CharField(max_length=255, required=False)
    visibility = serializers.ChoiceField(choices=DataspacePublication.Visibility.choices, required=False)
    description = serializers.CharField(required=False, allow_blank=True)
    policy_template_ref = serializers.CharField(required=False, allow_blank=True, max_length=255)
    rules = PublicationRuleSerializer(many=True, required=False)

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError("Provide at least one field to update.")
        return attrs


class PublicationDraftSerializer(serializers.ModelSerializer):
    """The drafter-facing view of a publication: metadata, status and rules."""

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
            "description",
            "revision",
            "rules",
            "policy_template_ref",
            "published_at",
            "sovereign_tenant",
        ]
        read_only_fields = fields


class _PublicationSummarySerializer(serializers.Serializer):
    """The per-dataspace publication summary the publish wizard shows."""

    id = serializers.IntegerField()
    asset_id = serializers.CharField()
    dataspace_id = serializers.CharField()
    status = serializers.CharField()
    revision = serializers.IntegerField()


class _PublishableProductSerializer(serializers.Serializer):
    """A data product the caller may draft a publication for."""

    id = serializers.UUIDField()
    name = serializers.CharField()
    organization = serializers.CharField()
    access_type = serializers.CharField()
    domain = serializers.CharField(allow_null=True)
    publications = _PublicationSummarySerializer(many=True)

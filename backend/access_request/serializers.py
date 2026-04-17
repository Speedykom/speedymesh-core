from rest_framework import serializers
from .models import AccessRequest


class AccessRequestSerializer(serializers.ModelSerializer):
    """
    Read/write serializer for AccessRequest.

    On **create** the caller only needs to send:
        - resource          (UUID of the data product / dashboard)
        - purpose           (text)
        - access_scope      (SINGLE_USER | TEAM)
        - selected_team     (required when access_scope = TEAM)
        - selected_team_name(required when access_scope = TEAM)

    Everything else is either derived server-side (requester, resource_name,
    resource_team, status) or read-only.
    """

    # ── Extra write-only fields (not on the model, consumed in create) ────
    selected_team = serializers.CharField(
        write_only=True, required=False, allow_blank=True, default=""
    )
    selected_team_name = serializers.CharField(
        write_only=True, required=False, allow_blank=True, default=""
    )

    # ── Convenience read-only fields ──────────────────────────────────────
    can_cancel = serializers.BooleanField(read_only=True, source="can_be_cancelled")
    can_revoke = serializers.BooleanField(read_only=True, source="can_be_revoked")

    class Meta:
        model = AccessRequest
        fields = [
            # identifiers
            "id",
            # who
            "requester",
            "requester_team",
            "requester_team_name",
            # what
            "resource",
            "resource_name",
            "resource_team",
            "resource_type",
            # request details
            "access_scope",
            "purpose",
            "status",
            # timestamps
            "created_at",
            "updated_at",
            # convenience
            "can_cancel",
            "can_revoke",
            # write-only helpers
            "selected_team",
            "selected_team_name",
        ]
        read_only_fields = [
            "id",
            "requester",
            "requester_team",
            "requester_team_name",
            "resource_name",
            "resource_team",
            "resource_type",
            "status",
            "created_at",
            "updated_at",
            "can_cancel",
            "can_revoke",
        ]

    # ── Validation ────────────────────────────────────────────────────────

    def validate_purpose(self, value):
        value = (value or "").strip()
        if not value:
            raise serializers.ValidationError("Purpose is required.")
        if len(value) < 10:
            raise serializers.ValidationError(
                "Please provide a more detailed purpose (at least 10 characters)."
            )
        return value

    def validate_access_scope(self, value):
        value = (value or "").strip().upper()
        valid = {c[0] for c in AccessRequest.AccessScope.choices}
        if value not in valid:
            raise serializers.ValidationError(
                f"access_scope must be one of: {', '.join(sorted(valid))}"
            )
        return value

    def validate(self, attrs):
        scope = attrs.get("access_scope", "").upper()

        if scope == AccessRequest.AccessScope.TEAM:
            team_id = attrs.get("selected_team", "").strip()
            team_name = attrs.get("selected_team_name", "").strip()
            if not team_id:
                raise serializers.ValidationError(
                    {"selected_team": "Team ID is required for team-scoped requests."}
                )
            if not team_name:
                raise serializers.ValidationError(
                    {"selected_team_name": "Team name is required for team-scoped requests."}
                )
        return attrs


class AccessRequestDecisionSerializer(serializers.Serializer):
    """Validates the payload for approve / deny actions."""

    request_decision = serializers.ChoiceField(
        choices=["APPROVED", "DENIED"],
        help_text="APPROVED or DENIED",
    )
    user_language = serializers.ChoiceField(
        choices=["EN", "FR"],
        default="EN",
        required=False,
    )


class AccessRequestRevokeSerializer(serializers.Serializer):
    """Validates the payload for the revoke action."""

    user_language = serializers.ChoiceField(
        choices=["EN", "FR"],
        default="EN",
        required=False,
    )

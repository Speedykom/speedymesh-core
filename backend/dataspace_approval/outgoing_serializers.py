"""Bodies and answers of the requests a tenant sends to outside participants (SPEED-1294)."""

import re
import uuid

from rest_framework import serializers

from dataspace.models import DataspaceOutgoingRequest


class StrictSerializer(serializers.Serializer):
    """Refuses a body that carries anything the endpoint does not take."""

    def to_internal_value(self, data):
        if not hasattr(data, "keys"):
            raise serializers.ValidationError({"non_field_errors": ["The body must be an object."]})
        unknown = sorted(set(data.keys()) - set(self.fields))
        if unknown:
            raise serializers.ValidationError({name: "This field is not accepted." for name in unknown})
        return super().to_internal_value(data)


_DID = re.compile(r"^did:[a-z0-9]+:\S+$")
_URN = re.compile(r"^urn:[A-Za-z0-9][A-Za-z0-9-]{0,31}:\S+$")


def _validate_publisher_did(value):
    if not _DID.match(value):
        raise serializers.ValidationError("A DID looks like 'did:method:identifier'.")
    return value


def _validate_asset_id(value):
    if _URN.match(value):
        return value
    try:
        uuid.UUID(value)
    except ValueError:
        raise serializers.ValidationError("Give the asset as a URN or a UUID.") from None
    return value


class _RequestFieldsMixin:
    def validate_publisher_did(self, value):
        return _validate_publisher_did(value)

    def validate_asset_id(self, value):
        return _validate_asset_id(value)


class OutgoingRequestCreateSerializer(_RequestFieldsMixin, StrictSerializer):
    team_id = serializers.CharField(max_length=255)
    publisher_did = serializers.CharField(max_length=512)
    asset_id = serializers.CharField(max_length=512)
    purpose = serializers.CharField(max_length=500)
    note = serializers.CharField(max_length=2000, required=False, allow_blank=True, default="")


class OutgoingRequestUpdateSerializer(_RequestFieldsMixin, StrictSerializer):
    team_id = serializers.CharField(max_length=255, required=False)
    publisher_did = serializers.CharField(max_length=512, required=False)
    asset_id = serializers.CharField(max_length=512, required=False)
    purpose = serializers.CharField(max_length=500, required=False)
    note = serializers.CharField(max_length=2000, required=False, allow_blank=True)

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError({"non_field_errors": ["Give at least one field to change."]})
        return attrs


class OutgoingRequestRefuseSerializer(StrictSerializer):
    reason = serializers.CharField(max_length=2000)


class NoBodySerializer(StrictSerializer):
    """For the actions that take no body."""


class OutgoingRequestSerializer(serializers.ModelSerializer):
    """What the tenant sees. The connector that claimed the request is never part of it."""

    receipt = serializers.SerializerMethodField()
    error = serializers.SerializerMethodField()

    class Meta:
        model = DataspaceOutgoingRequest
        fields = [
            "id",
            "status",
            "team_id",
            "drafted_by_keycloak_id",
            "sent_by_keycloak_id",
            "publisher_did",
            "asset_id",
            "purpose",
            "note",
            "negotiation_id",
            "agreement_id",
            "decision_record",
            "policy_snapshot",
            "agreement_reported_at",
            "accepted_by_keycloak_id",
            "accepted_at",
            "refusal_reason",
            "transfer_id",
            "receipt",
            "error",
            "created_at",
            "sent_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_receipt(self, obj):
        if obj.status != DataspaceOutgoingRequest.Status.RECEIVED:
            return None
        return {
            "sha256": obj.sha256,
            "bytes": obj.bytes,
            "format": obj.format,
            "sink_ref": obj.sink_ref,
            "received_at": obj.received_at,
        }

    def get_error(self, obj):
        if not obj.error_code:
            return None
        return {"code": obj.error_code, "reason": obj.error_reason}

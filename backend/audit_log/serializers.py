from rest_framework import serializers

from .models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    """Serializer for AuditLog model with read-only fields"""

    class Meta:
        model = AuditLog
        fields = [
            "id",
            "event_type",
            "user_id",
            "timestamp",
            "resource_type",
            "resource_id",
            "metadata",
            "source_event_id",
            "created_at",
        ]
        read_only_fields = fields  # All fields are read-only for audit logs


# What each event's message on the audit trail page shows: the key the backend
# stores in the event's metadata -> the placeholder name the message uses. Only
# these leave the backend with the list, so it never carries the rest of an
# event's metadata (ids, purposes). A listed param does leave: the
# USER_INVITED message names the invited person, so their email goes out with
# it. Events not listed need no params.
EVENT_MESSAGE_PARAMS = {
    "TEAM_DELETED": {"team_name": "teamName"},
    "ORGANIZATION_DELETED": {"organization_name": "organizationName"},
    "USER_INVITED": {"email": "invitedEmail", "invited_role": "invitedRole"},
}


class AuditLogListSerializer(serializers.ModelSerializer):
    """Simplified serializer for list views to improve performance"""

    message_params = serializers.SerializerMethodField()

    class Meta:
        model = AuditLog
        fields = [
            "id",
            "event_type",
            "user_id",
            "timestamp",
            "resource_type",
            "resource_id",
            "source_event_id",
            "message_params",
        ]
        read_only_fields = fields

    def get_message_params(self, obj):
        metadata = obj.metadata or {}
        wanted = EVENT_MESSAGE_PARAMS.get(obj.event_type, {})
        return {param: metadata[key] for key, param in wanted.items() if key in metadata}


class AuditLogExportSerializer(serializers.ModelSerializer):
    """Serializer for CSV/JSON export with formatted fields"""

    event_type_display = serializers.CharField(source="get_event_type_display", read_only=True)
    resource_type_display = serializers.CharField(source="get_resource_type_display", read_only=True)
    timestamp_formatted = serializers.DateTimeField(source="timestamp", format="%Y-%m-%d %H:%M:%S", read_only=True)

    class Meta:
        model = AuditLog
        fields = [
            "id",
            "event_type",
            "event_type_display",
            "user_id",
            "timestamp",
            "timestamp_formatted",
            "resource_type",
            "resource_type_display",
            "resource_id",
            "source_event_id",
            "metadata",
        ]
        read_only_fields = fields

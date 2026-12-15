from rest_framework import serializers

from .classification import category_of, severity_of
from .models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    """Serializer for AuditLog model with read-only fields"""

    category = serializers.SerializerMethodField()
    severity = serializers.SerializerMethodField()

    class Meta:
        model = AuditLog
        fields = [
            "id",
            "event_type",
            "category",
            "severity",
            "user_id",
            "timestamp",
            "resource_type",
            "resource_id",
            "metadata",
            "source_event_id",
            "created_at",
        ]
        read_only_fields = fields  # All fields are read-only for audit logs

    def get_category(self, obj):
        return category_of(obj.event_type)

    def get_severity(self, obj):
        return severity_of(obj.event_type)


# What each event's message on the audit trail page shows: the key the backend
# stores in the event's metadata -> the placeholder name the message uses. Only
# these leave the backend with the list, so it never carries the rest of an
# event's metadata (ids, purposes). A listed param does leave: the
# USER_INVITED message names the invited person, so their email goes out with
# it. Events not listed need no params.
EVENT_MESSAGE_PARAMS = {
    "USER_INVITED": {"email": "invitedEmail", "invited_role": "invitedRole"},
    "TEAM_ADMIN_INVITED": {"email": "invitedEmail"},
    "TEAM_ADMIN_ACCOUNT_ACTIVATED": {"email": "invitedEmail"},
    "INVITATION_ACCEPTED": {"invited_email": "invitedEmail", "invited_role": "invitedRole"},
    "INVITATION_CANCELLED": {"invited_email": "invitedEmail", "invited_role": "invitedRole"},
    "INVITATION_RESENT": {"invited_email": "invitedEmail", "invited_role": "invitedRole"},
    "ORGANIZATION_CREATED": {"organization_name": "organizationName"},
    "ORGANIZATION_DELETED": {"organization_name": "organizationName"},
    "TEAM_CREATED": {"team_name": "teamName"},
    "TEAM_DELETED": {"team_name": "teamName"},
    "DATA_PRODUCT_CREATED": {"data_product_name": "productName"},
    "DATA_PRODUCT_DELETED": {"data_product_name": "productName"},
    "DATA_PRODUCT_DOWNLOADED": {"data_product_name": "productName"},
    "ACCESS_REQUEST_SUBMITTED": {"data_product_name": "productName"},
    "ACCESS_REQUEST_APPROVED": {"resource_name": "resourceName"},
    "ACCESS_REQUEST_REVOKED": {"resource_name": "resourceName"},
    "ACCESS_REQUEST_DENIED": {"resource_name": "resourceName"},
    # Only the connection's name: the hosts it moved between stay in the row.
    "CONNECTION_ADDRESS_CHANGED": {"connection": "connectionName"},
    "MCP_GRANT_CREATED": {"client_name": "clientName"},
    "MCP_GRANT_REVOKED": {"client_name": "clientName"},
    "PIPELINE_CREATED": {"pipeline_name": "pipelineName"},
    "PIPELINE_DELETED": {"pipeline_name": "pipelineName"},
    "DATA_CONTRACT_CREATED": {"name": "contractName"},
    "DATA_CONTRACT_DELETED": {"name": "contractName"},
    "ROLE_UPDATED": {"name": "roleName", "previous_name": "previousRoleName"},
    "SYSTEM_RESTORE_TRIGGERED": {"backup_date": "backupDate"},
    "POLICY_TEAM_MEMBER_REMOVED": {"outcome": "outcome"},
}

# Events written before #1335 (merged 2026-10-19) kept the product's or the
# pipeline's name under "name". Audit rows are never rewritten, so their old key
# is read when the current one is missing; without it the page showed the
# placeholder ("{{productName}}") instead of the name.
LEGACY_EVENT_MESSAGE_PARAMS = {
    "DATA_PRODUCT_CREATED": {"name": "productName"},
    "DATA_PRODUCT_DELETED": {"name": "productName"},
    "PIPELINE_CREATED": {"name": "pipelineName"},
    "PIPELINE_DELETED": {"name": "pipelineName"},
}


def message_metadata_keys(event_type):
    """The metadata keys an event's message may take a value from, current
    and legacy, with the placeholder each fills."""
    return {**LEGACY_EVENT_MESSAGE_PARAMS.get(event_type, {}), **EVENT_MESSAGE_PARAMS.get(event_type, {})}


def _has_value(value):
    return value is not None and value != ""


# The other person an event is about: the metadata key holding their user id ->
# the placeholder their name fills. Only the name is sent, never the id. The
# actor's name is always sent, as "actor", for every event.
EVENT_PERSON_PARAMS = {
    "USER_DEACTIVATED": {"target_user_id": "target"},
    "USER_REACTIVATED": {"target_user_id": "target"},
    "USER_DELETED": {"target_user_id": "target"},
    "POLICY_TEAM_MEMBER_REMOVED": {"target_user_id": "target"},
    "ACCESS_REQUEST_APPROVED": {"requester": "requester"},
    "ACCESS_REQUEST_REVOKED": {"requester": "requester"},
    "ACCESS_REQUEST_DENIED": {"requester": "requester"},
    # The role events are about the person whose role changed or was refused.
    "DATASPACE_ROLE_GRANTED": {"target_user_id": "target"},
    "DATASPACE_ROLE_REVOKED": {"target_user_id": "target"},
    "DATASPACE_ROLE_CHANGE_DENIED": {"target_user_id": "target"},
    "TEAM_MEMBER_ADD_DENIED": {"target_user_id": "target"},
    # The person added or removed, and the new admin of a replacement. Never the previous admin's id or any name.
    "TEAM_MEMBER_ADDED": {"target_user_id": "target"},
    "MEMBER_REMOVED": {"target_user_id": "target"},
    "TEAM_ADMIN_REPLACED": {"new_admin_id": "target"},
    "ORGANIZATION_ADMIN_REPLACED": {"new_admin_id": "target"},
}


# Which of the placeholders above name the thing an event is about, as opposed
# to a role, a date or a previous value. The resource name a summary shows is
# read through EVENT_MESSAGE_PARAMS, so it follows the keys each event really
# stores and there is no second table of them to drift.
RESOURCE_NAME_PARAMS = {
    "invitedEmail",
    "organizationName",
    "teamName",
    "productName",
    "resourceName",
    "pipelineName",
    "contractName",
    "roleName",
}


def resource_name_of(event):
    """The name of what the event is about, or "" when its metadata has none."""
    metadata = event.metadata or {}
    for key, param in EVENT_MESSAGE_PARAMS.get(event.event_type, {}).items():
        if param in RESOURCE_NAME_PARAMS and metadata.get(key):
            return str(metadata[key])
    return ""


def message_person_ids(event):
    """User ids (as str) whose names the event's message shows: the actor and
    the person it is about."""
    metadata = event.metadata or {}
    ids = {str(event.user_id)}
    for key in EVENT_PERSON_PARAMS.get(event.event_type, {}):
        if metadata.get(key):
            ids.add(str(metadata[key]))
    return list(ids)


class AuditLogListSerializer(serializers.ModelSerializer):
    """Simplified serializer for list views to improve performance"""

    message_params = serializers.SerializerMethodField()
    category = serializers.SerializerMethodField()
    severity = serializers.SerializerMethodField()

    class Meta:
        model = AuditLog
        fields = [
            "id",
            "event_type",
            "category",
            "severity",
            "user_id",
            "timestamp",
            "resource_type",
            "resource_id",
            "source_event_id",
            "message_params",
        ]
        read_only_fields = fields

    def get_category(self, obj):
        return category_of(obj.event_type)

    def get_severity(self, obj):
        return severity_of(obj.event_type)

    def get_message_params(self, obj):
        metadata = obj.metadata or {}
        wanted = EVENT_MESSAGE_PARAMS.get(obj.event_type, {})
        # An empty value is left out like a missing one, so the page never
        # shows a sentence with a blank where a name should be.
        params = {param: metadata[key] for key, param in wanted.items() if _has_value(metadata.get(key))}
        for key, param in LEGACY_EVENT_MESSAGE_PARAMS.get(obj.event_type, {}).items():
            if param not in params and _has_value(metadata.get(key)):
                params[param] = metadata[key]

        # Names come from Keycloak, looked up once per page by the view. A
        # person it does not know is left out, and the page words that case.
        names = self.context.get("names", {})
        if names.get(str(obj.user_id)):
            params["actor"] = names[str(obj.user_id)]
        for key, param in EVENT_PERSON_PARAMS.get(obj.event_type, {}).items():
            person = names.get(str(metadata.get(key)))
            if person:
                params[param] = person
        return params


# What the detail view lists under "Details": readable facts about how an event
# happened. Like the list, it leaves out ids, emails, file paths, hosts,
# purposes and free text; names already shown as the event's resource are not
# repeated here.
EVENT_DETAIL_KEYS = (
    "via",
    "method",
    "action",
    "reason",
    "outcome",
    "tool",
    "role",
    "target_roles",
    "invited_role",
    "access_scope",
    "access_type",
    "scopes",
    "creation_method",
    "template",
    "download_method",
    "data_products_count",
    "version",
    "status",
    "revision",
    "retry",
    "pipelines_moved",
    "pipelines_failed",
    "failed_checks",
    "enabled",
    "old_team_review_enabled",
    "new_team_review_enabled",
    "requested_team_review_enabled",
    "still_in_the_team",
    "removed_again",
)
DETAIL_TEXT_MAX_LENGTH = 200

# Where an event names the organization it is about. When it names none, the
# organization of the person who did it is shown.
EVENT_ORGANIZATION_KEYS = ("organization_name", "organization", "sovereign_tenant", "org_name")


def _detail_value(value):
    """The value as the page can show it, or None when it is not one to show:
    a short text, a number, a yes/no, or a list of short texts."""
    if isinstance(value, bool) or isinstance(value, (int, float)):
        return value
    if isinstance(value, str):
        return value if 0 < len(value) <= DETAIL_TEXT_MAX_LENGTH else None
    if isinstance(value, list) and value and all(isinstance(item, str) for item in value):
        joined = ", ".join(value)
        return joined if len(joined) <= DETAIL_TEXT_MAX_LENGTH else None
    return None


class AuditLogDetailPageSerializer(AuditLogListSerializer):
    """One event as the audit trail's detail view shows it: the list's fields,
    who did it (name and role, never their email), the organization, and the
    readable details. The rest of the metadata stays in the row.

    Context: "names" as for the list, and "actor_profile" from people.actor_profile.
    """

    actor = serializers.SerializerMethodField()
    organization = serializers.SerializerMethodField()
    details = serializers.SerializerMethodField()

    class Meta(AuditLogListSerializer.Meta):
        fields = AuditLogListSerializer.Meta.fields + ["actor", "organization", "details"]
        read_only_fields = fields

    def get_actor(self, obj):
        profile = self.context.get("actor_profile") or {}
        return {
            "name": self.context.get("names", {}).get(str(obj.user_id)),
            "role": profile.get("role"),
        }

    def get_organization(self, obj):
        metadata = obj.metadata or {}
        for key in EVENT_ORGANIZATION_KEYS:
            if isinstance(metadata.get(key), str) and metadata[key]:
                return metadata[key]
        return (self.context.get("actor_profile") or {}).get("organization")

    def get_details(self, obj):
        metadata = obj.metadata or {}
        details = []
        for key in EVENT_DETAIL_KEYS:
            value = _detail_value(metadata.get(key))
            if value is not None:
                details.append({"key": key, "value": value})
        return details


class AuditLogSummarySerializer(serializers.ModelSerializer):
    """One line of a dashboard's recent activity: who did what to what, and when.

    Deliberately no metadata, ids of other people or emails: the full record
    stays behind the audit trail."""

    user_name = serializers.SerializerMethodField()
    resource_name = serializers.SerializerMethodField()
    outcome = serializers.SerializerMethodField()

    class Meta:
        model = AuditLog
        fields = ["id", "event_type", "user_name", "resource_type", "resource_name", "outcome", "timestamp"]
        read_only_fields = fields

    def get_outcome(self, obj):
        if obj.event_type != "POLICY_TEAM_MEMBER_REMOVED":
            return ""
        return str((obj.metadata or {}).get("outcome") or "")

    def get_user_name(self, obj):
        # A person Keycloak does not know, or who has no name set, is left empty.
        return self.context.get("names", {}).get(str(obj.user_id), "")

    def get_resource_name(self, obj):
        return resource_name_of(obj)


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

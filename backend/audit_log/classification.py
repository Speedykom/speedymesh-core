"""Which category and severity each audit event type has.

The audit trail page filters by these and shows them on each event. A test
fails when an event type that some role can see (see scoping.py) has no
category, so a new event type cannot reach the page unclassified.

Severity:
  critical - destructive or hard to undo, or a change of privilege
  warning  - refused, revoked or removed
  info     - everything else
"""

from audit_log.models import AuditLog

# slug -> label, in the order the page lists them
CATEGORY_LABELS = {
    "sign_in_access": "Sign-in & Access",
    "roles_permissions": "Roles & Permissions",
    "user_lifecycle": "User Lifecycle",
    "data_products": "Data Products",
    "pipelines": "Pipelines",
    "data_contracts": "Data Contracts",
    "access_requests": "Access Requests",
    "organizations_teams": "Organizations & Teams",
}

CATEGORY_EVENT_TYPES = {
    "sign_in_access": frozenset(
        {
            "PASSWORD_CHANGED",
            "PASSWORD_RESET_COMPLETED",
            "PASSWORD_VERIFICATION_FAILED",
            "EMAIL_CHANGE_PASSWORD_REJECTED",
        }
    ),
    "roles_permissions": frozenset(
        {
            "ROLE_UPDATED",
            "DATASPACE_ROLE_GRANTED",
            "DATASPACE_ROLE_REVOKED",
            "DATASPACE_ROLE_CHANGE_DENIED",
            "DATASPACE_CONNECTOR_SCOPE_CHANGED",
            # The platform operator stops or restarts a partner connector's access.
            "DATASPACE_CONNECTOR_SWITCHED_OFF",
            "DATASPACE_CONNECTOR_SWITCHED_ON",
            "MCP_GRANT_CREATED",
            "MCP_GRANT_REVOKED",
            "MCP_GRANT_DENIED",
            "MCP_TOOL_CALL_DENIED",
        }
    ),
    "user_lifecycle": frozenset(
        {
            "USER_INVITED",
            "INVITATION_ACCEPTED",
            "INVITATION_CANCELLED",
            "INVITATION_RESENT",
            "TEAM_ADMIN_INVITED",
            "TEAM_ADMIN_ACCOUNT_ACTIVATED",
            "USER_DEACTIVATED",
            "USER_REACTIVATED",
            "USER_DELETED",
            "POLICY_TEAM_MEMBER_REMOVED",
        }
    ),
    # Publishing a data product to the dataspace is part of its life.
    "data_products": frozenset(
        {
            "DATA_PRODUCT_CREATED",
            "DATA_PRODUCT_DELETED",
            "DATA_PRODUCT_DOWNLOADED",
            "DATASPACE_PUBLICATION_DRAFT_CREATED",
            "DATASPACE_PUBLICATION_DRAFT_DISCARDED",
            "DATASPACE_PUBLICATION_SUBMITTED",
            "DATASPACE_PUBLICATION_WITHDRAWN",
            "DATASPACE_PUBLICATION_TEAM_APPROVED",
            "DATASPACE_PUBLICATION_TEAM_REJECTED",
            "DATASPACE_PUBLICATION_TEAM_CHANGES_REQUESTED",
            "DATASPACE_PUBLICATION_TEAM_REVIEW_DENIED",
            "DATASPACE_PUBLICATION_APPROVED",
            "DATASPACE_PUBLICATION_APPROVAL_DENIED",
            "DATASPACE_PUBLICATION_REJECTED",
            "DATASPACE_PUBLICATION_CHANGES_REQUESTED",
            "DATASPACE_PUBLICATION_REVOKED",
            "DATASPACE_PUBLICATION_REVOKE_DENIED",
            "DATASPACE_PUBLICATION_RULEBOOK_CHECKED",
            "DATASPACE_PUBLICATION_MANUAL_REVIEW_CHANGED",
            # The setting decides how a tenant's publications are reviewed.
            "DATASPACE_TEAM_REVIEW_SETTING_CHANGED",
        }
    ),
    # A connection's new address moves the pipelines that read from it.
    "pipelines": frozenset({"PIPELINE_CREATED", "PIPELINE_DELETED", "CONNECTION_ADDRESS_CHANGED"}),
    "data_contracts": frozenset({"DATA_CONTRACT_CREATED", "DATA_CONTRACT_DELETED"}),
    "access_requests": frozenset(
        {"ACCESS_REQUEST_SUBMITTED", "ACCESS_REQUEST_APPROVED", "ACCESS_REQUEST_DENIED", "ACCESS_REQUEST_REVOKED"}
    ),
    # System restore and backup events fit no category better than this one.
    "organizations_teams": frozenset(
        {
            "ORGANIZATION_CREATED",
            "ORGANIZATION_DELETED",
            "TEAM_CREATED",
            "TEAM_DELETED",
            "TEAM_MEMBER_ADD_DENIED",
            "TEAM_MEMBER_ADDED",
            "MEMBER_REMOVED",
            "TEAM_ADMIN_REPLACED",
            "ORGANIZATION_ADMIN_REPLACED",
            "SYSTEM_RESTORE_TRIGGERED",
            "BACKUP_PAUSED",
            "BACKUP_RESUMED",
        }
    ),
}

CRITICAL_EVENT_TYPES = frozenset(
    {
        "ORGANIZATION_DELETED",
        "TEAM_DELETED",
        "USER_DELETED",
        "SYSTEM_RESTORE_TRIGGERED",
        "ROLE_UPDATED",
        "DATASPACE_ROLE_GRANTED",
    }
)

WARNING_EVENT_TYPES = frozenset(
    {
        # refused
        "DATASPACE_ROLE_CHANGE_DENIED",
        "MCP_GRANT_DENIED",
        "MCP_TOOL_CALL_DENIED",
        "TEAM_MEMBER_ADD_DENIED",
        "ACCESS_REQUEST_DENIED",
        "PASSWORD_VERIFICATION_FAILED",
        "EMAIL_CHANGE_PASSWORD_REJECTED",
        "DATASPACE_ACCESS_REQUEST_DECIDE_DENIED",
        "DATASPACE_PUBLICATION_TEAM_REVIEW_DENIED",
        "DATASPACE_PUBLICATION_APPROVAL_DENIED",
        "DATASPACE_PUBLICATION_REVOKE_DENIED",
        # revoked, removed, rejected or cancelled
        "ACCESS_REQUEST_REVOKED",
        "MCP_GRANT_REVOKED",
        "DATASPACE_ROLE_REVOKED",
        "USER_DEACTIVATED",
        "POLICY_TEAM_MEMBER_REMOVED",
        "MEMBER_REMOVED",
        "INVITATION_CANCELLED",
        "DATASPACE_PUBLICATION_REJECTED",
        "DATASPACE_PUBLICATION_TEAM_REJECTED",
        "DATASPACE_PUBLICATION_REVOKED",
        "DATASPACE_CONNECTOR_SWITCHED_OFF",
        # backups stopped
        "BACKUP_PAUSED",
        # deleted
        "PIPELINE_DELETED",
        "DATA_CONTRACT_DELETED",
        "DATA_PRODUCT_DELETED",
    }
)

SEVERITIES = ("info", "warning", "critical")

_CATEGORY_BY_EVENT_TYPE = {
    event_type: category for category, event_types in CATEGORY_EVENT_TYPES.items() for event_type in event_types
}


def category_of(event_type):
    """The category slug of an event type, or None if it has none."""
    return _CATEGORY_BY_EVENT_TYPE.get(event_type)


def severity_of(event_type):
    if event_type in CRITICAL_EVENT_TYPES:
        return "critical"
    if event_type in WARNING_EVENT_TYPES:
        return "warning"
    return "info"


def event_types_in_categories(categories):
    return set().union(*(CATEGORY_EVENT_TYPES[category] for category in categories))


def event_types_with_severities(severities):
    event_types = set()
    if "critical" in severities:
        event_types |= CRITICAL_EVENT_TYPES
    if "warning" in severities:
        event_types |= WARNING_EVENT_TYPES
    if "info" in severities:
        every = {event_type for event_type, _ in AuditLog.EVENT_TYPES}
        event_types |= every - CRITICAL_EVENT_TYPES - WARNING_EVENT_TYPES
    return event_types

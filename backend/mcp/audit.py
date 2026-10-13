"""Audit rows of the MCP OAuth facade (SPEED-1326, Jira comment: grant created and revoked).

Written with ``AuditLog.objects.create`` instead of ``AuditLog.create_log``: an
MCP audit write raises on failure instead of being swallowed (ADR 2026-10-09
§6). The raw grant id is a credential reference and is never written; the row
carries a stable UUID derived from it.
"""

import uuid

from audit_log.models import AuditLog

from .records import Grant

GRANT_CREATED = "MCP_GRANT_CREATED"
GRANT_REVOKED = "MCP_GRANT_REVOKED"
GRANT_DENIED = "MCP_GRANT_DENIED"
RESOURCE_TYPE = "mcp_grant"

_NAMESPACE = uuid.UUID("6c1f3a52-2f0e-4d0b-9a57-5b1d1f0c6d26")


def _uuid(value: str) -> uuid.UUID:
    try:
        return uuid.UUID(value)
    except (ValueError, TypeError):
        return uuid.uuid5(_NAMESPACE, str(value))


def grant_uuid(grant_id: str) -> uuid.UUID:
    return uuid.uuid5(_NAMESPACE, f"grant:{grant_id}")


def audit_grant(event: str, grant: Grant, **metadata) -> None:
    AuditLog.objects.create(
        event_type=event,
        user_id=_uuid(grant.user.subject),
        resource_type=RESOURCE_TYPE,
        resource_id=grant_uuid(grant.id),
        metadata={
            "via": "mcp",
            "client_id": grant.client_id,
            "client_name": grant.client_name,
            "scopes": grant.scopes,
            "organization": grant.user.organization,
            "keycloak_session_id": grant.session_id,
            **metadata,
        },
    )


def audit_denial(*, subject: str, client_id: str, reason: str) -> None:
    AuditLog.objects.create(
        event_type=GRANT_DENIED,
        user_id=_uuid(subject),
        resource_type=RESOURCE_TYPE,
        resource_id=uuid.uuid5(_NAMESPACE, f"client:{client_id}"),
        metadata={"via": "mcp", "client_id": client_id, "reason": reason},
    )

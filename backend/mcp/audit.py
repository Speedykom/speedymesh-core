"""Audit rows of the MCP facade, resolver and tool calls (SPEED-1326, 1358, 1359).

Written with ``AuditLog.objects.create`` instead of ``AuditLog.create_log``: an
MCP audit write raises on failure instead of being swallowed (ADR 2026-10-09
§6). The raw grant id is a credential reference and is never written; the row
carries a stable UUID derived from it.

A tool call leaves two rows, both carrying the same request id: the allowed
attempt before the endpoint runs (``MCP_TOOL_CALL_ALLOWED``) and its outcome
after (``MCP_TOOL_CALL_COMPLETED``). A refused call leaves one
``MCP_TOOL_CALL_DENIED`` row. Arguments are user data, so they are redacted and
truncated before they reach the audit row.
"""

import re
import uuid

from audit_log.models import AuditLog
from core.request_id import is_secret_parameter, is_secret_value

from .records import Grant

GRANT_CREATED = "MCP_GRANT_CREATED"
GRANT_REVOKED = "MCP_GRANT_REVOKED"
GRANT_DENIED = "MCP_GRANT_DENIED"
TOOL_CALL_DENIED = "MCP_TOOL_CALL_DENIED"
TOOL_CALL_ALLOWED = "MCP_TOOL_CALL_ALLOWED"
TOOL_CALL_COMPLETED = "MCP_TOOL_CALL_COMPLETED"
AGENT_ACCESS_ENABLED = "MCP_AGENT_ACCESS_ENABLED"
AGENT_ACCESS_DISABLED = "MCP_AGENT_ACCESS_DISABLED"
RESOURCE_TYPE = "mcp_grant"
OPT_IN_RESOURCE_TYPE = "mcp_agent_access"

TOOL_HEADER = "HTTP_X_SPEEDYMESH_MCP_TOOL"
_TOOL_NAME = re.compile(r"^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$")
# Extra names on top of Core's shared checks (token, key, secret, password,
# signature, credential, query); everything else is caught by the same name and
# value-shape rules Core applies to its own log records.
_EXTRA_SECRET_NAME = re.compile(r"(^|_)(passwd|authorization|connection_?string)(s?$|_)", re.IGNORECASE)
REDACTED = "[redacted]"
MAX_ARGUMENTS = 20
MAX_ARGUMENT_LENGTH = 200

_NAMESPACE = uuid.UUID("6c1f3a52-2f0e-4d0b-9a57-5b1d1f0c6d26")


def _uuid(value: str) -> uuid.UUID:
    try:
        return uuid.UUID(value)
    except (ValueError, TypeError):
        return uuid.uuid5(_NAMESPACE, str(value))


def grant_uuid(grant_id: str) -> uuid.UUID:
    return uuid.uuid5(_NAMESPACE, f"grant:{grant_id}")


def tool_name(request) -> str | None:
    """The tool the server declared, when the value is one of the catalogue's names."""
    value = request.META.get(TOOL_HEADER)
    return value if isinstance(value, str) and _TOOL_NAME.fullmatch(value) else None


def redacted_arguments(request) -> dict[str, object]:
    """The call's query arguments with secret-looking names and values redacted."""
    arguments: dict[str, object] = {}
    for name in sorted(request.GET)[:MAX_ARGUMENTS]:
        values = [_argument_value(name, value) for value in request.GET.getlist(name)[:10]]
        arguments[name] = values if len(values) > 1 else (values[0] if values else "")
    return arguments


def _argument_value(name: str, value: str) -> str:
    if is_secret_parameter(name) or _EXTRA_SECRET_NAME.search(name) or is_secret_value(value):
        return REDACTED
    return _shorten(value)


def _shorten(value: str) -> str:
    return value if len(value) <= MAX_ARGUMENT_LENGTH else value[:MAX_ARGUMENT_LENGTH] + "…"


def _call_metadata(request, *, phase: str, outcome: str, tool: str | None, **extra) -> dict:
    context = getattr(request, "mcp", None)
    return {
        "via": "mcp",
        "phase": phase,
        "outcome": outcome,
        "tool": tool,
        "arguments": redacted_arguments(request),
        "method": request.method,
        "path": request.path_info,
        "request_id": getattr(request, "request_id", None),
        "service_principal": getattr(context, "service_principal", None),
        "client_id": getattr(context, "client_id", None),
        **extra,
    }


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


def audit_refused_call(*, reason: str, request, grant_ref: str | None, grant: Grant | None, principal: str | None):
    """A call the session resolver refused (SPEED-1358, ADR §4 and §10), as the
    "tool call denied" event of SPEED-1359. The grant reference itself is never
    written, only the UUID derived from it."""
    AuditLog.objects.create(
        event_type=TOOL_CALL_DENIED,
        user_id=_uuid(grant.user.subject if grant else f"principal:{principal or 'unknown'}"),
        resource_type=RESOURCE_TYPE,
        resource_id=grant_uuid(grant_ref) if grant_ref else uuid.uuid5(_NAMESPACE, "no-grant"),
        metadata=_call_metadata(
            request,
            phase="denied",
            outcome="denied",
            tool=tool_name(request),
            reason=reason,
            service_principal=principal,
            client_id=grant.client_id if grant else None,
            status_code=None,
        ),
    )


def audit_tool_call_attempt(*, grant: Grant, request, tool: str | None) -> None:
    """The allowed attempt, written before the endpoint runs; raises on failure."""
    AuditLog.objects.create(
        event_type=TOOL_CALL_ALLOWED,
        user_id=_uuid(grant.user.subject),
        resource_type=RESOURCE_TYPE,
        resource_id=grant_uuid(grant.id),
        metadata=_call_metadata(request, phase="attempt", outcome="allowed", tool=tool),
    )


def audit_tool_call_outcome(*, grant: Grant, request, tool: str | None, status_code: int) -> None:
    """The outcome, written after the endpoint returned; raises on failure."""
    AuditLog.objects.create(
        event_type=TOOL_CALL_COMPLETED,
        user_id=_uuid(grant.user.subject),
        resource_type=RESOURCE_TYPE,
        resource_id=grant_uuid(grant.id),
        metadata=_call_metadata(
            request,
            phase="outcome",
            outcome="succeeded" if status_code < 400 else "failed",
            tool=tool,
            status_code=status_code,
        ),
    )


def audit_opt_in_change(*, subject: str, enabled: bool, **metadata) -> None:
    """A user switched their own agent access on or off (SPEED-1360). Raises on failure,
    so the change is rolled back rather than left unaudited."""
    AuditLog.objects.create(
        event_type=AGENT_ACCESS_ENABLED if enabled else AGENT_ACCESS_DISABLED,
        user_id=_uuid(subject),
        resource_type=OPT_IN_RESOURCE_TYPE,
        resource_id=uuid.uuid5(_NAMESPACE, f"agent-access:{subject}"),
        metadata={"via": "portal", "enabled": enabled, **metadata},
    )

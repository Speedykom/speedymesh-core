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

import logging
import re
import time
import uuid

from audit_log.models import AuditLog
from core.request_id import is_secret_parameter, is_secret_value

from .records import Grant

logger = logging.getLogger("mcp.calls")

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
CATALOGUE_VERSION_HEADER = "HTTP_X_SPEEDYMESH_MCP_CATALOGUE_VERSION"
_TOOL_NAME = re.compile(r"^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$")
# What a refused call's audit row may quote of a header the server sent.
MAX_DECLARED_LENGTH = 64
_UNPRINTABLE = re.compile(r"[^\x20-\x7e]")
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
    """The tool the server declared, when the value has the shape of a catalogue name.

    Whether Core's catalogue has that tool is decided by the resolver (``mcp.resolver``).
    """
    value = request.META.get(TOOL_HEADER)
    return value if isinstance(value, str) and _TOOL_NAME.fullmatch(value) else None


def declared_header(request, header: str) -> str | None:
    """A declaration header as the audit row may quote it: printable ASCII, shortened.

    None when the header is absent. The value is chosen by the caller, so a
    refused call never writes it unbounded or with control characters.
    """
    value = request.META.get(header)
    if not isinstance(value, str):
        return None
    return _UNPRINTABLE.sub("?", value)[:MAX_DECLARED_LENGTH]


def declared_tool(request) -> str | None:
    """The raw ``X-SpeedyMesh-MCP-Tool`` value, sanitized for the audit row; None when not sent."""
    return declared_header(request, TOOL_HEADER)


def declared_catalogue_version(request) -> str | None:
    """The raw ``X-SpeedyMesh-MCP-Catalogue-Version`` value, sanitized; None when not sent."""
    return declared_header(request, CATALOGUE_VERSION_HEADER)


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


def parent_request_id(request) -> tuple[str | None, bool | None]:
    """The parent request id of the call and whether Core had to mint it (``mcp.request_ids``)."""
    parent = getattr(request, "mcp_parent", None)
    return (parent.value, parent.minted) if parent is not None else (None, None)


def log_call(request, *, tool: str | None, outcome: str, status_code: int | None, reason: str | None = None) -> None:
    """The one log line of an assistant call (record 1 of RFC 0011 §1), written after its audit row.

    Both ids on one line: ``request_id`` is the one nginx and the MCP server log, and Core's
    own lines carry it; ``parent_request_id`` is the one the audit rows and the AI Governance call
    event carry. Only values Core chose or validated: no arguments, no header the caller picked
    (the tool is shape-checked, the client is left out), no token.
    """
    parent, minted = parent_request_id(request)
    context = getattr(request, "mcp", None)
    started = getattr(request, "mcp_started", None)
    logger.info(
        "mcp call tool=%s tier=%s outcome=%s status=%s reason=%s request_id=%s parent_request_id=%s "
        "parent_minted=%s grant=%s duration_ms=%d",
        tool or "-",
        getattr(context, "tier", None) or "-",
        outcome,
        status_code if status_code is not None else "-",
        reason or "-",
        getattr(request, "request_id", None) or "-",
        parent or "-",
        "yes" if minted else "no",
        getattr(context, "grant", None) or "-",
        (time.monotonic() - started) * 1000 if started is not None else 0,
    )


def query_facts(request) -> dict | None:
    """What the data query tools say about the call (SPEED-1992, ``agent_query.views``): names and counts only.

    Whitelisted here, so whatever a view puts on the request, a value, a row or
    a statement never reaches the audit row: the request hash, the names of the
    columns, counts, the owner's level, the ClickHouse query id and a refusal code.
    """
    facts = getattr(request, "mcp_query", None)
    if not isinstance(facts, dict):
        return None
    kept = {}
    for key in QUERY_FACT_KEYS:
        value = facts.get(key)
        if isinstance(value, bool) or isinstance(value, (int, str)) or value is None:
            if value is not None:
                kept[key] = _shorten(value) if isinstance(value, str) else value
        elif key == "columns" and isinstance(value, list):
            kept[key] = [_shorten(str(name)) for name in value[:MAX_QUERY_COLUMNS]]
    return kept or None


QUERY_FACT_KEYS = (
    "action",
    "level",
    "refused",
    # "sensitive_cap" when SPEED-2309's cap on a sensitive product, not the owner's level, closed the product.
    "refused_by",
    "request_hash",
    "columns",
    "filter_count",
    "row_count",
    "rows_returned",
    "rows_read",
    "suppressed_groups",
    "truncated",
    "dry_run",
    "query_id",
    # Dashboards and charts (SPEED-1993): ids, counts and the real reason of a hidden answer. The client sees
    # "not found"; only this row says why. ``denied_product`` is an id, never a name.
    "dashboard_id",
    "chart_id",
    "products_checked",
    "denial_reason",
    "denied_product",
    "raw_mode",
    "cache_hit",
)
MAX_QUERY_COLUMNS = 40


def _call_metadata(request, *, phase: str, outcome: str, tool: str | None, call_id: str | None = None, **extra) -> dict:
    context = getattr(request, "mcp", None)
    parent, minted = parent_request_id(request)
    query = query_facts(request)
    return {
        **({"query": query} if query else {}),
        "via": "mcp",
        "phase": phase,
        "outcome": outcome,
        "tool": tool,
        "arguments": redacted_arguments(request),
        "method": request.method,
        "path": request.path_info,
        "request_id": getattr(request, "request_id", None),
        # Minted by Core per HTTP attempt; pairs an outcome row with its attempt (``mcp.ledger_check``).
        "attempt_id": getattr(request, "mcp_attempt_id", None),
        # Joins the three records of one tool call (SPEED-1991); the AI Governance call event carries it too.
        "parent_request_id": parent,
        "parent_request_id_minted": minted,
        "governance_call_id": call_id or getattr(context, "call_id", None),
        "service_principal": getattr(context, "service_principal", None),
        "client_id": getattr(context, "client_id", None),
        # What Core's catalogue said about the call (SPEED-1990); RFC 0011 owns the final audit schema.
        "tier": getattr(context, "tier", None),
        "catalogue_version": getattr(context, "catalogue_version", None),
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


def audit_refused_call(
    *,
    reason: str,
    request,
    grant_ref: str | None,
    grant: Grant | None,
    principal: str | None,
    call_id: str | None = None,
):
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
            declared_tool=declared_tool(request),
            declared_catalogue_version=declared_catalogue_version(request),
            service_principal=principal,
            client_id=grant.client_id if grant else None,
            status_code=None,
            call_id=call_id,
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

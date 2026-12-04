"""Process events, written the same way for the portal and the assistant (SPEED-1996, RFC 0001).

The attempt of an assistant call is already audited by the MCP resolver; these rows are
the business event: who did what to which process, with the run id and the outcome. A
portal action leaves the same row with ``via = portal``. For an assistant call the write
raises on failure (ADR 2026-10-09 §6), so the call is refused rather than unrecorded; for
the portal it never blocks the action.
"""

import uuid

from audit_log.models import AuditLog

_NAMESPACE = uuid.UUID("0b8b6a7e-5a39-4a8e-9d2f-6f2b6a1c7d11")

CREATED = "PROCESS_CREATED"
RUN_TRIGGERED = "PROCESS_RUN_TRIGGERED"
RUN_CANCELLED = "PROCESS_RUN_CANCELLED"
PAUSED = "PROCESS_PAUSED"
UNPAUSED = "PROCESS_UNPAUSED"
DENIED = "PROCESS_ACTION_DENIED"


def process_uuid(dag_id: str) -> uuid.UUID:
    return uuid.uuid5(_NAMESPACE, f"process:{dag_id}")


def _user_uuid(subject: str) -> uuid.UUID:
    try:
        return uuid.UUID(str(subject))
    except ValueError:
        return uuid.uuid5(_NAMESPACE, f"user:{subject}")


def record(request, event: str, dag_id: str, subject: str, **metadata) -> None:
    context = getattr(request, "mcp", None)
    row = {
        "event_type": event,
        "user_id": _user_uuid(subject),
        "resource_type": "process",
        "resource_id": process_uuid(dag_id),
        "metadata": {
            "via": "mcp" if context is not None else "portal",
            "dag_id": dag_id,
            "tool": getattr(context, "tool", None),
            "client_id": getattr(context, "client_id", None),
            "request_id": getattr(request, "request_id", None),
            **metadata,
        },
    }
    if context is not None:
        AuditLog.objects.create(**row)
        return
    AuditLog.create_log(row["event_type"], row["user_id"], row["resource_type"], row["resource_id"], row["metadata"])

"""Prometheus counters and the duration histogram of the MCP gateway (SPEED-1991, RFC 0011 step 2).

Labels come from fixed lists only: the tool is a catalogue name or ``unknown``,
the outcome one of ``OUTCOMES`` and the refusal reason one of the resolver's
reasons. Never a user, grant, client or request id, and never a header value
chosen by the caller, so a hostile caller cannot grow the series.

The counters register in the default ``prometheus_client`` registry, which is the
one ``/metrics`` exports (``core.urls``, ``ENABLE_PROMETHEUS``). Incrementing a
counter never raises into a call: a failure is logged and dropped.
"""

import logging
import time

from prometheus_client import Counter, Histogram

from . import catalogue

logger = logging.getLogger(__name__)

OUTCOMES = ("succeeded", "failed", "denied")
UNKNOWN_TOOL = "unknown"

CALLS = Counter(
    "speedymesh_mcp_calls_total",
    "Core requests made on behalf of an assistant, by tool and outcome.",
    ["tool", "outcome"],
)
# Seconds, from the start of the request to its answer. Reads can run long, so the
# buckets go past the client default; the labels are the same fixed ones as the counter.
DURATION_BUCKETS = (0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60)
CALL_DURATION = Histogram(
    "speedymesh_mcp_call_duration_seconds",
    "Time Core took to answer a request made on behalf of an assistant, by tool and outcome.",
    ["tool", "outcome"],
    buckets=DURATION_BUCKETS,
)
REFUSALS = Counter(
    "speedymesh_mcp_refusals_total",
    "Core requests refused for an assistant, by refusal reason.",
    ["reason"],
)
PARENT_IDS_MINTED = Counter(
    "speedymesh_mcp_parent_request_ids_minted_total",
    "Assistant calls that arrived without a usable request id, so Core minted the parent request id.",
    ["reason"],
)
MINT_REASONS = ("absent", "malformed")


def known_tool(name: object) -> str:
    """The tool as a label: its catalogue name, or ``unknown`` for anything else."""
    return name if isinstance(name, str) and catalogue.tool_by_name(name) is not None else UNKNOWN_TOOL


def _safely(action) -> None:
    try:
        action()
    except Exception:
        logger.exception("an MCP metric could not be recorded")


def record_call(tool: object, outcome: str, started: float | None = None) -> None:
    """Count one call and, when ``started`` (a ``time.monotonic()`` reading) is given, time it."""
    if outcome not in OUTCOMES:
        raise ValueError(f"unknown outcome {outcome!r}")
    label = known_tool(tool)
    _safely(lambda: CALLS.labels(tool=label, outcome=outcome).inc())
    if started is not None:
        _safely(lambda: CALL_DURATION.labels(tool=label, outcome=outcome).observe(max(time.monotonic() - started, 0)))


def record_refusal(reason: str) -> None:
    _safely(lambda: REFUSALS.labels(reason=reason).inc())


def record_parent_id_minted(reason: str | None) -> None:
    _safely(lambda: PARENT_IDS_MINTED.labels(reason=reason if reason in MINT_REASONS else "malformed").inc())

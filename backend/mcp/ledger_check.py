"""The daily completeness check of the three records of an assistant call (SPEED-1991, RFC 0011 step 1).

Core's audit rows are authoritative. The AI Governance call event is a secondary
copy, kept per request. Once a day this compares the two **per parent request id**
(``mcp.request_ids``): for every tool call Core recorded an allowed attempt for, did
Governance record as many call events under the same parent id, and the other way round?
The suffixed call id is never read.

* **Missing**: Core attempted more calls under a parent id than Governance recorded
  (``core > ledger``). Typical causes: a failed release, an admit that never reached
  Governance. Lease expiry records such a call as "expired", so a missing event after
  the 120 s lease is a real gap.
* **Unexplained**: Governance recorded events under a parent id Core has no attempt
  for in the window (``ledger > core``), beyond the calls Core attempted in the ``GRACE``
  before the window whose event can land inside it. Calls Core refused at its own gates
  have no call event by design and never show up here.

* **Unfinished**: Core recorded more allowed attempts than outcome rows under a parent
  id (``allowed > completed``). The attempt row is written before the endpoint runs and
  the outcome after, so this is a call that ran, or may have run, without its outcome
  recorded (a failed outcome write, a worker that died). Core's own rows only, no
  Governance involved.

``unexplained_ratio`` is the parents with a difference (missing, unexplained or
unfinished) over the parents seen on either side. Above ``THRESHOLD`` (0.5%) the check fails; the command exits non-zero
and logs one ERROR line for the log alert. The check detects, it never repairs.

Only the comparison is code here. Where the ledger counts come from is a
``LedgerSource``: a JSON document containing the ledger counts.
"""

import json
import logging
from collections.abc import Callable, Mapping
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Protocol

from django.db.models import Count

from audit_log.models import AuditLog

from .audit import TOOL_CALL_ALLOWED, TOOL_CALL_COMPLETED

logger = logging.getLogger("mcp.ledger")

THRESHOLD = 0.005
# Calls that began less than this long before the window ends may still be in flight
# or waiting for their lease (default 120 s). A day is only checked once it is this far
# over, so no minute of it is ever skipped.
GRACE = timedelta(seconds=300)
EXAMPLE_LIMIT = 20


class LedgerSource(Protocol):
    def parent_counts(self, start: datetime, end: datetime) -> Mapping[str, int]:
        """Call events AI Governance holds per parent request id, for events in [start, end)."""


@dataclass
class LedgerReport:
    start: str
    end: str
    core_parents: int
    ledger_parents: int
    core_calls: int
    ledger_events: int
    missing_parents: int
    unexplained_parents: int
    unexplained_ratio: float
    threshold: float
    ok: bool
    # Core rows from before parent ids existed: not comparable, reported so they are not a silent hole.
    core_rows_without_parent_id: int = 0
    unfinished_parents: int = 0
    missing_examples: list[str] = field(default_factory=list)
    unexplained_examples: list[str] = field(default_factory=list)
    unfinished_examples: list[str] = field(default_factory=list)

    def as_dict(self) -> dict:
        return asdict(self)


class JsonLedgerSource:
    """Counts exported from AI Governance as ``{"<parent request id>": <events>}``."""

    def __init__(self, path: str | Path):
        self.path = Path(path)

    def parent_counts(self, start: datetime, end: datetime) -> Mapping[str, int]:
        data = json.loads(self.path.read_text())
        if not isinstance(data, dict) or not all(
            isinstance(k, str) and isinstance(v, int) and not isinstance(v, bool) and v >= 0 for k, v in data.items()
        ):
            raise ValueError("the ledger export must be an object of parent request id -> event count")
        return data


def day_window(day: datetime | None = None, *, now: datetime | None = None) -> tuple[datetime, datetime]:
    """The UTC day to check; yesterday by default."""
    now = now or datetime.now(timezone.utc)
    start = (
        (day or (now - timedelta(days=1))).astimezone(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    )
    return start, start + timedelta(days=1)


def core_counts(start: datetime, end: datetime) -> tuple[dict[str, int], int]:
    """Core's allowed attempts per parent request id in the window, and the rows that carry no parent id."""
    rows = (
        AuditLog.objects.filter(event_type=TOOL_CALL_ALLOWED, timestamp__gte=start, timestamp__lt=end)
        .values("metadata__parent_request_id")
        .annotate(n=Count("id"))
    )
    counts: dict[str, int] = {}
    without = 0
    for row in rows:
        parent = row["metadata__parent_request_id"]
        if isinstance(parent, str) and parent:
            counts[parent] = row["n"]
        else:
            without += row["n"]
    return counts, without


def _edge_attempts(parents: list[str], start: datetime) -> dict[str, int]:
    """Core's allowed attempts per parent id in the ``GRACE`` before the window: calls whose event can land inside it."""
    if not parents:
        return {}
    counts: dict[str, int] = {}
    for i in range(0, len(parents), 500):
        rows = (
            AuditLog.objects.filter(
                event_type=TOOL_CALL_ALLOWED,
                metadata__parent_request_id__in=parents[i : i + 500],
                timestamp__gte=start - GRACE,
                timestamp__lt=start,
            )
            .values("metadata__parent_request_id")
            .annotate(n=Count("id"))
        )
        counts.update({row["metadata__parent_request_id"]: row["n"] for row in rows})
    return counts


def unfinished_parents(core: Mapping[str, int], start: datetime, end: datetime) -> list[str]:
    """Parents with an allowed attempt in the window that no outcome row of its own follows.

    Several Core requests can share one parent id, and ``request_id`` is no help because it
    equals the parent id when the MCP server's id was usable. So an outcome closes the attempt
    of its own request: the one with the same ``attempt_id``, the id Core mints per HTTP attempt
    and writes on both rows. Rows from before it existed carry none and fall back to time
    order: the outcome closes the latest attempt still open under its parent.
    An outcome for an attempt from before the window finds nothing open and is dropped, so it
    never covers for a later request. Rows are read from ``GRACE`` before the window to
    ``GRACE`` after it, which holds the calls straddling an edge.
    """
    unfinished: list[str] = []
    parents = sorted(core)
    for i in range(0, len(parents), 500):
        rows = (
            AuditLog.objects.filter(
                event_type__in=(TOOL_CALL_ALLOWED, TOOL_CALL_COMPLETED),
                metadata__parent_request_id__in=parents[i : i + 500],
                timestamp__gte=start - GRACE,
                timestamp__lt=end + GRACE,
            )
            .order_by("timestamp", "id")
            .values_list("metadata__parent_request_id", "metadata__attempt_id", "event_type", "timestamp")
        )
        # (parent id, attempt id or None) -> timestamps of the attempts still open
        open_attempts: dict[tuple[str, str | None], list[datetime]] = {}
        for parent, attempt_id, event_type, timestamp in rows:
            key = (parent, attempt_id if isinstance(attempt_id, str) and attempt_id else None)
            stack = open_attempts.setdefault(key, [])
            if event_type == TOOL_CALL_ALLOWED:
                stack.append(timestamp)
            elif stack:
                stack.pop()
        unfinished.extend({p for (p, _), stack in open_attempts.items() if any(start <= t < end for t in stack)})
    return sorted(unfinished)


def compare(
    core: Mapping[str, int], ledger: Mapping[str, int], *, edge_attempts: Callable[[list[str]], Mapping[str, int]]
):
    """The parents Governance has fewer events for than Core, and the ones it has more events for.

    A call Core attempted in the ``GRACE`` before the window can have its event inside it, so each
    parent may have that many events more than Core's attempts in the window, and no more.
    """
    missing = sorted(p for p, n in core.items() if ledger.get(p, 0) < n)
    extra = {p: m - core.get(p, 0) for p, m in ledger.items() if m > core.get(p, 0)}
    allowance = edge_attempts(sorted(extra))
    unexplained = sorted(p for p, surplus in extra.items() if surplus > allowance.get(p, 0))
    return missing, unexplained


def check(
    source: LedgerSource,
    *,
    start: datetime,
    end: datetime,
    threshold: float = THRESHOLD,
    now: datetime | None = None,
) -> LedgerReport:
    """Compare Core's audit rows and Governance's call events for [start, end) per parent request id."""
    now = now or datetime.now(timezone.utc)
    if end > now - GRACE:
        raise ValueError(f"the window is not settled yet; check it after {(end + GRACE).isoformat()}")
    core, without = core_counts(start, end)
    ledger = dict(source.parent_counts(start, end))
    missing, unexplained = compare(core, ledger, edge_attempts=lambda parents: _edge_attempts(parents, start))
    unfinished = unfinished_parents(core, start, end)
    seen = set(core) | set(ledger)
    wrong = set(missing) | set(unexplained) | set(unfinished)
    ratio = len(wrong) / len(seen) if seen else 0.0
    report = LedgerReport(
        start=start.isoformat(),
        end=end.isoformat(),
        core_parents=len(core),
        ledger_parents=len(ledger),
        core_calls=sum(core.values()),
        ledger_events=sum(ledger.values()),
        missing_parents=len(missing),
        unexplained_parents=len(unexplained),
        unfinished_parents=len(unfinished),
        unexplained_ratio=ratio,
        threshold=threshold,
        ok=ratio <= threshold,
        core_rows_without_parent_id=without,
        missing_examples=missing[:EXAMPLE_LIMIT],
        unexplained_examples=unexplained[:EXAMPLE_LIMIT],
        unfinished_examples=unfinished[:EXAMPLE_LIMIT],
    )
    level = logging.INFO if report.ok else logging.ERROR
    logger.log(
        level,
        "mcp ledger check ok=%s window=%s..%s core_parents=%d ledger_parents=%d missing=%d unexplained=%d unfinished=%d "
        "ratio=%.5f threshold=%.5f",
        report.ok,
        report.start,
        report.end,
        report.core_parents,
        report.ledger_parents,
        report.missing_parents,
        report.unexplained_parents,
        report.unfinished_parents,
        report.unexplained_ratio,
        report.threshold,
    )
    return report

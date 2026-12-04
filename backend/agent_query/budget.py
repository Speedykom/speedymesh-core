"""Daily budgets of assistant queries per key (SPEED-1992, RFC 0012).

A budget bounds what a patient or looping assistant can extract with queries that are each within their caps:
``max_calls`` calls and ``max_rows`` returned rows per UTC day and key. The key
is the grant (``request.mcp.grant``) for the MCP tools, but nothing here knows
that: later features pass their own key.

Counters live in Redis (the grant store's, ``mcp.store.redis_client``), one pair
per key and day, expiring after two days. Fail closed: when the counters cannot
be reached ``BudgetUnavailable`` is raised and the caller refuses the call.

Interface::

    budget = QueryBudget(key)                       # limits from settings, or pass max_calls=, max_rows=
    reservation = budget.reserve(rows_wanted)       # one call + up to rows_wanted rows, or BudgetExhausted
    reservation.granted_rows                        # at most rows_wanted; the cap the query must honour
    reservation.settle(rows_used)                   # give back the unused rows once the result is known
    budget.remaining()                              # Remaining(calls, rows)
"""

import logging
import time
from dataclasses import dataclass

from django.conf import settings

logger = logging.getLogger(__name__)

KEY_PREFIX = "speedymesh:agentquery:budget:"
DAY_SECONDS = 24 * 3600
COUNTER_TTL = 2 * DAY_SECONDS


class BudgetExhausted(Exception):
    """The day's calls or rows are used up; ``retry_after`` is the seconds to the next UTC day."""

    def __init__(self, what: str, retry_after: int):
        super().__init__(what)
        self.what = what  # "calls" or "rows"
        self.retry_after = retry_after


class BudgetUnavailable(Exception):
    """The counters cannot be read or written."""


@dataclass(frozen=True)
class Remaining:
    calls: int
    rows: int


def _now() -> float:
    return time.time()


def _redis():
    from mcp import store

    return store.redis_client()


class QueryBudget:
    def __init__(self, key: str, *, max_calls: int | None = None, max_rows: int | None = None, client=None):
        if not isinstance(key, str) or not key:
            raise ValueError("a budget needs a non-empty key")
        self.key = key
        self.max_calls = settings.MCP_QUERY_DAILY_CALLS if max_calls is None else max_calls
        self.max_rows = settings.MCP_QUERY_DAILY_ROWS if max_rows is None else max_rows
        self._client = client

    # -- keys ---------------------------------------------------------------

    def _day(self, now: float) -> int:
        return int(now // DAY_SECONDS)

    def _retry_after(self, now: float) -> int:
        return max(int((self._day(now) + 1) * DAY_SECONDS - now), 1)

    def _names(self, now: float) -> tuple[str, str]:
        base = f"{KEY_PREFIX}{self.key}:{self._day(now)}"
        return f"{base}:calls", f"{base}:rows"

    def _redis(self):
        return self._client if self._client is not None else _redis()

    # -- operations ---------------------------------------------------------

    def reserve(self, rows_wanted: int, *, now: float | None = None) -> "Reservation":
        """Spend one call and reserve up to ``rows_wanted`` rows, or raise ``BudgetExhausted``.

        The row reservation is made with one atomic increment and corrected
        down at once when the day has fewer left, so parallel calls cannot
        together overshoot the day's rows.
        """
        if rows_wanted < 0:
            raise ValueError("rows_wanted cannot be negative")
        now = _now() if now is None else now
        calls_key, rows_key = self._names(now)
        try:
            client = self._redis()
            calls = int(client.incr(calls_key))
            client.expire(calls_key, COUNTER_TTL)
            if calls > self.max_calls:
                client.decr(calls_key)
                raise BudgetExhausted("calls", self._retry_after(now))
            if rows_wanted == 0:
                return Reservation(self, rows_key, 0, now)
            after = int(client.incrby(rows_key, rows_wanted))
            client.expire(rows_key, COUNTER_TTL)
            before = after - rows_wanted
            granted = max(0, min(rows_wanted, self.max_rows - before))
            if granted < rows_wanted:
                client.decrby(rows_key, rows_wanted - granted)
            if granted == 0:
                client.decr(calls_key)  # a refused call is not a spent call; the empty rows are the refusal
                raise BudgetExhausted("rows", self._retry_after(now))
        except BudgetExhausted:
            raise
        except Exception as exc:
            logger.warning("the agent query budget is unavailable: %s", type(exc).__name__)
            raise BudgetUnavailable("budget counters unavailable") from exc
        return Reservation(self, rows_key, granted, now)

    def remaining(self, *, now: float | None = None) -> Remaining:
        now = _now() if now is None else now
        calls_key, rows_key = self._names(now)
        try:
            client = self._redis()
            calls = int(client.get(calls_key) or 0)
            rows = int(client.get(rows_key) or 0)
        except Exception as exc:
            raise BudgetUnavailable("budget counters unavailable") from exc
        return Remaining(max(self.max_calls - calls, 0), max(self.max_rows - rows, 0))


@dataclass
class Reservation:
    budget: QueryBudget
    rows_key: str
    granted_rows: int
    now: float
    settled: bool = False

    def settle(self, rows_used: int) -> None:
        """Give back the reserved rows the result did not use. Best effort: a failure only costs the day some rows."""
        if self.settled:
            return
        self.settled = True
        unused = self.granted_rows - max(min(int(rows_used), self.granted_rows), 0)
        if unused <= 0:
            return
        try:
            self.budget._redis().decrby(self.rows_key, unused)
        except Exception:
            logger.warning("could not return unused rows to the agent query budget")

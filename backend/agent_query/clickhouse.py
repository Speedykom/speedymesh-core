"""Core's connection to ClickHouse for assistant queries (SPEED-1992, RFC 0012).

HTTP interface, not a driver: values travel as server-side typed parameters
(``param_p0=...`` with ``{p0:Type}`` in the text), so ClickHouse parses them
and Core never formats a value into SQL. The identity is the dedicated
``speedymesh_agent`` user (``clickhouse/users.d``, ``airflow/plugins/speedymesh/agent_user.py``):
``readonly=1`` with a locked profile, SELECT only on agent-enabled tables and
columns. Core cannot change the settings, which is also why the query id and
the output format are not settings: the id is a request parameter and
``FORMAT JSONCompact`` is part of the text Core builds.

The query id carries the request id (``query_id_for``), so Core's audit row and
ClickHouse's ``system.query_log`` join on one value.

Errors never carry ClickHouse's message towards the caller; they are mapped to
a few classes (``QueryErrorKind``) and the text is only logged by Core.
"""

import logging
import re
import threading
from dataclasses import dataclass, field
from enum import Enum
from typing import Mapping

import requests
from django.conf import settings

logger = logging.getLogger(__name__)

_QUERY_ID_UNSAFE = re.compile(r"[^A-Za-z0-9_.-]")
_CODE = re.compile(r"Code:\s*(\d+)")


class QueryErrorKind(str, Enum):
    UNAVAILABLE = "unavailable"  # table or grant not there (a reload is under way), server down: retry
    COLUMN_MISSING = "column_missing"  # the live table lacks a column the contract has
    TOO_EXPENSIVE = "too_expensive"  # timeout, rows, bytes or memory limit
    BUSY = "busy"  # too many simultaneous queries
    REJECTED = "rejected"  # anything else ClickHouse refused: a bug of Core's builder or a bad value


# ClickHouse error codes. https://github.com/ClickHouse/ClickHouse/blob/master/src/Common/ErrorCodes.cpp
_KIND_BY_CODE = {
    60: QueryErrorKind.UNAVAILABLE,  # UNKNOWN_TABLE: the table is dropped and recreated on every load
    81: QueryErrorKind.UNAVAILABLE,  # UNKNOWN_DATABASE
    497: QueryErrorKind.UNAVAILABLE,  # ACCESS_DENIED: grants not applied (yet)
    516: QueryErrorKind.UNAVAILABLE,  # AUTHENTICATION_FAILED
    210: QueryErrorKind.UNAVAILABLE,  # NETWORK_ERROR
    209: QueryErrorKind.UNAVAILABLE,  # SOCKET_TIMEOUT
    47: QueryErrorKind.COLUMN_MISSING,  # UNKNOWN_IDENTIFIER
    159: QueryErrorKind.TOO_EXPENSIVE,  # TIMEOUT_EXCEEDED
    160: QueryErrorKind.TOO_EXPENSIVE,  # TOO_SLOW
    158: QueryErrorKind.TOO_EXPENSIVE,  # TOO_MANY_ROWS
    307: QueryErrorKind.TOO_EXPENSIVE,  # TOO_MANY_BYTES
    241: QueryErrorKind.TOO_EXPENSIVE,  # MEMORY_LIMIT_EXCEEDED
    396: QueryErrorKind.TOO_EXPENSIVE,  # TOO_MANY_ROWS_OR_BYTES
    202: QueryErrorKind.BUSY,  # TOO_MANY_SIMULTANEOUS_QUERIES
}


class ClickHouseError(Exception):
    """A failed query. ``kind`` is safe to act on; ``detail`` (ClickHouse's text) is for logs only."""

    def __init__(self, kind: QueryErrorKind, *, code: int | None = None, detail: str = ""):
        super().__init__(f"clickhouse {kind.value} (code {code})")
        self.kind = kind
        self.code = code
        self.detail = detail

    @property
    def retryable(self) -> bool:
        return self.kind in (QueryErrorKind.UNAVAILABLE, QueryErrorKind.BUSY)


@dataclass(frozen=True)
class QueryResult:
    columns: list[tuple[str, str]]  # (name, ClickHouse type) per output column, in order
    rows: list[list]
    rows_read: int = 0
    bytes_read: int = 0
    query_id: str = ""
    extra: dict = field(default_factory=dict)


def query_id_for(request_id: object, sequence: int = 0) -> str:
    """The ClickHouse query id of a request: ``smq-<request id>-<n>``, safe characters only, bounded."""
    cleaned = _QUERY_ID_UNSAFE.sub("_", str(request_id or "no-request-id"))[:64]
    return f"smq-{cleaned}-{sequence}"


def escape_string_parameter(value: str) -> str:
    """A string as ClickHouse reads a ``String`` query parameter (the Escaped text format).

    Backslash, tab, newline and carriage return are the characters that format
    treats specially; a NUL never reaches here (the request model refuses it).
    """
    return value.replace("\\", "\\\\").replace("\t", "\\t").replace("\n", "\\n").replace("\r", "\\r")


_slots_lock = threading.Lock()
_slots: dict[int, threading.BoundedSemaphore] = {}


def _slots_for(size: int) -> threading.BoundedSemaphore:
    """One process-wide semaphore per size: this process never has more than ``size`` queries running.

    ClickHouse caps the shared agent user at ``max_concurrent_queries_for_user`` across every Core process
    and answers the rest with an error; waiting a moment here turns most of that into a short queue.
    """
    with _slots_lock:
        return _slots.setdefault(size, threading.BoundedSemaphore(size))


class ClickHouseClient:
    def __init__(
        self,
        url: str,
        user: str,
        password: str,
        database: str,
        timeout: float = 15.0,
        session=None,
        concurrency: int = 0,
        queue_seconds: float = 5.0,
    ):
        self.concurrency = concurrency
        self.queue_seconds = queue_seconds
        self.url = url.rstrip("/")
        self.user = user
        self.password = password
        self.database = database
        self.timeout = timeout
        self.session = session or requests.Session()

    @classmethod
    def from_settings(cls) -> "ClickHouseClient":
        config = settings.CLICKHOUSE_AGENT
        if not (config["URL"] and config["USER"] and config["PASSWORD"] and config["DATABASE"]):
            raise ClickHouseError(
                QueryErrorKind.UNAVAILABLE, detail="the agent ClickHouse connection is not configured"
            )
        return cls(
            config["URL"],
            config["USER"],
            config["PASSWORD"],
            config["DATABASE"],
            config["TIMEOUT_SECONDS"],
            concurrency=settings.MCP_QUERY_CONCURRENCY,
            queue_seconds=settings.MCP_QUERY_QUEUE_SECONDS,
        )

    def query(self, sql: str, params: Mapping[str, str] | None = None, *, query_id: str) -> QueryResult:
        """Run one statement as the agent identity and return its rows.

        ``params`` maps ``p0``... to the text ClickHouse parses as that
        parameter's type; the caller escapes strings with ``escape_string_parameter``.
        """
        if not self.concurrency:
            return self._query(sql, params, query_id)
        slots = _slots_for(self.concurrency)
        if not slots.acquire(timeout=self.queue_seconds):
            raise ClickHouseError(QueryErrorKind.BUSY, detail="no free query slot in this process")
        try:
            return self._query(sql, params, query_id)
        finally:
            slots.release()

    def _query(self, sql: str, params: Mapping[str, str] | None, query_id: str) -> QueryResult:
        url_params = {"database": self.database, "query_id": query_id}
        url_params.update({f"param_{name}": value for name, value in (params or {}).items()})
        try:
            response = self.session.post(
                self.url + "/",
                params=url_params,
                data=(sql + "\nFORMAT JSONCompact").encode("utf-8"),
                headers={"X-ClickHouse-User": self.user, "X-ClickHouse-Key": self.password},
                timeout=self.timeout,
            )
        except requests.Timeout as exc:
            raise ClickHouseError(QueryErrorKind.TOO_EXPENSIVE, detail="client timeout") from exc
        except requests.RequestException as exc:
            raise ClickHouseError(QueryErrorKind.UNAVAILABLE, detail=type(exc).__name__) from exc
        if response.status_code != 200:
            raise self._error(response)
        try:
            body = response.json()
            meta = body["meta"]
            data = body["data"]
            statistics = body.get("statistics") or {}
            return QueryResult(
                columns=[(m["name"], m["type"]) for m in meta],
                rows=[list(row) for row in data],
                rows_read=int(statistics.get("rows_read", 0)),
                bytes_read=int(statistics.get("bytes_read", 0)),
                query_id=query_id,
            )
        except (ValueError, KeyError, TypeError) as exc:
            raise ClickHouseError(QueryErrorKind.UNAVAILABLE, detail="unreadable response") from exc

    @staticmethod
    def _error(response) -> ClickHouseError:
        text = response.text or ""
        try:
            # With a JSON output format the error travels in the body, after an empty result.
            text = str(response.json().get("exception") or text)
        except ValueError:
            pass
        text = text[:2000]
        header = response.headers.get("X-ClickHouse-Exception-Code")
        match = _CODE.search(text)
        code = int(header) if header and header.isdigit() else int(match.group(1)) if match else None
        kind = _KIND_BY_CODE.get(code)
        if kind is None:
            kind = (
                QueryErrorKind.UNAVAILABLE if response.status_code >= 500 and code is None else QueryErrorKind.REJECTED
            )
        return ClickHouseError(kind, code=code, detail=text)

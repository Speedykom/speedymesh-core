"""The four dashboard endpoints of RFC 0013 (SPEED-1993): ``/api/superset/agent/...``.

One endpoint per tool (``dashboards.list``, ``.get``, ``.charts``, ``.chart_data``). They answer MCP calls only.
Every call has already passed the resolver (allow-list, grant, gates 1 to 5, the tool declaration). The tools are
declared ``product_scope: derived`` in the catalogue, so gate 7 is settled here, on every call and without
caching, for every dataset behind the answer (``supersets.agent_visibility``); ``settle_derived`` says so, and the
resolver refuses a response that skipped it.

Superset is read as the signed-in user (the exchanged token of ``SupersetAPI``, released when the request ends):
no guest token, no SQL, no export, no thumbnail. See ``supersets.agent_client`` for the allow-list.

A dashboard that is hidden, unknown or refused by Superset answers the same ``404 NOT_FOUND``; the audit row
(``request.mcp_query``) carries the real reason and the product id, never the response.
"""

import logging
import time

from django.conf import settings
from django.http import JsonResponse

from agent_query import policy as P
from agent_query.budget import BudgetExhausted, BudgetUnavailable, QueryBudget
from agent_query.service import NOTICE, ServiceError, _fit, clean_cell, level_denial
from agent_query.views import error_response
from mcp import gates
from utils.decorators import team_org_membership_required

from . import agent_chart as C
from .agent_client import SupersetReader, SupersetReadError, list_query, parse_id, result_list, result_object
from .agent_limits import Busy, SlotsUnavailable, chart_data_slot
from .agent_visibility import AccessCheckUnavailable, Verdict, dashboard_verdict, dataset_of_stored
from .views import SupersetAPI

logger = logging.getLogger(__name__)

#: Caps of the tools (RFC 0013's table).
LIST_CAP = 25
CHARTS_CAP = 50
CHART_DATA_ROWS = 100
MAX_CHART_DATA_COLUMNS = 50
MAX_SEARCH_LENGTH = 64
MAX_TITLE_CHARACTERS = 200
MAX_PRODUCTS_LISTED = 10
TOOLS = {
    "list": "dashboards.list",
    "get": "dashboards.get",
    "charts": "dashboards.charts",
    "chart_data": "dashboards.chart_data",
}
# Superset's generic data type of a result column.
COLUMN_TYPES = {0: "number", 1: "string", 2: "time", 3: "boolean"}


def _note(request, **facts) -> None:
    """Facts for the outcome audit row (``mcp.audit.query_facts`` whitelists them): ids, counts, reasons, never values."""
    raw = getattr(request, "_request", request)
    raw.mcp_query = {**getattr(raw, "mcp_query", {}), **facts}


def _text(value: object, limit: int = MAX_TITLE_CHARACTERS) -> str | None:
    """Text from Superset for the assistant: no control or format characters, shortened. Always untrusted."""
    if not isinstance(value, str):
        return None
    cleaned = clean_cell(value)
    return cleaned[:limit] if isinstance(cleaned, str) else None


def _portal_path(dashboard_id: int) -> str:
    # The portal page of a dashboard, the path Core's lineage graph uses too. A link, never an image.
    return f"/dashboards/{dashboard_id}"


class DashboardEndpoint(SupersetAPI):
    """Base of the four endpoints; a subclass names its ``tool_action``."""

    keycloak_scopes = {"GET": "dashboard:read"}
    tool_action = ""

    # -- shared answers -----------------------------------------------------------

    def _refuse(self, request, code: str, message: str, status: int, **extra) -> JsonResponse:
        _note(request, action=self.tool_action, refused=code)
        return error_response(request, ServiceError(code, message, status, **extra))

    def _not_found(self, request, what: str, verdict: Verdict | None = None, reason: str = "") -> JsonResponse:
        """The one answer for a hidden, refused or unknown object: byte for byte the same in every case."""
        facts = {
            "action": self.tool_action,
            "refused": "NOT_FOUND",
            "denial_reason": reason or (verdict.reason if verdict else ""),
        }
        if verdict is not None:
            facts["products_checked"] = verdict.products_checked
            if verdict.denied_product:
                facts["denied_product"] = verdict.denied_product
        _note(request, **{k: v for k, v in facts.items() if v not in ("", None)})
        return error_response(request, ServiceError("NOT_FOUND", f"{what} not found.", 404))

    def _unavailable(self, request) -> JsonResponse:
        return self._refuse(
            request, "SUPERSET_UNAVAILABLE", "Superset could not be read right now, please retry.", 503, retryable=True
        )

    def _gate(self, request):
        """The MCP context, or the refusal to answer. The resolver set ``request.mcp`` after gates 1 to 5."""
        mcp = getattr(request._request, "mcp", None)
        if mcp is None:
            return None, self._refuse(
                request, "MCP_REQUIRED", "These endpoints answer assistants through the MCP server only.", 403
            )
        if mcp.tool != TOOLS[self.tool_action]:
            return None, self._refuse(
                request, "MCP_TOOL_MISMATCH", "The declared tool does not match this endpoint.", 403
            )
        return mcp, None

    def _reader(self) -> SupersetReader:
        return SupersetReader(self.authorize({"Content-Type": "application/json"}))

    def _json(self, request, body: dict) -> JsonResponse:
        body["request_id"] = getattr(request._request, "request_id", None)
        response = JsonResponse(body)
        response["Cache-Control"] = "no-store"
        return response

    @staticmethod
    def _untrusted(body: dict) -> dict:
        return {"untrusted_data": True, "notice": NOTICE, **body}

    def _verdict(
        self, request, reader, dashboard_id: int, what: str = "Dashboard"
    ) -> tuple[Verdict | None, JsonResponse | None]:
        """Gate 7 for every dataset behind the dashboard, now. ``(None, response)`` when the call cannot go on."""
        try:
            verdict = dashboard_verdict(request, reader, dashboard_id)
        except AccessCheckUnavailable:
            return None, self._refuse(
                request,
                "PERMISSION_CHECK_UNAVAILABLE",
                "Access could not be confirmed, please retry.",
                503,
                retryable=True,
            )
        except SupersetReadError:
            return None, self._unavailable(request)
        # Decided, whatever the verdict: the answer below is a deliberate one.
        gates.settle_derived(request)
        _note(request, products_checked=verdict.products_checked, dashboard_id=str(dashboard_id))
        if not verdict.visible:
            return None, self._not_found(request, what, verdict)
        return verdict, None

    def _favourites(self, reader, ids: list[int]) -> dict[int, bool]:
        """Favourite flags for these dashboards, as the user. Best effort: a failure leaves the flag out."""
        if not ids:
            return {}
        try:
            body = reader.get("/dashboard/favorite_status/", {"q": "[" + ",".join(str(i) for i in ids) + "]"})
            rows = result_list(body, "/dashboard/favorite_status/")
        except SupersetReadError:
            return {}
        return {
            row["id"]: row["value"] for row in rows if parse_id(row.get("id")) and isinstance(row.get("value"), bool)
        }

    def _summary(self, dashboard_id: int, title: object, published: object, verdict: Verdict, chart_count, favourite):
        names = sorted({_text(r.product.name, 120) or "" for r in verdict.products()})[:MAX_PRODUCTS_LISTED]
        return {
            "id": dashboard_id,
            "title": _text(title),
            "published": published if isinstance(published, bool) else None,
            "favourite": favourite,
            "chart_count": chart_count,
            "products": [n for n in names if n],
            "portal_path": _portal_path(dashboard_id),
        }


class ListDashboardsView(DashboardEndpoint):
    tool_action = "list"

    @team_org_membership_required
    def get(self, request, query=None):
        mcp, refusal = self._gate(request)
        if refusal:
            return refusal
        if query is not None and (not query.strip() or len(query) > MAX_SEARCH_LENGTH):
            return self._refuse(request, "BAD_REQUEST", "The search words are empty or too long.", 400)
        reader = self._reader()
        filters = [{"col": "dashboard_title", "opr": "ct", "value": query}] if query else []
        scan = max(1, settings.MCP_DASHBOARD_LIST_SCAN)
        deadline = time.monotonic() + settings.MCP_DASHBOARD_LIST_SECONDS
        page_size = min(scan, 100)
        kept: list[tuple[int, object, object, Verdict]] = []
        scanned = checked = 0
        total = None
        more = False
        try:
            page = 0
            while scanned < scan and len(kept) < LIST_CAP:
                path = "/dashboard/"
                body = reader.get(
                    path,
                    list_query(
                        filters=filters, columns=["id", "dashboard_title", "published"], page=page, page_size=page_size
                    ),
                )
                rows = result_list(body, path)
                count = body.get("count")
                total = count if isinstance(count, int) and not isinstance(count, bool) else total
                for row in rows:
                    if scanned >= scan or len(kept) >= LIST_CAP or time.monotonic() > deadline:
                        more = True
                        break
                    scanned += 1
                    dashboard_id = parse_id(row.get("id"))
                    if dashboard_id is None:
                        continue
                    verdict = dashboard_verdict(request, reader, dashboard_id)
                    checked += verdict.products_checked
                    if verdict.visible:
                        kept.append((dashboard_id, row.get("dashboard_title"), row.get("published"), verdict))
                if more or len(rows) < page_size:
                    break
                page += 1
            more = more or (total is not None and scanned < total)
        except AccessCheckUnavailable:
            return self._refuse(
                request,
                "PERMISSION_CHECK_UNAVAILABLE",
                "Access could not be confirmed, please retry.",
                503,
                retryable=True,
            )
        except SupersetReadError:
            # A partial list would pass for a complete one.
            return self._unavailable(request)
        gates.settle_derived(request)
        favourites = self._favourites(reader, [k[0] for k in kept])
        items = [
            self._summary(i, title, published, verdict, len(verdict.charts), favourites.get(i))
            for i, title, published, verdict in kept
        ]
        _note(request, action="list", products_checked=checked, row_count=len(items), rows_returned=len(items))
        return self._json(
            request,
            self._untrusted({"result": items, "count": len(items), "cap": LIST_CAP, "truncated": more}),
        )


class GetDashboardView(DashboardEndpoint):
    tool_action = "get"

    @team_org_membership_required
    def get(self, request, dashboard_id):
        mcp, refusal = self._gate(request)
        if refusal:
            return refusal
        if parse_id(dashboard_id) is None:
            return self._not_found(request, "Dashboard", reason="bad_id")
        reader = self._reader()
        verdict, refusal = self._verdict(request, reader, dashboard_id)
        if refusal:
            return refusal
        path = f"/dashboard/{dashboard_id}"
        try:
            record = result_object(reader.get(path), path)
        except SupersetReadError as exc:
            if exc.kind == SupersetReadError.UNAVAILABLE:
                return self._unavailable(request)
            return self._not_found(request, "Dashboard", reason="dashboard_unreadable")
        summary = self._summary(
            dashboard_id,
            record.get("dashboard_title"),
            record.get("published"),
            verdict,
            len(verdict.charts),
            self._favourites(reader, [dashboard_id]).get(dashboard_id),
        )
        # Superset names the last-changed time ``changed_on_utc`` or ``changed_on`` depending on the version.
        changed = record.get("changed_on_utc") or record.get("changed_on")
        summary["last_changed"] = _text(changed, 40)
        _note(request, action="get", row_count=1, rows_returned=1)
        return self._json(request, self._untrusted(summary))


class DashboardChartsView(DashboardEndpoint):
    tool_action = "charts"

    @team_org_membership_required
    def get(self, request, dashboard_id):
        mcp, refusal = self._gate(request)
        if refusal:
            return refusal
        if parse_id(dashboard_id) is None:
            return self._not_found(request, "Dashboard", reason="bad_id")
        reader = self._reader()
        verdict, refusal = self._verdict(request, reader, dashboard_id)
        if refusal:
            return refusal
        charts = verdict.charts
        try:
            items = [self._chart(reader, verdict, chart) for chart in charts[:CHARTS_CAP]]
        except SupersetReadError as exc:
            if exc.kind == SupersetReadError.UNAVAILABLE:
                return self._unavailable(request)
            return self._not_found(request, "Dashboard", verdict, "dashboard_unreadable")
        _note(request, action="charts", row_count=len(items), rows_returned=len(items))
        return self._json(
            request,
            self._untrusted(
                {
                    "dashboard_id": dashboard_id,
                    "result": items,
                    "count": len(items),
                    "cap": CHARTS_CAP,
                    "truncated": len(charts) > CHARTS_CAP,
                }
            ),
        )

    def _chart(self, reader, verdict: Verdict, chart: dict) -> dict:
        """One chart of a visible dashboard; the verdict has already tied it to a dataset the checks covered."""
        chart_id = parse_id(chart.get("id"))
        resolved = verdict.datasets[verdict.chart_dataset[chart_id]]
        # Which columns a chart reads is known only from the saved query: read it, and show the labels only
        # when the owner's column rules allow the chart (the labels would name hidden columns otherwise).
        path = f"/chart/{chart_id}"
        stored = result_object(reader.get(path), path)
        shape = C.analyze(stored.get("params"), stored.get("query_context"))
        withheld = not C.column_verdict(resolved.policy, shape).ok
        item = {
            "id": chart_id,
            "name": _text(chart.get("slice_name")),
            "chart_type": _text(chart.get("viz_type"), 64),
            "product": _text(resolved.product.name, 120),
            "metrics": [] if withheld else C.clean_labels(shape.metric_labels),
            "dimensions": [] if withheld else C.clean_labels(shape.dimension_labels),
            "time_range": None if withheld else shape.time_range,
        }
        if withheld:
            item["labels_withheld"] = True
        return item


class ChartDataView(DashboardEndpoint):
    """Run the query saved with a chart, as the user, under the data owner's level and column rules."""

    keycloak_scopes = {"GET": "chart:read"}
    tool_action = "chart_data"

    @team_org_membership_required
    def get(self, request, dashboard_id, chart_id):
        mcp, refusal = self._gate(request)
        if refusal:
            return refusal
        if not settings.MCP_DASHBOARD_DATA_ENABLED:
            return self._refuse(
                request,
                "MCP_DASHBOARD_DATA_DISABLED",
                "Chart data for assistants is switched off on this platform.",
                403,
            )
        if parse_id(dashboard_id) is None or parse_id(chart_id) is None:
            return self._not_found(request, "Chart", reason="bad_id")
        _note(request, action="chart_data", chart_id=str(chart_id))
        reader = self._reader()
        verdict, refusal = self._verdict(request, reader, dashboard_id, "Chart")
        if refusal:
            # The dashboard is hidden: so is its chart, with the words of an unknown chart.
            return refusal
        try:
            resolved, stored = self._find_chart(reader, verdict, chart_id)
        except SupersetReadError as exc:
            if exc.kind == SupersetReadError.UNAVAILABLE:
                return self._unavailable(request)
            return self._not_found(request, "Chart", verdict, "chart_unreadable")
        if resolved is None:
            return self._not_found(request, "Chart", verdict, "chart_not_on_dashboard")
        policy = resolved.policy
        shape = C.analyze(stored.get("params"), stored.get("query_context"))
        action = P.ACTION_QUERY if shape.raw else P.ACTION_AGGREGATE
        _note(request, level=policy.level, raw_mode=shape.raw)
        # The owner's level. Raw (or undeterminable) needs ``rows``; refused without values, audited.
        if denial := level_denial(policy, action):
            _note(request, refused=denial.code)
            if denial.refused_by:
                _note(request, refused_by=denial.refused_by)
            return error_response(request, denial)
        if shape.datasource != (dataset_of_stored(stored), "table"):
            # The saved query would run on a dataset other than the one the chart was judged by.
            _note(request, refused="CHART_DATA_NOT_AVAILABLE", denial_reason="datasource_mismatch")
            return error_response(
                request,
                ServiceError("CHART_DATA_NOT_AVAILABLE", "The data of this chart cannot be shown to assistants.", 403),
            )
        columns = C.column_verdict(policy, shape)
        if not columns.ok:
            _note(request, refused="CHART_DATA_NOT_AVAILABLE", denial_reason=columns.reason)
            return error_response(
                request,
                ServiceError("CHART_DATA_NOT_AVAILABLE", "The data of this chart cannot be shown to assistants.", 403),
            )
        return self._run(request, mcp, reader, dashboard_id, chart_id, resolved, shape, columns)

    def _find_chart(self, reader, verdict: Verdict, chart_id: int):
        """The stored chart and the product behind it, or ``(None, None)`` when the chart is not on the dashboard."""
        dataset_id = verdict.chart_dataset.get(chart_id)
        if dataset_id is None:
            return None, None
        path = f"/chart/{chart_id}"
        stored = result_object(reader.get(path), path)
        if dataset_of_stored(stored) != dataset_id:
            # The chart now reads another dataset than the dashboard listing said.
            return None, None
        return verdict.datasets[dataset_id], stored

    def _run(self, request, mcp, reader, dashboard_id, chart_id, resolved, shape, columns) -> JsonResponse:
        budget = QueryBudget(mcp.grant)
        try:
            with chart_data_slot(mcp.grant):
                result = self._budgeted(request, budget, reader, chart_id, resolved, shape, columns)
        except Busy:
            return self._refuse(
                request,
                "CHART_DATA_BUSY",
                "Too many chart reads are running for this connection, please retry in a moment.",
                429,
                retryable=True,
                retry_after=2,
            )
        except SlotsUnavailable:
            return self._refuse(
                request, "BUDGET_UNAVAILABLE", "The query limits cannot be read, please retry.", 503, retryable=True
            )
        if isinstance(result, JsonResponse):
            return result
        result.update(
            {
                "dashboard_id": dashboard_id,
                "chart_id": chart_id,
                "data_as_of": as_of(resolved),
                "product": _text(resolved.product.name, 120),
            }
        )
        # How many groups were held back goes to the audit row only: with a filter it would confirm one person.
        suppressed = result.pop("suppressed_groups", None)
        _note(
            request,
            row_count=result["row_count"],
            rows_returned=len(result["rows"]),
            truncated=result["truncated"],
            **({} if suppressed is None else {"suppressed_groups": suppressed}),
        )
        return self._json(request, result)

    def _budgeted(self, request, budget, reader, chart_id, resolved, shape, columns):
        """Charge the 1992 budget (rows count against the same day as the query tools), run, settle."""
        try:
            reservation = budget.reserve(CHART_DATA_ROWS)
        except BudgetExhausted as exc:
            return self._refuse(
                request,
                "QUERY_BUDGET_EXHAUSTED",
                f"The day's {exc.what} for assistant queries are used up.",
                429,
                retryable=True,
                retry_after=exc.retry_after,
            )
        except BudgetUnavailable:
            return self._refuse(
                request, "BUDGET_UNAVAILABLE", "The query budget cannot be read, please retry.", 503, retryable=True
            )
        used = 0
        try:
            answer = self._answer(request, reader, chart_id, resolved, shape, columns, reservation.granted_rows)
            if not isinstance(answer, JsonResponse):
                used = len(answer["rows"])
        finally:
            reservation.settle(used)
        if not isinstance(answer, JsonResponse):
            try:
                remaining = budget.remaining()
                answer["budget"] = {"calls_remaining": remaining.calls, "rows_remaining": remaining.rows}
            except Exception:
                logger.warning("the query budget could not be read after a chart read")
        return answer

    def _answer(self, request, reader, chart_id, resolved, shape, columns, granted):
        """Superset's answer to the saved query, shrunk to what the owner's rules allow. A dict, or an error response."""
        policy = resolved.policy
        path = f"/chart/{chart_id}/data/"
        try:
            reply = reader.get(path, {"format": "json"}, timeout=settings.MCP_CHART_DATA_TIMEOUT_SECONDS)
            results = reply.get("result")
        except SupersetReadError as exc:
            if exc.kind == SupersetReadError.UNAVAILABLE:
                return self._unavailable(request)
            return self._refuse(request, "CHART_DATA_FAILED", "The chart's query could not be run.", 502)
        # Only one query, and only the fields read below; the compiled SQL and the rest of Superset's answer stay here.
        if not isinstance(results, list) or len(results) != 1 or not isinstance(results[0], dict):
            return self._refuse(request, "CHART_DATA_FAILED", "The chart's query could not be run.", 502)
        result = results[0]
        names, data = result.get("colnames"), result.get("data")
        types = result.get("coltypes") if isinstance(result.get("coltypes"), list) else []
        if (
            result.get("error")
            or not isinstance(names, list)
            or not all(isinstance(n, str) for n in names)
            or not isinstance(data, list)
            or not all(isinstance(r, dict) for r in data)
        ):
            return self._refuse(request, "CHART_DATA_FAILED", "The chart's query could not be run.", 502)
        if len(names) > MAX_CHART_DATA_COLUMNS:
            _note(request, refused="CHART_DATA_NOT_AVAILABLE", denial_reason="too_many_columns")
            return error_response(
                request,
                ServiceError("CHART_DATA_NOT_AVAILABLE", "The data of this chart cannot be shown to assistants.", 403),
            )
        sources = dict(shape.sources)
        if columns.masked and any(name not in sources for name in names):
            # An output column that cannot be tied to the column it reads could be a masked one.
            _note(request, refused="CHART_DATA_NOT_AVAILABLE", denial_reason="unattributed_column")
            return error_response(
                request,
                ServiceError("CHART_DATA_NOT_AVAILABLE", "The data of this chart cannot be shown to assistants.", 403),
            )
        masked_indexes = {i for i, name in enumerate(names) if sources.get(name) in columns.masked}
        rows = [[row.get(name) for name in names] for row in data]
        read = len(rows)
        suppressed = None
        incomplete = False
        if policy.sensitive:
            suppressed = 0
            floor = max(policy.min_group_size, 1)
            if shape.raw:
                if read < floor:
                    suppressed, rows = read, []
            else:
                labels = list(dict.fromkeys(shape.count_labels))
                if not labels or any(label not in names for label in labels):
                    _note(request, refused="CHART_DATA_NOT_AVAILABLE", denial_reason="no_group_size")
                    return error_response(
                        request,
                        ServiceError(
                            "CHART_DATA_NOT_AVAILABLE", "The data of this chart cannot be shown to assistants.", 403
                        ),
                    )
                # Every COUNT must reach the minimum: COUNT(*) of 10 next to COUNT(col) of 1 is one person.
                for label in labels:
                    thinned = P.suppress_small_groups(rows, names.index(label), policy.min_group_size)
                    rows = thinned.kept
                    suppressed += thinned.dropped
                incomplete = bool(shape.row_limit and read >= shape.row_limit)
        cap = min(CHART_DATA_ROWS, granted)
        truncated = len(rows) > cap or (isinstance(result.get("rowcount"), int) and result["rowcount"] > read)
        rows = rows[:cap]
        rows = [[P.MASK if i in masked_indexes else clean_cell(cell) for i, cell in enumerate(row)] for row in rows]
        rows, fitted = _fit(rows, settings.MCP_QUERY_MAX_RESPONSE_BYTES)
        body = self._untrusted(
            {
                "mode": "raw" if shape.raw else "aggregated",
                "columns": [
                    {"name": clean_cell(name), "type": COLUMN_TYPES.get(types[i]) if i < len(types) else None}
                    for i, name in enumerate(names)
                ],
                "rows": rows,
                "row_count": len(rows),
                "cap": CHART_DATA_ROWS,
                "truncated": truncated or fitted,
                "masked_columns": [clean_cell(names[i]) for i in sorted(masked_indexes)],
                "cached_at": _text(result.get("cached_dttm"), 40),
            }
        )
        if suppressed is not None:
            body["suppressed_groups"] = suppressed
            body["min_group_size"] = policy.min_group_size
            body["suppression_incomplete"] = incomplete
        return body


def as_of(resolved) -> str | None:
    """The data's freshness: the product's last update date, as the query tools say it (``as_of``)."""
    updated = resolved.product.last_update
    return updated.isoformat() if updated else None

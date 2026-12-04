"""What a saved Superset chart reads and how (SPEED-1993, RFC 0013). Pure functions, no I/O.

The assistant never writes a query: ``dashboards.chart_data`` runs the query saved with the chart. Core
therefore has to decide, from the saved chart alone, three things the data owner's settings turn on:

* **raw or aggregated.** A chart whose query returns table rows (``query_mode: raw``, no metrics) is raw and needs
  the owner's level ``rows``; an aggregated one needs ``aggregates`` (``agent_query.policy``). Anything that
  cannot be told, a missing or unreadable query context or viz type, counts as raw: the stricter level wins.
* **which columns it depends on.** Selected, grouped, aggregated, filtered or sorted columns. On every
  product, a chart that depends on a hidden column, or on a column the contract does not list, is
  refused; a masked column may only be selected by a raw chart and comes back as ``****``.
* **whether the answer can be thinned.** On a sensitive product, groups under ``k`` are dropped
  (``agent_query.policy.suppress_small_groups``); that needs a plain COUNT among the metrics, and no other metric (a MAX, MIN or SUM shows a value).

The analysis reads the stored ``query_context`` (what actually runs) and falls back to ``params`` only for the
labels the ``dashboards.charts`` tool shows. Anything it cannot name, a SQL expression, a saved metric other than
``count``, free ``where`` or ``having`` text, a column computed by an expression, makes the chart ``opaque``,
which is refused on every product. Fail closed, never guess.
"""

import json
from dataclasses import dataclass, field

from agent_query.policy import HIDDEN, MASKED, ProductPolicy

from .agent_client import parse_id

MAX_LABELS = 30
MAX_LABEL_CHARACTERS = 120
MAX_TIME_RANGE_CHARACTERS = 100


def loads_object(value: object) -> dict | None:
    """A JSON object from a string (or an object already), or None for anything else."""
    if isinstance(value, dict):
        return value
    if isinstance(value, str) and value.strip():
        try:
            parsed = json.loads(value)
        except ValueError:
            return None
        return parsed if isinstance(parsed, dict) else None
    return None


@dataclass(frozen=True)
class ChartShape:
    raw: bool
    #: True when the stored query context was read; without it nothing about the query is known.
    from_context: bool
    opaque: bool
    selected: frozenset[str] = frozenset()
    aggregated: frozenset[str] = frozenset()
    constrained: frozenset[str] = frozenset()
    count_labels: tuple[str, ...] = ()
    #: Some metric is not a COUNT (a MAX, MIN, SUM, AVG, ...): it can show one person's value.
    value_metric: bool = False
    metric_labels: tuple[str, ...] = ()
    dimension_labels: tuple[str, ...] = ()
    row_limit: int | None = None
    #: The dataset the saved query runs on, ``(id, type)``; ``(None, None)`` when the query context does not say.
    datasource: tuple[int | None, str | None] = (None, None)
    #: Output label of each selected column -> the column it reads.
    sources: tuple[tuple[str, str], ...] = ()
    time_range: str | None = None
    viz_type: str | None = None
    columns: frozenset[str] = field(init=False, default=frozenset())

    def __post_init__(self):
        object.__setattr__(self, "columns", self.selected | self.aggregated | self.constrained)


# ---- reading the pieces -------------------------------------------------------------


class _Collect:
    """What one pass over a saved query finds."""

    def __init__(self):
        self.opaque = False
        self.selected: set[str] = set()
        self.aggregated: set[str] = set()
        self.constrained: set[str] = set()
        self.count_labels: list[str] = []
        # A metric other than COUNT: it shows a value, not a group size.
        self.value_metric = False
        self.metric_labels: list[str] = []
        self.dimension_labels: list[str] = []
        # Output label of a selected column -> the column it reads (a label may differ from the name).
        self.sources: dict[str, str] = {}

    def column(self, item: object) -> str | None:
        """The plain column name of a column reference, or None (and ``opaque``) when it is an expression."""
        if isinstance(item, str) and item:
            return item
        if isinstance(item, dict):
            name = item.get("column_name")
            if isinstance(name, str) and name and item.get("expressionType") != "SQL":
                return name
            expression = item.get("sqlExpression")
            if item.get("isColumnReference") is True and isinstance(expression, str) and expression:
                return expression
        self.opaque = True
        return None

    def metric(self, item: object) -> str | None:
        """Take one metric; return its label."""
        if isinstance(item, str):
            if item == "count":
                self.count_labels.append(item)
            else:
                # A saved metric: its SQL lives in the dataset and may read any column.
                self.opaque = True
            return item
        if not isinstance(item, dict) or item.get("expressionType") != "SIMPLE":
            self.opaque = True
            return item.get("label") if isinstance(item, dict) and isinstance(item.get("label"), str) else None
        aggregate = str(item.get("aggregate") or "").upper()
        column = item.get("column")
        name = column.get("column_name") if isinstance(column, dict) else None
        if not aggregate or (not isinstance(name, str) or not name):
            if aggregate != "COUNT":
                self.opaque = True
        elif name != "*":
            self.aggregated.add(name)
        if aggregate != "COUNT":
            self.value_metric = True
        label = item.get("label") if isinstance(item.get("label"), str) and item.get("label") else None
        label = label or f"{aggregate}({name or '*'})"
        if aggregate == "COUNT":
            self.count_labels.append(label)
        return label

    def filter(self, item: object) -> None:
        if not isinstance(item, dict) or item.get("expressionType") == "SQL":
            self.opaque = True
            return
        name = self.column(item.get("col", item.get("subject")))
        if name:
            self.constrained.add(name)

    def order(self, item: object, metric_labels: list[str]) -> None:
        key = item[0] if isinstance(item, (list, tuple)) and item else item
        if isinstance(key, str):
            if key not in metric_labels:
                self.constrained.add(key)
            return
        if isinstance(key, dict) and ("aggregate" in key or key.get("expressionType") in ("SIMPLE", "SQL")):
            probe = _Collect()
            label = probe.metric(key)
            self.opaque = self.opaque or probe.opaque
            self.value_metric = self.value_metric or probe.value_metric
            if label not in metric_labels:
                self.aggregated |= probe.aggregated
            return
        name = self.column(key)
        if name:
            self.constrained.add(name)


def _label(item: object, name: str | None) -> str | None:
    if isinstance(item, dict) and isinstance(item.get("label"), str) and item["label"]:
        return item["label"]
    return name


def _text(value: object, limit: int) -> str | None:
    return value.strip()[:limit] if isinstance(value, str) and value.strip() else None


def _form_says_raw(form_data: dict) -> bool:
    """Whether ``params`` describe a raw chart, or say too little to tell (which counts as raw)."""
    viz = form_data.get("viz_type")
    if not isinstance(viz, str) or not viz:
        return True
    mode = form_data.get("query_mode")
    if viz == "table":
        return mode != "aggregate"
    if mode == "raw" or form_data.get("all_columns"):
        return True
    return not (form_data.get("metrics") or form_data.get("metric"))


def _datasource(context: dict | None) -> tuple[int | None, str | None]:
    source = context.get("datasource") if context else None
    if not isinstance(source, dict):
        return (None, None)
    kind = source.get("type")
    return (parse_id(source.get("id")), kind if isinstance(kind, str) else None)


def analyze(params: object, query_context: object) -> ChartShape:
    """The shape of a chart from its stored ``params`` and ``query_context`` (JSON strings or objects)."""
    form_data = loads_object(params) or {}
    context = loads_object(query_context)
    queries = context.get("queries") if context else None
    usable = isinstance(queries, list) and bool(queries) and all(isinstance(q, dict) for q in queries)
    seen = _Collect()
    raw = _form_says_raw(form_data)
    row_limit = None
    if usable:
        for query in queries:
            metrics = query.get("metrics") if isinstance(query.get("metrics"), list) else []
            if not metrics:
                raw = True
            labels: list[str] = []
            for metric in metrics:
                if (label := seen.metric(metric)) is not None:
                    labels.append(label)
            seen.metric_labels.extend(labels)
            columns = query.get("columns") if isinstance(query.get("columns"), list) else []
            for column in columns:
                if (name := seen.column(column)) is not None:
                    seen.selected.add(name)
                    seen.dimension_labels.append(_label(column, name) or name)
                    seen.sources[_label(column, name) or name] = name
            for flt in query.get("filters") if isinstance(query.get("filters"), list) else []:
                seen.filter(flt)
            for order in query.get("orderby") if isinstance(query.get("orderby"), list) else []:
                seen.order(order, labels)
            extras = query.get("extras") if isinstance(query.get("extras"), dict) else {}
            if any(isinstance(extras.get(k), str) and extras[k].strip() for k in ("where", "having")):
                seen.opaque = True
            if isinstance(query.get("granularity"), str) and query["granularity"]:
                seen.constrained.add(query["granularity"])
            limit = query.get("row_limit")
            if isinstance(limit, int) and not isinstance(limit, bool) and limit > 0:
                row_limit = limit if row_limit is None else min(row_limit, limit)
    else:
        # No query context: Superset cannot run the chart's data either, and nothing says what it reads.
        raw = True
        seen.opaque = True
        metrics = list(form_data.get("metrics") or [])
        if form_data.get("metric"):
            metrics.append(form_data["metric"])
        for metric in metrics:
            probe = _Collect()
            if (label := probe.metric(metric)) is not None:
                seen.metric_labels.append(label)
        for key in ("groupby", "columns", "all_columns"):
            value = form_data.get(key)
            for item in value if isinstance(value, list) else []:
                probe = _Collect()
                if (name := probe.column(item)) is not None:
                    seen.dimension_labels.append(_label(item, name) or name)
        if isinstance(form_data.get("x_axis"), str) and form_data["x_axis"]:
            seen.dimension_labels.append(form_data["x_axis"])
    return ChartShape(
        raw=raw,
        from_context=usable,
        opaque=seen.opaque or not usable,
        selected=frozenset(seen.selected),
        aggregated=frozenset(seen.aggregated),
        constrained=frozenset(seen.constrained),
        count_labels=tuple(seen.count_labels),
        value_metric=seen.value_metric,
        metric_labels=tuple(seen.metric_labels),
        dimension_labels=tuple(seen.dimension_labels),
        row_limit=row_limit,
        datasource=_datasource(context),
        sources=tuple(seen.sources.items()),
        time_range=_text(form_data.get("time_range"), MAX_TIME_RANGE_CHARACTERS),
        viz_type=_text(form_data.get("viz_type"), 64),
    )


# ---- the data owner's rules ---------------------------------------------------------


@dataclass(frozen=True)
class ColumnVerdict:
    ok: bool
    #: Why not; for the audit row only. The client is told "not available".
    reason: str = ""
    #: Selected columns of a raw chart that come back as ``****``.
    masked: frozenset[str] = frozenset()


def column_verdict(policy: ProductPolicy, shape: ChartShape) -> ColumnVerdict:
    """The same column rules as the query tools (``agent_query.policy``) applied to a saved chart.

    Defaults picked for the open points of RFC 0013: a chart that depends on a hidden column is refused
    (not partly shown), and so is one that groups, aggregates, filters or sorts a masked column. A column the
    contract does not list is absent, as for the query tools, whatever the product's other columns allow; so a
    chart on any product is judged here, also where every listed column is visible. On a sensitive product an
    aggregated chart may only count: a value metric is refused.
    """
    if shape.opaque or not shape.from_context:
        return ColumnVerdict(False, "opaque_chart")
    masked: set[str] = set()
    for name in shape.columns:
        column = policy.column(name)
        if column is None or column.visibility == HIDDEN:
            return ColumnVerdict(False, "hidden_column")
        if column.visibility == MASKED:
            if not shape.raw or name in shape.aggregated or name in shape.constrained:
                return ColumnVerdict(False, "masked_column")
            masked.add(name)
    if policy.sensitive and not shape.raw:
        if not shape.count_labels:
            return ColumnVerdict(False, "no_group_size")
        # A group of ten can hold one non-null value, so a MAX, MIN or SUM next to the COUNT shows one person's value.
        if shape.value_metric:
            return ColumnVerdict(False, "value_metric")
    return ColumnVerdict(True, masked=frozenset(masked))


def clean_labels(labels: tuple[str, ...]) -> list[str]:
    """Labels for the assistant: at most ``MAX_LABELS``, each shortened. The caller marks them untrusted."""
    return [label[:MAX_LABEL_CHARACTERS] for label in labels[:MAX_LABELS] if isinstance(label, str)]

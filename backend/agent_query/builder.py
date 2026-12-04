"""From a typed request to one parameterised ClickHouse SELECT (SPEED-1992, RFC 0012).

``required_columns`` checks every column of a request against the owner's
policy; ``build`` then writes the statement against the live column types. The
statement is assembled from fixed words, identifiers that went through
``agent_query.quoting`` (the table from the product record, the columns from
the contract policy, each one also present in the live table) and parameter
placeholders ``{pN:Type}`` whose types come from ``agent_query.types``. A value
is never placed in the text; it travels as ``param_pN``.

Never in the text: caller-chosen aliases (the output labels are applied by
position after ClickHouse answers, so an alias can neither shadow a column nor
reach ClickHouse), joins, subqueries, expressions, ``OFFSET``, or anything of a
hidden or masked column. A hidden column answers exactly like an unknown one.

One table, one statement. Result shapes::

    query      SELECT cols FROM t [WHERE ..] [ORDER BY ..] LIMIT n
    aggregate  SELECT groups, aggregates [, count()] FROM t [WHERE ..] [GROUP BY groups] [ORDER BY ..] LIMIT n
    profile    SELECT count(), then per column countIf(c IS NULL), uniq(c) [, min(c), max(c)] FROM t
"""

from dataclasses import dataclass, field
from typing import Mapping

from . import types as T
from .policy import HIDDEN, MASKED, ProductPolicy
from .quoting import UnsafeIdentifierError, quote_ch, quote_ch_column
from .request_model import QuerySpec, RequestError

BUCKET_FUNCTIONS = {
    "hour": "toStartOfHour",
    "day": "toStartOfDay",
    "week": "toMonday",
    "month": "toStartOfMonth",
    "quarter": "toStartOfQuarter",
    "year": "toStartOfYear",
}
AGGREGATE_FUNCTIONS = {"sum": "sum", "avg": "avg", "min": "min", "max": "max", "count_distinct": "uniqExact"}

NOT_AVAILABLE = "COLUMN_NOT_AVAILABLE"
MASKED_CODE = "COLUMN_MASKED"
UNAVAILABLE_LIVE = "COLUMN_UNAVAILABLE"


@dataclass(frozen=True)
class Output:
    """One column of the answer, in the order the assistant gets it."""

    label: str
    role: str  # "column", "masked", "group", "aggregate"
    source: str | None  # the contract column it comes from
    type: str | None  # a coarse class (T.INT ...) or None
    sql_index: int | None  # position in the ClickHouse row; None for a masked column (a constant)
    width: int = 1  # how many ClickHouse columns it spans (a profiled column spans two to four)


@dataclass(frozen=True)
class BuiltQuery:
    sql: str
    params: dict[str, str]
    outputs: tuple[Output, ...]
    count_index: int | None  # position of the hidden group-size column, when small groups are suppressed
    fetch_limit: int
    columns_used: tuple[str, ...] = field(default_factory=tuple)


def _refuse(code: str, message: str, path: str = "") -> RequestError:
    return RequestError(message, path, code=code)


def check_column(name: str, policy: ProductPolicy, path: str, *, allow_masked: bool = False) -> str:
    """The column's name once the policy lets this request use it; else ``RequestError``.

    Unknown and hidden columns answer the same, and a name that cannot be quoted
    answers like an unknown one.
    """
    column = policy.column(name)
    if column is None or column.visibility == HIDDEN:
        raise _refuse(NOT_AVAILABLE, "unknown column, or not available to agents", path)
    if column.visibility == MASKED and not allow_masked:
        raise _refuse(MASKED_CODE, "the column is masked and cannot be used here", path)
    try:
        quote_ch_column(name)
    except UnsafeIdentifierError:
        raise _refuse(NOT_AVAILABLE, "unknown column, or not available to agents", path) from None
    return name


def required_columns(spec: QuerySpec, policy: ProductPolicy) -> list[str]:
    """Every contract column a request touches, checked against the policy, in first-use order.

    Masked columns are returned only for ``select`` (they come back as ``MASK``,
    never read), so the live-type probe never asks ClickHouse for them.
    """
    seen: dict[str, None] = {}

    def use(name: str, path: str, *, masked_ok: bool = False) -> None:
        check_column(name, policy, path, allow_masked=masked_ok)
        column = policy.column(name)
        if column is not None and column.visibility != MASKED:
            seen.setdefault(name)

    for i, name in enumerate(spec.select):
        use(name, f"select[{i}]", masked_ok=True)
    for i, name in enumerate(spec.columns):
        use(name, f"columns[{i}]")
    for i, group in enumerate(spec.group_by):
        use(group.column, f"group_by[{i}]")
    for i, aggregate in enumerate(spec.aggregates):
        if aggregate.column is not None:
            use(aggregate.column, f"aggregates[{i}].column")
    for i, item in enumerate(spec.filters):
        use(item.column, f"filters[{i}].column")
    if spec.action == "query":
        for i, order in enumerate(spec.order_by):
            use(order.target, f"order_by[{i}].column")
    return list(seen)


class _Params:
    def __init__(self):
        self.values: dict[str, str] = {}

    def add(self, info: T.TypeInfo, value: object, path: str) -> str:
        try:
            text = T.coerce(info, value)
        except T.InvalidValue as exc:
            raise RequestError(str(exc), path, code="INVALID_FILTER_VALUE") from None
        name = f"p{len(self.values)}"
        self.values[name] = text
        return f"{{{name}:{info.param_type}}}"


def _live(live: Mapping[str, T.TypeInfo], name: str, path: str) -> T.TypeInfo:
    info = live.get(name)
    if info is None:
        raise _refuse(UNAVAILABLE_LIVE, "the column is in the contract but not in the loaded table", path)
    return info


def _where(spec: QuerySpec, live: Mapping[str, T.TypeInfo], params: _Params) -> str:
    clauses = []
    for i, item in enumerate(spec.filters):
        path = f"filters[{i}]"
        info = _live(live, item.column, f"{path}.column")
        if item.op not in info.operators:
            raise _refuse("INVALID_FILTER_OPERATOR", "the operator does not apply to the column's type", f"{path}.op")
        column = quote_ch_column(item.column)
        if item.op == "is_null":
            clauses.append(f"{column} IS NULL")
        elif item.op == "is_not_null":
            clauses.append(f"{column} IS NOT NULL")
        elif item.op == "in":
            placeholders = ", ".join(params.add(info, v, f"{path}.value[{j}]") for j, v in enumerate(item.value))
            clauses.append(f"{column} IN ({placeholders})")
        elif item.op == "contains":
            clauses.append(
                f"positionCaseInsensitiveUTF8({column}, {params.add(info, item.value, f'{path}.value')}) > 0"
            )
        elif item.op == "starts_with":
            clauses.append(f"startsWith({column}, {params.add(info, item.value, f'{path}.value')})")
        else:
            symbol = {"eq": "=", "ne": "!=", "lt": "<", "lte": "<=", "gt": ">", "gte": ">="}[item.op]
            clauses.append(f"{column} {symbol} {params.add(info, item.value, f'{path}.value')}")
    return (" WHERE " + " AND ".join(clauses)) if clauses else ""


def build(spec: QuerySpec, policy: ProductPolicy, live: Mapping[str, T.TypeInfo], *, fetch_limit: int) -> BuiltQuery:
    """The statement for ``spec``. ``required_columns`` must have passed; ``live`` types every column it returned."""
    if not isinstance(fetch_limit, int) or isinstance(fetch_limit, bool) or fetch_limit < 1:
        raise ValueError("fetch_limit must be a positive integer")
    try:
        table = quote_ch(policy.table)
    except UnsafeIdentifierError:
        raise _refuse("PRODUCT_NOT_QUERYABLE", "the product's table name cannot be queried") from None
    params = _Params()
    if spec.action == "query":
        return _build_query(spec, policy, live, table, params, fetch_limit)
    if spec.action == "aggregate":
        return _build_aggregate(spec, policy, live, table, params, fetch_limit)
    if spec.action == "profile":
        return _build_profile(spec, policy, live, table, params)
    raise ValueError("unknown action")


def _order_clause(items: list[tuple[str, str]]) -> str:
    return (" ORDER BY " + ", ".join(f"{expr} {direction.upper()}" for expr, direction in items)) if items else ""


def _build_query(spec, policy, live, table, params, fetch_limit) -> BuiltQuery:
    select_sql: list[str] = []
    outputs: list[Output] = []
    for name in spec.select:
        if policy.column(name).visibility == MASKED:
            outputs.append(Output(name, "masked", name, T.STRING, None))
            continue
        info = _live(live, name, "select")
        outputs.append(Output(name, "column", name, info.klass, len(select_sql)))
        select_sql.append(quote_ch_column(name))
    if not select_sql:
        raise _refuse("NO_VISIBLE_COLUMNS", "select at least one column that is not masked", "select")
    where = _where(spec, live, params)
    order = []
    for i, item in enumerate(spec.order_by):
        info = _live(live, item.target, f"order_by[{i}].column")
        if info.klass not in T.SORTABLE:
            raise _refuse("INVALID_ORDER_BY", "the column's type cannot be ordered", f"order_by[{i}].column")
        order.append((quote_ch_column(item.target), item.direction))
    sql = f"SELECT {', '.join(select_sql)} FROM {table}{where}{_order_clause(order)} LIMIT {int(fetch_limit)}"
    return BuiltQuery(sql, params.values, tuple(outputs), None, fetch_limit, tuple(spec.select))


def _build_aggregate(spec, policy, live, table, params, fetch_limit) -> BuiltQuery:
    select_sql: list[str] = []
    outputs: list[Output] = []
    labels: dict[str, str] = {}  # output label -> its SQL expression

    def unique(label: str, path: str) -> str:
        if label in labels:
            raise _refuse("INVALID_QUERY_REQUEST", "two outputs have the same name; give one an 'as' label", path)
        return label

    group_exprs: list[str] = []
    for i, group in enumerate(spec.group_by):
        path = f"group_by[{i}]"
        info = _live(live, group.column, path)
        if info.klass not in T.GROUPABLE:
            raise _refuse("INVALID_GROUP_BY", "the column's type cannot be grouped by", path)
        expr = quote_ch_column(group.column)
        if group.bucket is not None:
            if info.klass not in (T.DATE, T.DATETIME) or (group.bucket == "hour" and info.klass != T.DATETIME):
                raise _refuse("INVALID_GROUP_BY", "this bucket does not apply to the column's type", f"{path}.bucket")
            expr = f"{BUCKET_FUNCTIONS[group.bucket]}({expr})"
        label = unique(f"{group.column}_{group.bucket}" if group.bucket else group.column, path)
        labels[label] = expr
        outputs.append(Output(label, "group", group.column, info.klass, len(select_sql)))
        select_sql.append(expr)
        group_exprs.append(expr)
    for i, aggregate in enumerate(spec.aggregates):
        path = f"aggregates[{i}]"
        if aggregate.function == "count":
            expr, klass, default = "count()", T.INT, "count"
            source = None
        else:
            info = _live(live, aggregate.column, f"{path}.column")
            allowed = {
                "sum": T.NUMERIC,
                "avg": T.NUMERIC,
                "min": T.ORDERED,
                "max": T.ORDERED,
                "count_distinct": T.GROUPABLE | {T.FLOAT},
            }[aggregate.function]
            if info.klass not in allowed:
                raise _refuse("INVALID_AGGREGATE", "the function does not apply to the column's type", path)
            if aggregate.function in ("min", "max") and policy.sensitive:
                # The smallest or largest value of a sensitive product is one person's value.
                raise _refuse("INVALID_AGGREGATE", "min and max are not available on sensitive products", path)
            expr = f"{AGGREGATE_FUNCTIONS[aggregate.function]}({quote_ch_column(aggregate.column)})"
            klass = (
                T.INT
                if aggregate.function == "count_distinct"
                else (T.FLOAT if aggregate.function == "avg" else info.klass)
            )
            default, source = f"{aggregate.function}_{aggregate.column}", aggregate.column
        label = unique(aggregate.label or default, path)
        labels[label] = expr
        outputs.append(Output(label, "aggregate", source, klass, len(select_sql)))
        select_sql.append(expr)
    count_index = None
    if policy.suppresses_small_groups:
        # A group is as small as its fewest non-null values: max over ten rows of which nine are NULL is one value.
        counted = dict.fromkeys(a.column for a in spec.aggregates if a.column)
        sizes = ["count()", *(f"countIf({quote_ch_column(c)} IS NOT NULL)" for c in counted)]
        count_index = len(select_sql)
        select_sql.append(f"least({', '.join(sizes)})" if len(sizes) > 1 else "count()")
    where = _where(spec, live, params)
    order = []
    for i, item in enumerate(spec.order_by):
        expr = labels.get(item.target)
        if expr is None:
            raise _refuse("INVALID_ORDER_BY", "order by one of the outputs of this request", f"order_by[{i}].target")
        order.append((expr, item.direction))
    group = f" GROUP BY {', '.join(group_exprs)}" if group_exprs else ""
    sql = f"SELECT {', '.join(select_sql)} FROM {table}{where}{group}{_order_clause(order)} LIMIT {int(fetch_limit)}"
    used = tuple(dict.fromkeys([*(g.column for g in spec.group_by), *(a.column for a in spec.aggregates if a.column)]))
    return BuiltQuery(sql, params.values, tuple(outputs), count_index, fetch_limit, used)


def _build_profile(spec, policy, live, table, params) -> BuiltQuery:
    select_sql = ["count()"]
    outputs = [Output("rows", "aggregate", None, T.INT, 0)]
    for i, name in enumerate(spec.columns):
        info = _live(live, name, f"columns[{i}]")
        column = quote_ch_column(name)
        if info.klass == T.OTHER:
            outputs.append(Output(name, "column", name, info.klass, None))
            continue
        pieces = [f"countIf({column} IS NULL)", f"uniq({column})"]
        # The smallest or largest value of a sensitive product is one person's value.
        if info.klass in T.ORDERED and not policy.sensitive:
            pieces += [f"min({column})", f"max({column})"]
        outputs.append(Output(name, "column", name, info.klass, len(select_sql), len(pieces)))
        select_sql.extend(pieces)
    sql = f"SELECT {', '.join(select_sql)} FROM {table}"
    return BuiltQuery(sql, {}, tuple(outputs), None, 1, tuple(spec.columns))

"""The typed request of the query tools (SPEED-1992, RFC 0012).

``parse(action, body)`` turns a decoded JSON body into a ``QuerySpec`` or
raises ``RequestError``. It checks the shape only: which keys exist, their
JSON types, their counts and lengths. Which columns may be used and whether a
value fits a column's live type is the builder's job, because both depend on the
policy and the live table.

There is no SQL here and no way to write any: no expression, subquery, join,
raw string, paging or offset. Unknown keys, repeated keys (``strict_json``),
``NaN`` and bodies over ``MAX_BODY_BYTES`` are refused. Error messages name the
field (``path``) and the rule, never the value.

Request shapes::

    query      {select: [col], filters: [{column, op, value}], order_by: [{column, direction}], limit, dry_run}
    aggregate  {group_by: [col | {column, bucket}], aggregates: [{function, column?, as?}],
                filters, order_by: [{target, direction}], limit, dry_run}
    profile    {columns: [col], dry_run}
"""

import json
import re
from dataclasses import dataclass, field

MAX_BODY_BYTES = 16 * 1024
MAX_SELECT = 20
MAX_FILTERS = 10
MAX_IN_VALUES = 50
MAX_GROUP_BY = 5
MAX_AGGREGATES = 10
MAX_ORDER_BY = 5
MAX_PROFILE_COLUMNS = 20
MAX_NAME_LENGTH = 255

FILTER_OPERATORS = (
    "eq",
    "ne",
    "lt",
    "lte",
    "gt",
    "gte",
    "in",
    "is_null",
    "is_not_null",
    "contains",
    "starts_with",
)
NO_VALUE_OPERATORS = ("is_null", "is_not_null")
AGGREGATE_FUNCTIONS = ("count", "count_distinct", "sum", "avg", "min", "max")
BUCKETS = ("hour", "day", "week", "month", "quarter", "year")
DIRECTIONS = ("asc", "desc")
#: Output labels. They are only ever shown to the assistant, never sent to ClickHouse, and stay plain words.
LABEL = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,63}$")


class RequestError(Exception):
    """A request the model refuses. ``code`` is the response code; ``path`` names the field."""

    def __init__(self, message: str, path: str = "", code: str = "INVALID_QUERY_REQUEST"):
        super().__init__(message)
        self.message = message
        self.path = path
        self.code = code


@dataclass(frozen=True)
class Filter:
    column: str
    op: str
    value: object = None  # scalar, or a list of scalars for ``in``; None for the null operators


@dataclass(frozen=True)
class GroupBy:
    column: str
    bucket: str | None = None


@dataclass(frozen=True)
class Aggregate:
    function: str
    column: str | None = None
    label: str | None = None


@dataclass(frozen=True)
class OrderBy:
    target: str  # a column (query), or an output label (aggregate)
    direction: str = "asc"


@dataclass(frozen=True)
class QuerySpec:
    action: str
    select: tuple[str, ...] = ()
    columns: tuple[str, ...] = ()
    filters: tuple[Filter, ...] = ()
    group_by: tuple[GroupBy, ...] = ()
    aggregates: tuple[Aggregate, ...] = ()
    order_by: tuple[OrderBy, ...] = ()
    limit: int | None = None
    dry_run: bool = False
    # Everything the audit may say about the request: names and counts, never values.
    shape: dict = field(default_factory=dict, compare=False)


def strict_json(raw: bytes | str):
    """Decode a JSON body that has no repeated key, no ``NaN``/``Infinity`` and is not absurdly deep."""

    def pairs(items):
        keys = [k for k, _ in items]
        if len(keys) != len(set(keys)):
            raise RequestError("the body repeats a key", code="INVALID_QUERY_REQUEST")
        return dict(items)

    def constant(_name):
        raise RequestError("the body holds a value that is not JSON", code="INVALID_QUERY_REQUEST")

    try:
        return json.loads(raw, object_pairs_hook=pairs, parse_constant=constant)
    except RequestError:
        raise
    except (ValueError, RecursionError):
        raise RequestError("the body is not valid JSON") from None


def _object(value: object, path: str, allowed: set[str], required: set[str] = frozenset()) -> dict:
    if not isinstance(value, dict):
        raise RequestError("expected an object", path)
    unknown = set(value) - allowed
    if unknown:
        raise RequestError("unknown field", f"{path}.{sorted(unknown)[0]}" if path else sorted(unknown)[0])
    missing = required - set(value)
    if missing:
        raise RequestError("missing field", f"{path}.{sorted(missing)[0]}" if path else sorted(missing)[0])
    return value


def _list(value: object, path: str, maximum: int, minimum: int = 0) -> list:
    if not isinstance(value, list):
        raise RequestError("expected a list", path)
    if not minimum <= len(value) <= maximum:
        raise RequestError(f"expected {minimum} to {maximum} entries", path)
    return value


def _name(value: object, path: str) -> str:
    if not isinstance(value, str) or not value or len(value) > MAX_NAME_LENGTH:
        raise RequestError("expected a column name", path)
    return value


def _choice(value: object, options: tuple[str, ...], path: str) -> str:
    if not isinstance(value, str) or value not in options:
        raise RequestError(f"must be one of {', '.join(options)}", path)
    return value


def _label(value: object, path: str) -> str:
    if not isinstance(value, str) or not LABEL.fullmatch(value):
        raise RequestError("a label is letters, digits and underscores, starting with a letter or underscore", path)
    return value


def _scalar(value: object, path: str):
    if isinstance(value, bool) or isinstance(value, (int, str)):
        return value
    if isinstance(value, float):
        return value
    raise RequestError("expected a string, number or boolean", path)


def _filters(raw: object) -> tuple[Filter, ...]:
    out = []
    for i, item in enumerate(_list(raw, "filters", MAX_FILTERS)):
        path = f"filters[{i}]"
        entry = _object(item, path, {"column", "op", "value"}, {"column", "op"})
        op = _choice(entry["op"], FILTER_OPERATORS, f"{path}.op")
        column = _name(entry["column"], f"{path}.column")
        if op in NO_VALUE_OPERATORS:
            if "value" in entry:
                raise RequestError("this operator takes no value", f"{path}.value")
            out.append(Filter(column, op))
        elif op == "in":
            if "value" not in entry:
                raise RequestError("missing field", f"{path}.value")
            values = _list(entry["value"], f"{path}.value", MAX_IN_VALUES, 1)
            out.append(Filter(column, op, tuple(_scalar(v, f"{path}.value[{j}]") for j, v in enumerate(values))))
        else:
            if "value" not in entry:
                raise RequestError("missing field", f"{path}.value")
            out.append(Filter(column, op, _scalar(entry["value"], f"{path}.value")))
    return tuple(out)


def _limit(body: dict) -> int | None:
    if "limit" not in body:
        return None
    limit = body["limit"]
    if isinstance(limit, bool) or not isinstance(limit, int) or limit < 1:
        raise RequestError("must be a whole number of at least 1", "limit")
    return limit


def _dry_run(body: dict) -> bool:
    value = body.get("dry_run", False)
    if not isinstance(value, bool):
        raise RequestError("must be true or false", "dry_run")
    return value


def _order_by(raw: object, key: str) -> tuple[OrderBy, ...]:
    out = []
    for i, item in enumerate(_list(raw, "order_by", MAX_ORDER_BY)):
        path = f"order_by[{i}]"
        entry = _object(item, path, {key, "direction"}, {key})
        out.append(
            OrderBy(
                _name(entry[key], f"{path}.{key}"),
                _choice(entry.get("direction", "asc"), DIRECTIONS, f"{path}.direction"),
            )
        )
    return tuple(out)


def _no_repeats(names: list[str], path: str) -> None:
    if len(names) != len(set(names)):
        raise RequestError("a column is named twice", path)


def parse(action: str, body: object) -> QuerySpec:
    """Validate the shape of a request body for ``action`` (``query``, ``aggregate`` or ``profile``)."""
    if action == "query":
        data = _object(body, "", {"select", "filters", "order_by", "limit", "dry_run"}, {"select"})
        select = tuple(_name(c, f"select[{i}]") for i, c in enumerate(_list(data["select"], "select", MAX_SELECT, 1)))
        _no_repeats(list(select), "select")
        spec = QuerySpec(
            action,
            select=select,
            filters=_filters(data.get("filters", [])),
            order_by=_order_by(data.get("order_by", []), "column"),
            limit=_limit(data),
            dry_run=_dry_run(data),
        )
    elif action == "aggregate":
        data = _object(body, "", {"group_by", "aggregates", "filters", "order_by", "limit", "dry_run"}, {"aggregates"})
        groups = []
        for i, item in enumerate(_list(data.get("group_by", []), "group_by", MAX_GROUP_BY)):
            path = f"group_by[{i}]"
            if isinstance(item, str):
                groups.append(GroupBy(_name(item, path)))
            else:
                entry = _object(item, path, {"column", "bucket"}, {"column"})
                bucket = _choice(entry["bucket"], BUCKETS, f"{path}.bucket") if "bucket" in entry else None
                groups.append(GroupBy(_name(entry["column"], f"{path}.column"), bucket))
        _no_repeats([f"{g.column}/{g.bucket}" for g in groups], "group_by")
        aggregates = []
        for i, item in enumerate(_list(data["aggregates"], "aggregates", MAX_AGGREGATES, 1)):
            path = f"aggregates[{i}]"
            entry = _object(item, path, {"function", "column", "as"}, {"function"})
            function = _choice(entry["function"], AGGREGATE_FUNCTIONS, f"{path}.function")
            column = _name(entry["column"], f"{path}.column") if "column" in entry else None
            if function == "count" and column is not None:
                raise RequestError("count takes no column; use count_distinct for distinct values", f"{path}.column")
            if function != "count" and column is None:
                raise RequestError("missing field", f"{path}.column")
            aggregates.append(Aggregate(function, column, _label(entry["as"], f"{path}.as") if "as" in entry else None))
        spec = QuerySpec(
            action,
            group_by=tuple(groups),
            aggregates=tuple(aggregates),
            filters=_filters(data.get("filters", [])),
            order_by=_order_by(data.get("order_by", []), "target"),
            limit=_limit(data),
            dry_run=_dry_run(data),
        )
    elif action == "profile":
        data = _object(body, "", {"columns", "dry_run"}, {"columns"})
        columns = tuple(
            _name(c, f"columns[{i}]") for i, c in enumerate(_list(data["columns"], "columns", MAX_PROFILE_COLUMNS, 1))
        )
        _no_repeats(list(columns), "columns")
        spec = QuerySpec(action, columns=columns, dry_run=_dry_run(data))
    else:
        raise RequestError("unknown action", "", code="INVALID_QUERY_REQUEST")
    return spec

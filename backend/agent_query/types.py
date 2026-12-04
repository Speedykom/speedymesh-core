"""ClickHouse column types as the query builder uses them (SPEED-1992, RFC 0012).

``classify`` turns the live type string of a column into a ``TypeInfo``: a
class (integer, float, decimal, string, enum, date, datetime, bool or other),
the ClickHouse type of the query parameter its values bind as, and the
operators it supports. The parameter type is rebuilt from parsed parts, never
copied from the live string, so nothing but fixed words and digits reaches the
query text. ``coerce`` checks one request value against it and returns the
text ClickHouse parses as that parameter. A class of ``other`` (arrays, maps,
tuples, UUID, IP and the like) is listed in the schema but cannot be filtered,
grouped, sorted or aggregated.
"""

import math
import re
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal, InvalidOperation

from .clickhouse import escape_string_parameter

INT, FLOAT, DECIMAL, STRING, ENUM, DATE, DATETIME, BOOL, OTHER = (
    "int",
    "float",
    "decimal",
    "string",
    "enum",
    "date",
    "datetime",
    "bool",
    "other",
)

MAX_STRING_VALUE = 256

_COMPARE = ("eq", "ne", "lt", "lte", "gt", "gte", "in", "is_null", "is_not_null")
OPERATORS = {
    INT: _COMPARE,
    FLOAT: _COMPARE,
    DECIMAL: _COMPARE,
    DATE: _COMPARE,
    DATETIME: _COMPARE,
    STRING: ("eq", "ne", "in", "contains", "starts_with", "is_null", "is_not_null"),
    ENUM: ("eq", "ne", "in", "is_null", "is_not_null"),
    BOOL: ("eq", "ne", "is_null", "is_not_null"),
    OTHER: (),
}
#: Classes a column can be grouped by.
GROUPABLE = frozenset({INT, STRING, ENUM, DATE, DATETIME, BOOL, DECIMAL})
#: Classes sum and avg work on.
NUMERIC = frozenset({INT, FLOAT, DECIMAL})
#: Classes min and max work on (strings are left out: the smallest string is somebody's value).
ORDERED = frozenset({INT, FLOAT, DECIMAL, DATE, DATETIME})
#: Classes a column can be ordered by.
SORTABLE = frozenset({INT, FLOAT, DECIMAL, STRING, DATE, DATETIME, BOOL})

_WRAPPERS = re.compile(r"^(?:Nullable|LowCardinality)\((.*)\)$", re.DOTALL)
_INT = re.compile(r"^(U?)Int(8|16|32|64)$")
_DECIMAL = re.compile(r"^Decimal\((\d{1,2}),\s*(\d{1,2})\)$")
_DECIMAL_N = re.compile(r"^Decimal(32|64|128|256)\((\d{1,2})\)$")
_DECIMAL_DIGITS = {"32": 9, "64": 18, "128": 38, "256": 76}
_DATETIME = re.compile(r"^DateTime(?:\('[A-Za-z0-9_/+-]{1,64}'\))?$")
_DATETIME64 = re.compile(r"^DateTime64\((\d)(?:,\s*'[A-Za-z0-9_/+-]{1,64}')?\)$")


@dataclass(frozen=True)
class TypeInfo:
    klass: str
    param_type: str | None  # the ClickHouse parameter type values bind as; None for ``other``
    nullable: bool = False
    unsigned: bool = False
    bits: int = 0
    scale: int = 0
    fraction_digits: int = 0  # DateTime64 precision; 0 for DateTime

    @property
    def operators(self) -> tuple[str, ...]:
        return OPERATORS[self.klass]


def classify(type_name: object) -> TypeInfo:
    """The ``TypeInfo`` of a live ClickHouse type string; class ``other`` for anything unrecognised."""
    other = TypeInfo(OTHER, None)
    if not isinstance(type_name, str) or len(type_name) > 300:
        return other
    name, nullable = type_name.strip(), False
    while (wrapped := _WRAPPERS.match(name)) is not None:
        nullable = nullable or name.startswith("Nullable(")
        name = wrapped.group(1).strip()
    if (m := _INT.match(name)) is not None:
        unsigned, bits = m.group(1) == "U", int(m.group(2))
        return TypeInfo(INT, "UInt64" if unsigned else "Int64", nullable, unsigned, bits)
    if name in ("Float32", "Float64"):
        return TypeInfo(FLOAT, "Float64", nullable)
    if (m := _DECIMAL.match(name)) is not None:
        precision, scale = int(m.group(1)), int(m.group(2))
        if 1 <= precision <= 76 and scale <= precision:
            return TypeInfo(DECIMAL, f"Decimal({precision}, {scale})", nullable, scale=scale)
        return other
    if (m := _DECIMAL_N.match(name)) is not None:
        precision, scale = _DECIMAL_DIGITS[m.group(1)], int(m.group(2))
        if scale <= precision:
            return TypeInfo(DECIMAL, f"Decimal({precision}, {scale})", nullable, scale=scale)
        return other
    if name == "String" or re.fullmatch(r"FixedString\(\d{1,6}\)", name):
        return TypeInfo(STRING, "String", nullable)
    if re.fullmatch(r"Enum(8|16)\(.*\)", name, re.DOTALL):
        return TypeInfo(ENUM, "String", nullable)
    if name in ("Date", "Date32"):
        return TypeInfo(DATE, name, nullable)
    if _DATETIME.match(name):
        return TypeInfo(DATETIME, "DateTime", nullable)
    if (m := _DATETIME64.match(name)) is not None:
        return TypeInfo(DATETIME, f"DateTime64({int(m.group(1))})", nullable, fraction_digits=int(m.group(1)))
    if name == "Bool":
        return TypeInfo(BOOL, "Bool", nullable)
    return other


class InvalidValue(ValueError):
    """A request value that does not fit the column; the reason carries no value."""


_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_DATETIME_VALUE = re.compile(r"^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?)?$")
_DECIMAL_VALUE = re.compile(r"^-?\d{1,38}(?:\.\d{1,38})?$")
INT64_MIN, INT64_MAX, UINT64_MAX = -(2**63), 2**63 - 1, 2**64 - 1


def coerce(info: TypeInfo, value: object) -> str:
    """The parameter text for one request value, or ``InvalidValue`` (no value in the message)."""
    klass = info.klass
    if klass == INT:
        if isinstance(value, bool) or not isinstance(value, int):
            raise InvalidValue("expected a whole number")
        low, high = (0, UINT64_MAX) if info.unsigned else (INT64_MIN, INT64_MAX)
        if not low <= value <= high:
            raise InvalidValue("the number is out of range for the column")
        return str(value)
    if klass == FLOAT:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise InvalidValue("expected a number")
        number = float(value)
        if not math.isfinite(number):
            raise InvalidValue("expected a finite number")
        return repr(number)
    if klass == DECIMAL:
        if isinstance(value, bool) or not isinstance(value, (int, float, str)):
            raise InvalidValue("expected a number")
        if isinstance(value, str) and not _DECIMAL_VALUE.fullmatch(value):
            # Checked before Decimal() sees it: an exponent like 1e999999999 would build a huge string.
            raise InvalidValue("expected a decimal number")
        text = repr(value) if isinstance(value, float) else str(value)
        try:
            number = Decimal(text)
        except InvalidOperation:
            raise InvalidValue("expected a decimal number") from None
        if not number.is_finite():
            raise InvalidValue("expected a finite number")
        plain = format(number, "f")
        if not _DECIMAL_VALUE.fullmatch(plain):
            raise InvalidValue("the number is too long")
        return plain
    if klass in (STRING, ENUM):
        return _string(value)
    if klass == DATE:
        if not isinstance(value, str) or not _DATE.fullmatch(value):
            raise InvalidValue("expected a date as YYYY-MM-DD")
        try:
            date.fromisoformat(value)
        except ValueError:
            raise InvalidValue("expected a real calendar date") from None
        return value
    if klass == DATETIME:
        return _datetime(info, value)
    if klass == BOOL:
        if not isinstance(value, bool):
            raise InvalidValue("expected true or false")
        return "true" if value else "false"
    raise InvalidValue("the column cannot be filtered")


def _string(value: object) -> str:
    if not isinstance(value, str):
        raise InvalidValue("expected text")
    if len(value) > MAX_STRING_VALUE:
        raise InvalidValue("the text is too long")
    if "\x00" in value:
        raise InvalidValue("the text holds a NUL character")
    try:
        value.encode("utf-8")
    except UnicodeEncodeError:
        raise InvalidValue("the text is not valid Unicode") from None
    return escape_string_parameter(value)


def _datetime(info: TypeInfo, value: object) -> str:
    match = _DATETIME_VALUE.fullmatch(value) if isinstance(value, str) else None
    if match is None:
        raise InvalidValue("expected a date and time as YYYY-MM-DD HH:MM:SS")
    day, clock, seconds, fraction = match.groups()
    text = f"{day} {clock or '00:00'}:{seconds or '00'}"
    try:
        datetime.fromisoformat(text)
    except ValueError:
        raise InvalidValue("expected a real date and time") from None
    if fraction:
        if info.fraction_digits == 0:
            raise InvalidValue("the column has no fractions of a second")
        text += "." + fraction[: info.fraction_digits]
    return text

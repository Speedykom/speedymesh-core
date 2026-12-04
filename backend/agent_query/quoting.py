"""The one quoting path of every ClickHouse identifier Core sends (SPEED-1992, RFC 0012).

Identifiers cannot be bound as query parameters here, so every table and column
name that reaches query text goes through ``quote_ch`` or ``quote_ch_column``,
never through string formatting of its own. They mirror
``airflow/plugins/speedymesh/identifiers.py``, which quotes the same names when
Airflow creates the table. Both implementations must accept and quote the same names.

Names the rule cannot handle are refused, never repaired: a backtick, a
backslash, a control character (``Cc``), any other invisible or format
character (``Cf``, ``Cs``, ``Co``, ``Cn``) and the line and paragraph
separators. Core is stricter than Airflow here on purpose (DEL, C1 controls and
the Unicode separators pass Airflow's ``ord < 32`` rule); a column that
Core refuses is simply not queryable. Spaces, dots, quotes, semicolons and
comment markers are legal inside a quoted identifier and stay legal: the
quotes, not a blocklist, keep them inert.
"""

import re
import unicodedata

_TABLE = re.compile(r"^[A-Za-z_][A-Za-z0-9_-]{0,63}$")
#: ClickHouse's own limit is far higher; this only bounds what an assistant can make Core send.
MAX_COLUMN_NAME_LENGTH = 255


class UnsafeIdentifierError(ValueError):
    """Raised when a name cannot be used as a ClickHouse identifier."""


def quote_ch(name: str) -> str:
    """A table name, backtick-quoted, or ``UnsafeIdentifierError`` when it is not a plain identifier."""
    if not isinstance(name, str) or not _TABLE.fullmatch(name):
        raise UnsafeIdentifierError("invalid ClickHouse identifier")
    return f"`{name}`"


def is_safe_column_name(name: object) -> bool:
    if not isinstance(name, str) or not name or len(name) > MAX_COLUMN_NAME_LENGTH:
        return False
    for char in name:
        if char in ("`", "\\"):
            return False
        category = unicodedata.category(char)
        if category[0] == "C" or category in ("Zl", "Zp"):
            return False
    return True


def quote_ch_column(name: str) -> str:
    """A column name, backtick-quoted, or ``UnsafeIdentifierError`` for a name the rule cannot handle."""
    if not is_safe_column_name(name):
        raise UnsafeIdentifierError("invalid ClickHouse column name")
    return f"`{name}`"

"""ClickHouse identifier quoting.

Identifiers cannot be bound as query parameters, so every one that reaches DDL
is checked against an allowlist before it is quoted.
"""

import re

_IDENTIFIER = re.compile(r"^[A-Za-z_][A-Za-z0-9_-]{0,63}$")


class UnsafeIdentifierError(ValueError):
    """Raised when a name cannot be used as a ClickHouse identifier."""


def quote_ch(name: str) -> str:
    """Return ``name`` backtick-quoted, or raise if it is not an identifier."""
    if not isinstance(name, str) or not _IDENTIFIER.match(name):
        raise UnsafeIdentifierError(f"invalid ClickHouse identifier: {name!r}")
    return f"`{name}`"


def quote_ch_column(name: str) -> str:
    """Return a parquet column name backtick-quoted.

    Column names come from user data and legitimately contain spaces and dots,
    so only the characters that could end the quoted identifier are rejected.
    """
    if not isinstance(name, str) or not name:
        raise UnsafeIdentifierError(f"invalid ClickHouse column name: {name!r}")
    if any(ch in name for ch in ("`", "\\")) or any(ord(ch) < 32 for ch in name):
        raise UnsafeIdentifierError(f"invalid ClickHouse column name: {name!r}")
    return f"`{name}`"

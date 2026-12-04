"""The data owner's agent query settings in a data contract (SPEED-1992, RFC 0012).

Three custom properties of the contract that governs a product, next to
``speedymesh.agentAccess``:

``speedymesh.agentQuery``
    How much an assistant may read of the product's ClickHouse table:
    ``denied`` (the default, and the answer for anything absent or malformed),
    ``aggregates`` (profile and aggregate questions) or ``rows`` (also
    individual rows). The value must be exactly one of the three; there is no
    case folding and no alias, so a typo never grants more.

``speedymesh.agentMinGroupSize``
    Optional. Raises the smallest group an aggregate on a sensitive product may
    show. Never lowers it below ``DEFAULT_MIN_GROUP_SIZE``.

``speedymesh.agentColumn`` (on a schema property, in its ``customProperties``)
    ``visible``, ``masked`` or ``hidden``. Absent, the default of the product
    applies (see ``agent_query.policy``).

This module only reads and validates; it has no Django models, so the contract
validators can import it.
"""

from typing import Literal

AGENT_QUERY_PROPERTY = "speedymesh.agentQuery"
AGENT_MIN_GROUP_SIZE_PROPERTY = "speedymesh.agentMinGroupSize"
AGENT_COLUMN_PROPERTY = "speedymesh.agentColumn"

QueryLevel = Literal["denied", "aggregates", "rows"]
LEVEL_DENIED: QueryLevel = "denied"
LEVEL_AGGREGATES: QueryLevel = "aggregates"
LEVEL_ROWS: QueryLevel = "rows"
QUERY_LEVELS = (LEVEL_DENIED, LEVEL_AGGREGATES, LEVEL_ROWS)

COLUMN_VISIBILITIES = ("visible", "masked", "hidden")

#: The smallest group an aggregate on a sensitive product may show (RFC 0012: "groups under 10").
DEFAULT_MIN_GROUP_SIZE = 10
MAX_MIN_GROUP_SIZE = 10_000


def is_valid_level(value: object) -> bool:
    return isinstance(value, str) and value in QUERY_LEVELS


def is_valid_min_group_size(value: object) -> bool:
    return (
        isinstance(value, int) and not isinstance(value, bool) and DEFAULT_MIN_GROUP_SIZE <= value <= MAX_MIN_GROUP_SIZE
    )


def is_valid_column_visibility(value: object) -> bool:
    return isinstance(value, str) and value in COLUMN_VISIBILITIES


def _single_value(custom_properties: object, name: str):
    """The one value of ``name``, or the sentinel ``_INVALID`` for a repeated, malformed or missing entry."""
    if not isinstance(custom_properties, list):
        return _INVALID
    values = [
        item.get("value") for item in custom_properties if isinstance(item, dict) and item.get("property") == name
    ]
    return values[0] if len(values) == 1 else _INVALID


_INVALID = object()


def agent_query_value(custom_properties: object) -> QueryLevel:
    """The owner's level in a contract's custom properties; ``denied`` unless exactly one valid entry says otherwise."""
    value = _single_value(custom_properties, AGENT_QUERY_PROPERTY)
    return value if value is not _INVALID and is_valid_level(value) else LEVEL_DENIED


def min_group_size_value(custom_properties: object) -> int:
    """The smallest group to show: the owner's value when valid, else the default (never below it)."""
    value = _single_value(custom_properties, AGENT_MIN_GROUP_SIZE_PROPERTY)
    return value if value is not _INVALID and is_valid_min_group_size(value) else DEFAULT_MIN_GROUP_SIZE


def column_visibility_value(custom_properties: object) -> str | None:
    """The owner's visibility of one schema property, or None when it states none (or states it invalidly)."""
    value = _single_value(custom_properties, AGENT_COLUMN_PROPERTY)
    return value if value is not _INVALID and is_valid_column_visibility(value) else None


def validate_property(name: str, value: object) -> None:
    """Raise ``ValueError`` when ``value`` is not allowed for this agent query property."""
    if name == AGENT_QUERY_PROPERTY and not is_valid_level(value):
        raise ValueError(f"{AGENT_QUERY_PROPERTY} must be exactly one of {', '.join(QUERY_LEVELS)}.")
    if name == AGENT_MIN_GROUP_SIZE_PROPERTY and not is_valid_min_group_size(value):
        raise ValueError(
            f"{AGENT_MIN_GROUP_SIZE_PROPERTY} must be a whole number from {DEFAULT_MIN_GROUP_SIZE} to {MAX_MIN_GROUP_SIZE}."
        )

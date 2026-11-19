"""Parsing ids that arrive as strings before they are used against a UUID column."""

from uuid import UUID


def valid_uuid(value):
    """The value as a UUID, or ``None`` if it is not one."""
    try:
        return UUID(str(value))
    except ValueError:
        return None


def valid_uuids(values):
    """The values that are UUIDs, as UUIDs; the rest cannot match a row, so they are dropped."""
    return [parsed for parsed in map(valid_uuid, values) if parsed is not None]

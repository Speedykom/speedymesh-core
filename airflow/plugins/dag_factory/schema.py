"""Validation for pipeline configs consumed by the DAG builder.

Standard library only: the same validation runs in the factory endpoint, in the
DAG builder at parse time, without requiring an Airflow runtime.
"""

import re
from datetime import date

CONFIG_VERSION = 1

_DAG_ID = re.compile(r"^[A-Za-z][A-Za-z0-9_-]{0,63}$")
# Superset of _DAG_ID so that table_name defaulting to dag_id always matches.
_TABLE_NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_-]{0,63}$")
_OWNER = re.compile(r"^[A-Za-z0-9._@-]{1,128}$")
_OWNER_EMAIL = re.compile(r"^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$")
_UUID = re.compile(
    r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-"
    r"[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
)
# Also used as the Hop task_id, so it is limited to Airflow's task id charset.
_PIPELINE_FILE = re.compile(r"^[A-Za-z0-9._-]{1,120}\.hpl$")

_SCHEDULE_PRESETS = frozenset(
    ["@once", "@hourly", "@daily", "@weekly", "@monthly", "@yearly", "@annually"]
)
_CRON_FIELD = re.compile(r"^[0-9*,/-]+$")
_CRON_FIELDS = (
    ("minute", 0, 59),
    ("hour", 0, 23),
    ("day of month", 1, 31),
    ("month", 1, 12),
    ("day of week", 0, 7),
)

_MAX_DISPLAY_NAME = 128
_MAX_DESCRIPTION = 1024

REQUIRED_FIELDS = (
    "dag_id",
    "display_name",
    "owner",
    "user_id",
    "pipeline_file",
    "start_date",
)
OPTIONAL_FIELDS = ("version", "table_name", "description", "schedule", "owner_email", "paused_on_creation")
ALLOWED_FIELDS = frozenset(REQUIRED_FIELDS + OPTIONAL_FIELDS)


class ConfigError(ValueError):
    """Raised when a pipeline config is not valid. Carries the failing field."""

    def __init__(self, field: str, reason: str):
        self.field = field
        self.reason = reason
        super().__init__(f"{field}: {reason}")


def _text(payload: dict, field: str, pattern: re.Pattern, required: bool = True):
    value = payload.get(field)
    if value is None:
        if required:
            raise ConfigError(field, "is required")
        return None
    if not isinstance(value, str):
        raise ConfigError(field, "must be a string")
    if not pattern.match(value):
        raise ConfigError(field, "contains disallowed characters")
    return value


def _free_text(payload: dict, field: str, max_length: int, required: bool) -> str:
    value = payload.get(field)
    if value is None:
        if required:
            raise ConfigError(field, "is required")
        return ""
    if not isinstance(value, str):
        raise ConfigError(field, "must be a string")
    if required and not value.strip():
        raise ConfigError(field, "must not be empty")
    if len(value) > max_length:
        raise ConfigError(field, f"must be at most {max_length} characters")
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in value):
        raise ConfigError(field, "must not contain control characters")
    return value


def _start_date(payload: dict) -> str:
    value = payload.get("start_date")
    if not isinstance(value, str):
        raise ConfigError("start_date", "must be an ISO-8601 date string")
    try:
        parsed = date.fromisoformat(value)
    except ValueError:
        raise ConfigError("start_date", "must be an ISO-8601 date string") from None
    return parsed.isoformat()


def _cron_field(field: str, low: int, high: int) -> bool:
    """True when one cron field is well formed and inside its range."""
    if not _CRON_FIELD.match(field):
        return False
    for part in field.split(","):
        value, stepped, step = part.partition("/")
        if stepped and not (step.isdigit() and 1 <= int(step) <= high):
            return False
        if value == "*":
            continue
        start, ranged, end = value.partition("-")
        first, last = (start, end) if ranged else (start, start)
        if not (first.isdigit() and last.isdigit()):
            return False
        if not low <= int(first) <= int(last) <= high:
            return False
    return True


def _schedule(payload: dict):
    value = payload.get("schedule")
    if value is None:
        return None
    if not isinstance(value, str):
        raise ConfigError("schedule", "must be a string or null")
    if value in _SCHEDULE_PRESETS:
        return value
    fields = value.split()
    if len(fields) != 5:
        raise ConfigError("schedule", "must be a preset or a 5-field cron expression")
    for field, (name, low, high) in zip(fields, _CRON_FIELDS):
        if not _cron_field(field, low, high):
            raise ConfigError("schedule", f"{name} must be within {low}-{high}")
    return value


def validate(payload) -> dict:
    """Return a normalized config, or raise ConfigError naming the bad field."""
    if not isinstance(payload, dict):
        raise ConfigError("dag_conf", "must be an object")

    unknown = sorted(set(payload) - ALLOWED_FIELDS)
    if unknown:
        raise ConfigError(unknown[0], "is not a known field")

    version = payload.get("version", CONFIG_VERSION)
    if version != CONFIG_VERSION:
        raise ConfigError("version", f"must be {CONFIG_VERSION}")

    dag_id = _text(payload, "dag_id", _DAG_ID)
    paused = payload.get("paused_on_creation")
    if paused is not None and not isinstance(paused, bool):
        raise ConfigError("paused_on_creation", "must be true or false")
    table_name = _text(payload, "table_name", _TABLE_NAME, required=False) or dag_id

    normalized = {
        "version": CONFIG_VERSION,
        "dag_id": dag_id,
        "table_name": table_name,
        "display_name": _free_text(payload, "display_name", _MAX_DISPLAY_NAME, True),
        "description": _free_text(payload, "description", _MAX_DESCRIPTION, False),
        "owner": _text(payload, "owner", _OWNER),
        # Optional: absent for configs stored before SPEED-651. Lets the
        # Superset link step provision the owner as a Superset user (so
        # datasets/charts are owned by them from creation) instead of
        # falling back to the admin user when they've never logged into
        # Superset themselves.
        "owner_email": _text(payload, "owner_email", _OWNER_EMAIL, required=False),
        "user_id": _text(payload, "user_id", _UUID),
        "pipeline_file": _text(payload, "pipeline_file", _PIPELINE_FILE),
        "start_date": _start_date(payload),
        "schedule": _schedule(payload),
    }
    # Only stored when set, so configs written before SPEED-1996 stay byte for byte the same. The
    # scheduler then creates the DAG paused (is_paused_upon_creation), which is what keeps a process
    # an assistant created from running before a person switches it on.
    if paused is True:
        normalized["paused_on_creation"] = True
    return normalized

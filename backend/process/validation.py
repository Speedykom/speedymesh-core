"""Schema for the process-creation payload (SPEED-638).

The process API forwards these fields to the Airflow DAG factory, which stores
them as a pipeline config for ``airflow/dags/speedymesh_pipelines.py`` to build
a DAG from -- see ``airflow/plugins/dag_factory/schema.py``, which stays
authoritative. These rules mirror that schema field-for-field, so a malformed
process field is rejected with a clean 400 at the API boundary instead of
surfacing as an opaque "Internal Server Error" forwarded from the internal
factory call, and the two services stay in sync.

Kept free of Django imports so the rules can be unit-tested directly.

Ported from ``backend/process/validation.py`` as originally written by
maryemGharbi on ``bug/speed638-prevent-process-cretion-injecting-code``
(SPEED-638), and re-aligned field-for-field with this branch's
``dag_factory/schema.py`` (display name / description limits, the dag_id and
pipeline-name charsets, and cron-field range checking, all of which differ
from that branch's own factory schema).
"""

import json
import re
from datetime import date as _date
from datetime import datetime

from utils.pipeline_names import strip_hpl_suffix

# Mirrors dag_factory/schema.py _MAX_DISPLAY_NAME / _MAX_DESCRIPTION.
MAX_DISPLAY_NAME_LEN = 128
MAX_DESCRIPTION_LEN = 1024

SCHEDULE_PRESETS = frozenset({"@once", "@hourly", "@daily", "@weekly", "@monthly", "@yearly", "@annually"})

# Mirrors dag_factory/schema.py _DAG_ID. "\Z" and not "$": "$" in Python also
# matches just before a trailing newline, which would let e.g. "abc\n" through
# a pattern meant to allow only a fixed charset.
DAG_ID_PATTERN = re.compile(r"^[A-Za-z][A-Za-z0-9_-]{0,63}\Z")
# Mirrors the stem of dag_factory/schema.py _PIPELINE_FILE; the ".hpl" suffix
# is resolved separately once the stem is known to be safe (see
# process.views._pipeline_file).
PIPELINE_NAME_PATTERN = re.compile(r"^[A-Za-z0-9._-]{1,116}\Z")

# Mirrors dag_factory/schema.py _CRON_FIELD / _CRON_FIELDS.
_CRON_FIELD = re.compile(r"^[0-9*,/-]+\Z")
_CRON_FIELDS = (
    ("minute", 0, 59),
    ("hour", 0, 23),
    ("day of month", 1, 31),
    ("month", 1, 12),
    ("day of week", 0, 7),
)


# What may be put into an Airflow URL. Looser than DAG_ID_PATTERN because Airflow ids of
# processes made before SPEED-638 may carry dots; nothing with a slash, "?", "#", "%" or a
# dot segment ever reaches Airflow (SPEED-1996).
SAFE_DAG_ID = re.compile(r"^[A-Za-z0-9_.-]{1,250}\Z")
SAFE_RUN_ID = re.compile(r"^[A-Za-z0-9_.:+-]{1,200}\Z")
SAFE_TASK_ID = re.compile(r"^[A-Za-z0-9_.-]{1,250}\Z")


def _safe(pattern, value) -> bool:
    return isinstance(value, str) and pattern.fullmatch(value) is not None and value not in {".", ".."}


def is_safe_dag_id(value) -> bool:
    return _safe(SAFE_DAG_ID, value)


def is_safe_run_id(value) -> bool:
    return _safe(SAFE_RUN_ID, value)


def is_safe_task_id(value) -> bool:
    return _safe(SAFE_TASK_ID, value)


class ProcessValidationError(ValueError):
    """Raised with a user-facing message when a process field is rejected."""


def _reject_control_chars(field, value):
    if any(ch < " " or ch == "\x7f" for ch in value):
        raise ProcessValidationError(f"{field} must not contain control characters")


def validate_name(value) -> str:
    """The process display name -- becomes the DAG's ``display_name``."""
    if not isinstance(value, str) or not value.strip():
        raise ProcessValidationError("Process name must not be empty")
    if len(value) > MAX_DISPLAY_NAME_LEN:
        raise ProcessValidationError(f"Process name must be at most {MAX_DISPLAY_NAME_LEN} characters")
    _reject_control_chars("Process name", value)
    return value


# Core-generated ids for the assistant start with this (process.agent_ids). A person may not
# take one, so an id of this shape always came from Core.
RESERVED_ID_PREFIX = "agt_"


def validate_dag_id(value) -> str:
    if not isinstance(value, str) or not DAG_ID_PATTERN.match(value):
        raise ProcessValidationError("DAG ID contains unpermitted characters")
    if value.lower().startswith(RESERVED_ID_PREFIX):
        raise ProcessValidationError(f"DAG ID must not start with {RESERVED_ID_PREFIX}, which Core reserves")
    return value


def validate_pipeline_name(value) -> str:
    """The pipeline name with or without its ``.hpl`` suffix; returned as given."""
    if not isinstance(value, str):
        raise ProcessValidationError("Pipeline name contains unpermitted characters")
    stem = strip_hpl_suffix(value)
    if not PIPELINE_NAME_PATTERN.match(stem):
        raise ProcessValidationError("Pipeline name contains unpermitted characters")
    return value


def validate_description(value) -> str:
    """Normalize the description to text, then validate the result.

    The process wizard sends an object (a structured description); everything
    else must already be a string. Serializing first means the length cap and
    the control-character check apply to what the factory will actually store.
    """
    if value is None:
        text = ""
    elif isinstance(value, str):
        text = value
    elif isinstance(value, dict):
        text = json.dumps(value, sort_keys=True)
    else:
        raise ProcessValidationError("Description must be a string or an object")
    if len(text) > MAX_DESCRIPTION_LEN:
        raise ProcessValidationError(f"Description must be at most {MAX_DESCRIPTION_LEN} characters")
    _reject_control_chars("Description", text)
    return text


def _cron_field_in_range(field, low, high) -> bool:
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


def validate_schedule_interval(value):
    """Return a validated schedule string, or ``None`` for an unscheduled process."""
    if value is None:
        return None
    if not isinstance(value, str):
        raise ProcessValidationError("Schedule interval must be a string")
    value = value.strip()
    if not value or value.lower() == "none":
        return None
    if value in SCHEDULE_PRESETS:
        return value
    fields = value.split()
    if len(fields) != 5:
        raise ProcessValidationError("Schedule interval must be an Airflow preset or a 5-field cron expression")
    for field, (name, low, high) in zip(fields, _CRON_FIELDS, strict=True):
        if not _cron_field_in_range(field, low, high):
            raise ProcessValidationError(f"Schedule interval: {name} must be within {low}-{high}")
    return value


def validate_start_date(value) -> datetime:
    if not isinstance(value, str):
        raise ProcessValidationError("Date must be an ISO-formatted string")
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        raise ProcessValidationError("Date must be an ISO-formatted string") from None
    try:
        _date(parsed.year, parsed.month, parsed.day)
    except ValueError:
        raise ProcessValidationError("Date is not a valid calendar date") from None
    return parsed


def validate_create_payload(data) -> dict:
    """Validate the whole process-creation payload, raising on the first problem.

    Returns the normalized fields; ``description`` defaults to ``""`` and
    ``schedule_interval`` to ``None`` when omitted, matching the optionality of
    ``dag_factory/schema.py``.
    """
    for field in ("name", "id", "pipeline", "date"):
        if data.get(field) is None:
            raise ProcessValidationError(f"Missing required field: {field}")

    return {
        "name": validate_name(data.get("name")),
        "dag_id": validate_dag_id(data.get("id")),
        "pipeline": validate_pipeline_name(data.get("pipeline")),
        "description": validate_description(data.get("description")),
        "schedule_interval": validate_schedule_interval(data.get("schedule_interval")),
        "date": validate_start_date(data.get("date")),
    }

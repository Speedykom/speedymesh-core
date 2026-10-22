"""The Hop editor's pipeline check: what a pipeline needs, in words a non-technical user can act on.

Each check names the step it is about, so the editor's panel can say
"“Filter rows” leads nowhere" instead of a code. ``check_pipeline_validity``
(validator.py) still sets the pipeline's single status; this list explains it
and adds advice that does not block a run.
"""

import xml.etree.ElementTree as ET

from .rules.parquet_file_output_rule import ParquetFileOutputRule

ERROR = "error"
WARNING = "warning"
OK = "ok"

OUTPUT_TYPE = "ParquetFileOutput"
# Placeholder and stop steps: rows reaching them are not lost by mistake,
# and one with nothing before it does not read any data.
ENDING_TYPES = frozenset({"Abort", "Dummy", "WriteToLog"})


def _check(check_id, level, steps=(), detail=None):
    return {"id": check_id, "level": level, "steps": list(steps), "detail": detail}


def _hops(root):
    order = root.find("order")
    if order is None:
        return []
    return [(hop.findtext("from"), hop.findtext("to")) for hop in order.iter("hop") if hop.findtext("enabled") != "N"]


def _typed_password_steps(root):
    """Steps (and database connections) holding a password that is not a ${VARIABLE}."""
    holders = [(t.findtext("name"), t) for t in root.findall("transform")]
    holders += [(c.findtext("name"), c) for c in root.findall("connection")]
    found = []
    for name, element in holders:
        for child in element.iter():
            if not child.tag.lower().endswith("password"):
                continue
            value = (child.text or "").strip()
            # Hop saves an empty password as "Encrypted " with nothing after it.
            if value and value != "Encrypted" and "${" not in value:
                found.append(name)
                break
    return found


def check(xml_content):
    """The pipeline's checks, errors first: ``[{"id", "level", "steps", "detail"}]``."""
    root = ET.fromstring(xml_content)
    transforms = [(t.findtext("name"), t.findtext("type"), t) for t in root.findall("transform")]
    hops = _hops(root)
    has_incoming = {to for _, to in hops}
    has_outgoing = {source for source, _ in hops}
    checks = []

    # A placeholder such as Dummy starts no data, even with nothing before it.
    sources = [
        name
        for name, kind, _ in transforms
        if kind != OUTPUT_TYPE and kind not in ENDING_TYPES and name not in has_incoming
    ]
    if sources:
        checks.append(_check("reads_data", OK, sources))
    else:
        checks.append(_check("no_source", ERROR))

    outputs = [(name, element) for name, kind, element in transforms if kind == OUTPUT_TYPE]
    if not outputs:
        checks.append(_check("output_missing", ERROR))
    elif len(outputs) > 1:
        checks.append(_check("output_several", ERROR, [name for name, _ in outputs]))
    else:
        name, element = outputs[0]
        valid, code = ParquetFileOutputRule(element).is_valid()
        if not valid:
            checks.append(_check("output_setting", ERROR, [name], code))
        elif name not in has_incoming:
            checks.append(_check("output_not_connected", ERROR, [name]))
        else:
            checks.append(_check("output_ok", OK, [name]))

    dead_ends = [
        name
        for name, kind, _ in transforms
        if kind != OUTPUT_TYPE and kind not in ENDING_TYPES and name not in has_outgoing
    ]
    if dead_ends:
        checks.extend(_check("dead_end", WARNING, [name]) for name in dead_ends)
    elif transforms:
        checks.append(_check("no_dead_ends", OK))

    typed = _typed_password_steps(root)
    if typed:
        checks.extend(_check("typed_password", WARNING, [name]) for name in typed)
    else:
        checks.append(_check("no_typed_password", OK))

    rank = {ERROR: 0, WARNING: 1, OK: 2}
    return sorted(checks, key=lambda item: rank[item["level"]])


def blocking(checks):
    """The checks that stop a test run."""
    return [item for item in checks if item["level"] == ERROR]

"""Read the shape of a JSON answer so the wizard can suggest how to extract it.

Paths use the API template's syntax: keys separated by dots, each optionally
indexed (``data.items[0].name``). A key holding a dot (OData's
``@odata.nextLink``) only works at the top of the answer, where the template
looks the whole path up as one key first.
"""

import re

COLUMN_NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
ROW_JSON = "row_json"

MAX_DEPTH = 3
MAX_COLUMNS = 40
SAMPLE_ROWS = 5
EXAMPLE_LENGTH = 80
_KEY = re.compile(r"^[^.\[\];=\s]+$")
_NEXT_NAME = re.compile(r"next", re.IGNORECASE)
_ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_ISO_DATETIME = re.compile(r"^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$")


def _join(parent, key):
    return f"{parent}.{key}" if parent else key


def _addressable(parent, key):
    """Whether the template can reach ``key`` under ``parent``."""
    return bool(_KEY.match(key)) or (not parent and bool(key) and not any(c in key for c in "[];=\t\n "))


def value_at(value, path):
    """The value at ``path``, looked up as the template does."""
    if isinstance(value, dict) and path in value:
        return value[path]
    current = value
    for step in path.split("."):
        match = re.match(r"^(.+?)(?:\[(\d+)\])?$", step)
        if not isinstance(current, dict):
            return None
        current = current.get(match.group(1))
        if match.group(2) is not None:
            index = int(match.group(2))
            current = current[index] if isinstance(current, list) and index < len(current) else None
        if current is None:
            return None
    return current


def row_lists(answer):
    """Where lists of rows are: [{"path", "count"}], the longest first."""
    if isinstance(answer, list):
        return [{"path": "", "count": len(answer)}]
    found = []

    def walk(value, parent, depth):
        if depth > MAX_DEPTH or not isinstance(value, dict):
            return
        for key, child in value.items():
            if not _addressable(parent, key):
                continue
            path = _join(parent, key)
            if isinstance(child, list):
                found.append({"path": path, "count": len(child)})
            elif isinstance(child, dict) and _KEY.match(key):
                walk(child, path, depth + 1)

    walk(answer, "", 1)
    if not found and isinstance(answer, dict):
        # One record per call: the whole answer is the row.
        return [{"path": "", "count": 1}]
    return sorted(found, key=lambda entry: -entry["count"])


def next_links(answer):
    """Fields that look like the next page's address, such as next or links.next."""
    found = []

    def walk(value, parent, depth):
        if depth > 2 or not isinstance(value, dict):
            return
        for key, child in value.items():
            if not _addressable(parent, key):
                continue
            path = _join(parent, key)
            if _NEXT_NAME.search(key) and (child is None or isinstance(child, str)):
                found.append(path)
            elif isinstance(child, dict) and _KEY.match(key):
                walk(child, path, depth + 1)

    walk(answer, "", 1)
    return found


def _column_name(path, taken):
    name = re.sub(r"[^A-Za-z0-9_]+", "_", path.replace("[0]", "")).strip("_").lower() or "field"
    if not COLUMN_NAME.match(name):
        name = f"f_{name}"
    base, n = name, 2
    while name in taken or name == ROW_JSON:
        name, n = f"{base}_{n}", n + 1
    taken.add(name)
    return name


def _example(value):
    if value is None:
        return None
    text = value if isinstance(value, str) else str(value).lower() if isinstance(value, bool) else str(value)
    return text if len(text) <= EXAMPLE_LENGTH else text[: EXAMPLE_LENGTH - 1] + "…"


def column_type(values):
    """The column type the values suggest; text unless every value fits another one.

    Numbers written as strings stay text: they are often codes ("0012").
    """
    values = [value for value in values if value is not None and value != ""]
    if not values:
        return "text"
    if all(isinstance(value, bool) for value in values):
        return "boolean"
    if all(isinstance(value, int) and not isinstance(value, bool) for value in values):
        return "integer"
    if all(isinstance(value, (int, float)) and not isinstance(value, bool) for value in values):
        return "number"
    if all(isinstance(value, str) and _ISO_DATE.match(value) for value in values):
        return "date"
    if all(isinstance(value, str) and (_ISO_DATE.match(value) or _ISO_DATETIME.match(value)) for value in values):
        return "datetime"
    return "text"


def columns(rows):
    """Suggested columns for ``rows``: [{"name", "path", "type", "example"}], in the rows' order."""
    paths = []

    def walk(value, parent, depth):
        if isinstance(value, dict):
            if depth > MAX_DEPTH:
                return
            for key, child in value.items():
                if _KEY.match(key):
                    walk(child, _join(parent, key), depth + 1)
        elif isinstance(value, list):
            if value and parent and depth <= MAX_DEPTH:
                walk(value[0], f"{parent}[0]", depth + 1)
        elif parent and parent not in paths:
            paths.append(parent)

    for row in rows[:50]:
        walk(row, "", 0)
    taken, suggested = set(), []
    for path in paths[:MAX_COLUMNS]:
        values = [value_at(row, path) for row in rows[:50]]
        example = next((value for value in values if value is not None), None)
        suggested.append(
            {"name": _column_name(path, taken), "path": path, "type": column_type(values), "example": _example(example)}
        )
    return suggested


def describe(answer, rows_path=None):
    """What the wizard shows after looking at an answer."""
    lists = row_lists(answer)
    if rows_path is None:
        rows_path = lists[0]["path"] if lists else ""
    rows = value_at(answer, rows_path) if rows_path else answer
    if isinstance(rows, dict):
        rows = [rows]
    if not isinstance(rows, list):
        rows = []
    objects = [row for row in rows if isinstance(row, dict)]
    suggested = columns(objects)
    sample = [
        {column["path"]: _example(value_at(row, column["path"])) for column in suggested}
        for row in objects[:SAMPLE_ROWS]
    ]
    return {
        "rowLists": lists,
        "rowsPath": rows_path,
        "rowCount": len(rows),
        "nextLinks": next_links(answer),
        "columns": suggested,
        "sample": sample,
    }

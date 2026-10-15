"""Read the shape of a CSV file so the wizard can suggest its columns.

The web CSV template finds columns by header name and reads the delimiter the
same way (the one the header line uses most, outside quotes), so what is
suggested here is what a run reads.
"""

import csv
import io
import re

from utils.update_hpl_file import WEB_FILE_HEADER

from .json_shape import _column_name, _example

DELIMITERS = {"comma": ",", "semicolon": ";", "tab": "\t", "pipe": "|"}
SAMPLE_ROWS = 5
MAX_COLUMNS = 60
ROW_NUMBER = "row_number"

_INTEGER = re.compile(r"^[-+]?(0|[1-9]\d{0,14})$")
_INTEGER_CODE = re.compile(r"^[-+]?0\d+$")
_NUMBER = re.compile(r"^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$")
_BOOLEAN = {"true", "false", "yes", "no"}
_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_DATETIME = re.compile(r"^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$")


def guess_delimiter(text):
    """The delimiter the header line uses most, outside quotes; a comma when none."""
    counts = dict.fromkeys(DELIMITERS.values(), 0)
    quoted = False
    for ch in text[:65536]:
        if ch == '"':
            quoted = not quoted
        elif not quoted and ch in "\r\n":
            break
        elif not quoted and ch in counts:
            counts[ch] += 1
    best = max(counts, key=lambda d: counts[d])
    return best if counts[best] else ","


def text_column_type(values):
    """The column type text values suggest; text unless every value fits another one.

    Integers with a leading zero ("0012") stay text: they are codes.
    """
    values = [value.strip() for value in values if value and value.strip()]
    if not values:
        return "text"
    if all(_INTEGER.match(value) for value in values):
        return "integer"
    if all(_NUMBER.match(value) and not _INTEGER_CODE.match(value) for value in values):
        return "number"
    if all(value.lower() in _BOOLEAN for value in values):
        return "boolean"
    if all(_DATE.match(value) for value in values):
        return "date"
    if all(_DATE.match(value) or _DATETIME.match(value) for value in values):
        return "datetime"
    return "text"


def describe(text, delimiter="auto", complete=True):
    """What the wizard shows after reading the start of a CSV file.

    ``complete`` is False when only the start of a large file was read; its
    last, possibly cut line is then dropped.
    """
    if text.startswith("\ufeff"):
        text = text[1:]
    separator = DELIMITERS.get(delimiter) or guess_delimiter(text)
    lines = list(csv.reader(io.StringIO(text, newline=""), delimiter=separator))
    if not complete and len(lines) > 1:
        lines = lines[:-1]
    lines = [line for line in lines if line != []]
    if not lines:
        return {"delimiter": separator, "header": [], "rowCount": 0, "columns": [], "sample": []}
    header = [title.strip() for title in lines[0]]
    rows = lines[1:]
    taken, columns, seen = {ROW_NUMBER}, [], set()
    for index, title in enumerate(header[:MAX_COLUMNS]):
        if not title or title in seen or not WEB_FILE_HEADER.match(title):
            continue
        seen.add(title)
        values = [row[index] if index < len(row) else "" for row in rows[:200]]
        example = next((value for value in values if value.strip()), None)
        columns.append(
            {
                "name": _column_name(title, taken),
                "path": title,
                "type": text_column_type(values),
                "example": _example(example),
            }
        )
    sample = [
        {
            column["path"]: _example(
                row[header.index(column["path"])] if header.index(column["path"]) < len(row) else None
            )
            for column in columns
        }
        for row in rows[:SAMPLE_ROWS]
    ]
    return {
        "delimiter": next((name for name, value in DELIMITERS.items() if value == separator), "comma"),
        "header": header,
        "rowCount": len(rows),
        "columns": columns,
        "sample": sample,
    }

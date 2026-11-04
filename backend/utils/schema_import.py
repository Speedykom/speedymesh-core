"""Schema import adapter over the ``datacontract-cli`` importers.

Upload a file of real data (CSV / Parquet / JSON / Excel) and get a
reviewable schema *proposal* shaped exactly like the frontend's
``Property``/schema model -- without typing it and without writing anything.
The CLI's csv/parquet/json importers return a ``DataContractSpecification``;
this module is the seam that normalizes it onto our vocabulary
(``LOGICAL_TYPES`` and the constraint vocabulary), sanitizes property names,
and reports loudly and structured (as
``ImportWarning`` objects) everything it had to rename, coerce or drop. Excel
data files have no CLI importer of their own, so their first sheet is
exported to a bounded temp CSV and run through the same pipeline.

This module only ever reads a data file: it infers column names and types from
real rows. Constraints are intentionally left for the user to review and set.

Caller contract: the caller spools the uploaded file to a temp path and is
responsible for deleting it (``views.py`` already imports ``tempfile``).  We
never touch ``uploaded_file`` streams here.
"""

from __future__ import annotations

import csv
import io
import json
import logging
import os
import re
import tempfile
from dataclasses import dataclass
from dataclasses import field as dataclass_field
from typing import Any, Dict, List, Optional, Set

from datacontract.model.data_contract_specification import (
    DataContractSpecification,
)
from django.conf import settings

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Vocabulary we import into -- the seven chips in LOGICAL_TYPES plus the
# three constraint strings and the physical type from the frontend.
# ---------------------------------------------------------------------------
LOGICAL_TYPES = {
    "string",
    "integer",
    "bigint",
    "double",
    "timestamp",
    "datetime",
    "boolean",
}

# DATA_OBJECT_TYPES in the frontend only defines "table" today.
PHYSICAL_TYPE_TABLE = "table"

# Max example/data rows we ever surface to the wizard's Sample Data step.
MAX_EXAMPLE_ROWS = 10

# The CLI's data-file importers sample at most this many rows for inference.
# Used only to detect "file longer than the sample" for a warning.
DATA_IMPORTER_SAMPLE_LIMIT = 1000

# Resource bounds applied *before* the importers run. The upload cap bounds the
# byte size on the wire, not what a parser expands a hostile file into: a
# 200 KB compressed xlsx or a few-KB sparse-cell xlsx can exhaust a 300 MiB
# worker, and a wide/deep CSV drives a slow per-column DuckDB scan. These limits
# reject such files cheaply (declared worksheet dimensions / row and column
# counts) so the import never starts on something that big.
#
# Rows x columns are checked *independently and as a product*: independent
# ceilings alone still admit 50_000 x 1_000 (50M cells) sheets that OOM-kill a
# worker (signal 9). The cell budget (rows * columns) closes that hole.
MAX_DATAFILE_ROWS = 250_000
MAX_DATAFILE_COLUMNS = 1_000
MAX_DATAFILE_CELLS = 1_000_000


# Max file size the import preview accepts. Mirrors the platform's per-deployment UPLOAD_MAX_FILE_SIZE_BYTES (default 100 MiB) so the limit we show users matches what the endpoint actually refuses over.
MAX_IMPORT_FILE_SIZE_BYTES = settings.UPLOAD_MAX_FILE_SIZE_BYTES


# ---------------------------------------------------------------------------
# Proposal + warning shape (JSON-serializable; mirrors frontend Property).
# ---------------------------------------------------------------------------
@dataclass
class ImportWarning:
    """A structured notice about a rename / coercion / drop.

    ``code`` is the stable machine key the frontend i18n maps to copy;
    ``detail`` is a human-readable fallback (and the original value).
    """

    code: str
    detail: str = ""
    property: Optional[str] = None


@dataclass
class ImportProposal:
    """What the adapter returns for the review step, before anything is applied.

    ``properties`` are plain dicts matching the frontend ``Property`` shape:
    ``{name, logicalType, constraints: [...]}``.
    """

    schema_name: str
    physical_type: str
    properties: List[Dict[str, Any]]
    sample_rows: List[Dict[str, Any]] = dataclass_field(default_factory=list)
    warnings: List[ImportWarning] = dataclass_field(default_factory=list)
    # File metadata surfaced to the wizard for the side-by-side review banner.
    file_name: str = ""
    file_type: str = ""
    file_size_bytes: int = 0
    columns: int = 0
    rows: int = 0
    # Upload bytes and parsed-cell limits are independent, separately reported
    # bounds.
    max_supported_size_bytes: int = 0
    max_supported_size_label: str = ""
    max_supported_cells: int = 0
    max_supported_cells_label: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return {
            "schema_name": self.schema_name,
            "physical_type": self.physical_type,
            "properties": self.properties,
            "sample_rows": self.sample_rows,
            "warnings": [vars(w) for w in self.warnings],
            "file_name": self.file_name,
            "file_type": self.file_type,
            "file_size_bytes": self.file_size_bytes,
            "columns": self.columns,
            "rows": self.rows,
            "max_supported_size_bytes": self.max_supported_size_bytes,
            "max_supported_size_label": self.max_supported_size_label,
            "max_supported_cells": self.max_supported_cells,
            "max_supported_cells_label": self.max_supported_cells_label,
        }


# ---------------------------------------------------------------------------
# Name sanitization: satisfy isValidObjectOrPropertyName (letters, numbers,
# underscores; no leading digit; no SQL reserved words) and de-duplicate.
# ---------------------------------------------------------------------------
_VALID_NAME_RE = re.compile(r"[^A-Za-z0-9_]")

# Full mirror of the frontend SQL_RESERVED_KEYWORDS (formValidators.ts) plus
# legacy extras the adapter already guarded (between/grant/values). The
# frontend validator rejects them, so the adapter must not produce them
# either. Keep in sync with formValidators.ts.
_RESERVED_WORDS = frozenset(
    w.lower()
    for w in (
        "all",
        "analyse",
        "analyze",
        "and",
        "any",
        "array",
        "as",
        "asc",
        "asymmetric",
        "asof",
        "at",
        "anti",
        "authorization",
        "between",
        "binary",
        "both",
        "case",
        "cast",
        "check",
        "collate",
        "collation",
        "column",
        "columns",
        "concurrently",
        "constraint",
        "create",
        "cross",
        "default",
        "deferrable",
        "desc",
        "describe",
        "distinct",
        "do",
        "else",
        "end",
        "except",
        "false",
        "fetch",
        "for",
        "foreign",
        "freeze",
        "from",
        "full",
        "generated",
        "glob",
        "grant",
        "group",
        "having",
        "ilike",
        "in",
        "initially",
        "inner",
        "intersect",
        "into",
        "is",
        "isnull",
        "join",
        "lateral",
        "leading",
        "left",
        "like",
        "limit",
        "load",
        "local",
        "map",
        "match",
        "materialized",
        "natural",
        "not",
        "notnull",
        "null",
        "offset",
        "on",
        "only",
        "or",
        "order",
        "outer",
        "overlaps",
        "pivot",
        "pivot_longer",
        "pivot_wider",
        "placing",
        "positional",
        "primary",
        "qualify",
        "references",
        "returning",
        "restrict",
        "right",
        "select",
        "semi",
        "setof",
        "similar",
        "some",
        "struct",
        "symmetric",
        "table",
        "tablesample",
        "then",
        "to",
        "trailing",
        "true",
        "try_cast",
        "union",
        "unique",
        "unpivot",
        "unpack",
        "using",
        "values",
        "vary",
        "variadic",
        "verbose",
        "when",
        "where",
        "window",
        "with",
    )
)


def _sanitize_name(name: str) -> str:
    """Return a valid property-name identifier from ``name``.

    Rules mirror ``isValidObjectOrPropertyName`` in the frontend:
    letters/numbers/underscores only, no leading digit, no SQL keyword.
    Everything else is stripped/underscored. Empty results become ``_``.

    For CSV headers this is also a security boundary: the upstream
    ``datacontract-cli`` CSV importer turns each header into a *double-quoted*
    DuckDB identifier (``SELECT DISTINCT "<header>" ...``) and builds further
    SQL from that same string. Any double-quote left in the header can close
    that identifier and inject a scalar subquery (e.g. over ``read_text``),
    letting a data file read backend files into ``sample_rows``. We therefore
    drop double-quotes (and backslashes) outright rather than escaping them.
    """
    value = (name or "").strip()
    # Drop characters that can escape a double-quoted DuckDB identifier or are
    # used as identifier escapes in some DuckDB modes.
    value = value.replace('"', "").replace("\\", "")
    value = value.replace(" ", "_")
    value = _VALID_NAME_RE.sub("_", value)
    value = re.sub(r"_+", "_", value).strip("_")
    if not value:
        return "_"
    if value[0].isdigit():
        value = "_" + value
    if value.lower() in _RESERVED_WORDS:
        value = value + "_"
    return value


def _dedupe_property_names(properties: List[Dict[str, Any]], warnings: List[ImportWarning]) -> None:
    """Ensure unique property names in-place (``name``, ``name_2``, ...).

    Exact match: a data contract can legitimately declare both "id" and "ID"
    as distinct properties (e.g. to validate a data product whose real file
    has both), so names differing only in case are not deduped here.

    Mutates ``properties`` in place and appends warnings for each collision.
    """
    seen: Dict[str, int] = {}
    for prop in properties:
        base = prop["name"]
        if base not in seen:
            seen[base] = 1
            continue
        seen[base] = seen[base] + 1
        new_name = f"{base}_{seen[base]}"
        while new_name in seen:
            seen[base] += 1
            new_name = f"{base}_{seen[base]}"
        warnings.append(
            ImportWarning(
                code="duplicate_property_name",
                detail=f"{base} -> {new_name}",
                property=base,
            )
        )
        prop["name"] = new_name
        seen[new_name] = 1


# ---------------------------------------------------------------------------
# Logical-type normalization onto the seven LOGICAL_TYPES chips.
# ODCS and duckdb/pyarrow logical types arrive here; anything without a chip
# is coerced to the nearest type (with a warning naming the original).
# ---------------------------------------------------------------------------
# Exact matches land as-is.
_EXACT_TYPE_MAP = {
    "string": "string",
    "integer": "integer",
    "bigint": "bigint",
    "double": "double",
    "timestamp": "timestamp",
    "datetime": "datetime",
    "boolean": "boolean",
    # ODCS spellings that are already our chips.
    "timestamp_ntz": "timestamp",
    "timestamp_ltz": "timestamp",
    "timestamp_tz": "timestamp",
    "datetime2": "datetime",
    "smalldatetime": "datetime",
}

# Coercions: (source set -> target chip). Order matters; first match wins.
_COERCION_GROUPS: List[tuple[set[str], str]] = [
    ({"float", "decimal", "number", "double precision", "real", "numeric"}, "double"),
    ({"int", "smallint", "tinyint", "mediumint", "short"}, "integer"),
    ({"long", "int64", "uint64", "unsigned big int"}, "bigint"),
    ({"date", "time", "time without time zone"}, "string"),
    (
        {
            "varchar",
            "char",
            "text",
            "character varying",
            "character",
            "uuid",
            "email",
            "json",
            "jsonb",
            "xml",
            "url",
            "phone",
            "enum",
            "bit",
            "varbinary",
            "binary",
            "interval",
            "inet",
            "geography",
            "geometry",
            "multipolygon",
            "point",
        },
        "string",
    ),
    ({"bytes", "blob", "binary large object", "image", "bytea"}, "string"),
    ({"null", "void", "unknown"}, "string"),
]


def normalize_logical_type(
    logical_type: Optional[str], warnings: List[ImportWarning], property_name: str
) -> Optional[str]:
    """Return one of the seven LOGICAL_TYPES chips for ``logical_type``.

    Append a warning naming the original whenever we coerce; append a
    ``unsupported_logical_type`` warning (and return None) for shapes we
    cannot represent at all (nested object/array/struct/map, which imply
    structure our flat model cannot hold).
    """
    if not logical_type:
        return None
    norm = str(logical_type).strip().lower()
    if not norm:
        return None

    # Nulls/unknowns are always safe as string (matches the CSV/JSON importers
    # which default unknown duckdb types to string).
    if norm in ("null", "unknown", "void"):
        return "string"

    if norm in _EXACT_TYPE_MAP:
        return _EXACT_TYPE_MAP[norm]

    # Structured shapes that have no flat representation here (geography and
    # friends are scalar spatial values, so they coerce to string instead).
    if norm in ("object", "array", "struct", "map", "list", "record", "variant"):
        warnings.append(
            ImportWarning(
                code="unsupported_logical_type",
                detail=f"{property_name}: {logical_type} cannot be represented in a flat schema and was dropped",
                property=property_name,
            )
        )
        return None

    for sources, target in _COERCION_GROUPS:
        if norm in sources:
            warnings.append(
                ImportWarning(
                    code="type_coerced",
                    detail=f"{property_name}: {logical_type} -> {target}",
                    property=property_name,
                )
            )
            return target

    # Anything else falls back to string, loudly.
    warnings.append(
        ImportWarning(
            code="type_coerced",
            detail=f"{property_name}: {logical_type} -> string",
            property=property_name,
        )
    )
    return "string"


# ---------------------------------------------------------------------------
# Data file (CSV / Parquet / JSON / Excel) -> proposal.
# The CLI's csv/parquet/json importers return a DataContractSpecification
# (the spec, not ODCS), so this is the explicit field mapping that converts
# onto our proposal shape. Excel data files (.xlsx) have no CLI importer,
# so the first sheet is exported to a bounded temp CSV and run through the
# same CSV pipeline (sanitize -> bound -> import_csv).
# ---------------------------------------------------------------------------
class SchemaImportError(Exception):
    """Raised when an import cannot produce a proposal (bad/missing/empty file,
    unsupported format). The view maps this to a 400 response."""


_DATA_EXTENSION_IMPORTERS = {
    "csv": "csv",
    "parquet": "parquet",
    "json": "json",
    "ndjson": "json",
    "xlsx": "excel",
}


def _human_size(num_bytes: int) -> str:
    """Human readable file size (e.g. `42 MB`), to show users the supported-file
    size limit. Falls back to the raw number when the value is tiny, so a
    parenthetical never shows on a 0-byte file."""
    if num_bytes <= 0:
        return "0 B"
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if num_bytes < 1024.0:
            return f"{num_bytes:.0f} {unit}" if unit == "B" else f"{num_bytes:.1f} {unit}"
        num_bytes /= 1024.0
    return f"{num_bytes:.1f} PB"


def _extension_of(filename: str) -> str:
    if not filename:
        return ""
    return os.path.splitext(filename)[1].lower().lstrip(".")


def _atomic_write(file_path: str, content: bytes) -> None:
    """Atomically replace ``file_path`` with ``content`` (write a sibling temp, then rename)."""
    directory = os.path.dirname(os.path.abspath(file_path)) or "."
    fd, tmp = tempfile.mkstemp(dir=directory, prefix=".import-", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(content)
        os.replace(tmp, file_path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _csv_header_end_bytes(raw: bytes) -> int:
    """Byte-offset twin of the header-boundary scan below, so the body never
    has to be decoded (and therefore never re-encoded, which would corrupt
    any non-UTF-8 byte in it) just to find where the header ends.
    """
    in_quotes = False
    i, n = 0, len(raw)
    while i < n:
        c = raw[i]
        if in_quotes:
            if c == 0x22:  # b'"'
                if i + 1 < n and raw[i + 1] == 0x22:
                    i += 2
                    continue
                in_quotes = False
        else:
            if c == 0x22:
                in_quotes = True
            elif c == 0x0A:  # b'\n'
                return i + 1
            elif c == 0x0D:  # b'\r'
                return i + 2 if i + 1 < n and raw[i + 1] == 0x0A else i + 1
        i += 1
    return n


def _sanitize_csv_headers(file_path: str, warnings: List[ImportWarning]) -> Dict[str, Optional[str]]:
    """Rewrite a CSV's header row with already-sanitized column names.

    The datacontract-cli CSV importer interpolates the raw header straight into
    DuckDB SQL (``SELECT DISTINCT \"<name>\" ...``). A ``"`` inside a header can
    close that quoted identifier and append a scalar subquery (e.g. over
    ``read_text``), letting a data file read backend files into ``sample_rows``.
    That happens *before* our ``_sanitize_name`` runs on the resulting fields, so
    the raw header must never reach the importer. This rewrites the file so every
    header is already a safe identifier, and reports each rename.

    DuckDB also resolves identifiers case-insensitively, so two sanitized names
    differing only by case (e.g. "id" and "ID") would read as a single column if
    written back verbatim -- silently losing the second one. A column that would
    collide this way is instead written to the file under a positional
    placeholder; the returned map sends each name actually written back to the
    real property name, so the caller can restore it on the model's fields after
    the importer runs. The placeholder is purely a read-time detail and is never
    itself reported as a rename.

    A blank header (e.g. a trailing delimiter, or an Excel column with no
    header cell) maps to ``None`` instead of a name: it isn't a real column,
    just a formatting artifact, so the caller drops it rather than keeping a
    "_" property with nothing meaningful in it.

    Data rows are left byte-for-byte untouched (only the header record is
    replaced, preserving its original line terminator): the body is read and
    written back as raw bytes, never decoded, so a non-UTF-8 byte in it is
    never mangled into a replacement character. Returns {name written to the
    file: real property name, or None if the column should be dropped} in
    file column order, so the caller can also use its length as the column
    count.
    """
    try:
        with open(file_path, "rb") as fh:
            raw = fh.read()
    except OSError as exc:
        raise SchemaImportError("The uploaded CSV file could not be read.") from exc

    if not raw:
        return {}

    if raw.startswith(b"\xef\xbb\xbf"):
        raw = raw[3:]

    # Spreadsheet exports often start with blank lines. DuckDB skips them, so the
    # header is the first non-blank line; the file is rewritten without them.
    leading_blank = re.match(rb"(?:[ \t]*(?:\r\n|\n|\r))+", raw)
    if leading_blank:
        raw = raw[leading_blank.end() :]

    end = _csv_header_end_bytes(raw)
    header_bytes, body = raw[:end], raw[end:]

    # Decoded leniently for sniffing/field-splitting only -- this text is
    # never written back, so a mis-decoded byte here cannot corrupt data.
    header_raw = header_bytes.decode("utf-8", errors="replace")
    sniff_sample = (header_bytes + body[:8192]).decode("utf-8", errors="replace")

    # Sniff the delimiter over the header plus a little body so single-column
    # files and semicolon/tab-delimited files still detect correctly.
    try:
        dialect = csv.Sniffer().sniff(sniff_sample, delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel

    try:
        fields = next(csv.reader(io.StringIO(header_raw), dialect=dialect))
    except (csv.Error, StopIteration) as exc:
        raise SchemaImportError("The CSV file has an unreadable header row.") from exc

    changed = bool(leading_blank)
    sanitized: List[Optional[str]] = []
    for index, name in enumerate(fields):
        if not name.strip():
            # A blank header (e.g. a trailing delimiter, or a truly empty
            # Excel column) names no real column -- drop it instead of
            # inventing a "_" property with nothing meaningful in it.
            warnings.append(
                ImportWarning(code="blank_header_dropped", detail=f"Column {index + 1} has no header and was dropped")
            )
            sanitized.append(None)
            changed = True
            continue
        if '"' in name or "\\" in name:
            # A quote or backslash survives csv parsing only when the raw header
            # used malformed quoting -- exactly the shape that tries to escape
            # the importer's double-quoted DuckDB identifier. Scrubbing those
            # characters in place would keep the rest of the attacker-chosen
            # text (e.g. "read_text") visible in the resulting name, so replace
            # the whole field with a generated, non-attacker-controlled name.
            safe = f"column_{index}"
        else:
            safe = _sanitize_name(name)
        if safe != name:
            warnings.append(ImportWarning(code="property_renamed", detail=f"{name} -> {safe}", property=name))
            changed = True
        sanitized.append(safe)

    # DuckDB identifiers are case-insensitive: writing two sanitized names
    # differing only by case straight into the file would make DuckDB read
    # them as one column. The first occurrence keeps its real name; anything
    # that would collide with an already-used name (case-insensitively) is
    # written under a placeholder instead, so the file never actually carries
    # two headers DuckDB can't tell apart. No warning here -- the real name
    # (returned via name_map) is what the user sees, nothing was renamed.
    # A dropped (blank-header) column also gets a placeholder, purely to keep
    # every row's column count aligned with the header -- name_map sends it to
    # None so the caller drops it rather than treating it as a real property.
    used_lower: Set[str] = set()
    written: List[str] = []
    name_map: Dict[str, Optional[str]] = {}
    for index, safe in enumerate(sanitized):
        if safe is None:
            placeholder = f"csvcol_{index}_"
            written.append(placeholder)
            name_map[placeholder] = None
            continue
        if safe.lower() in used_lower:
            placeholder = f"csvcol_{index}_"
            written.append(placeholder)
            name_map[placeholder] = safe
            changed = True
        else:
            written.append(safe)
            name_map[safe] = safe
        used_lower.add(safe.lower())

    if changed:
        # Replace the header record wholesale with the names actually written,
        # joined by the sniffed delimiter. These only ever contain
        # ``[A-Za-z0-9_]``, so the join is a well-formed CSV record for this
        # dialect -- no re-quoting decisions, and no reliance on mapping logical
        # csv fields onto the raw header's physical delimiter positions
        # (unsound when fields carry quotes).
        #
        # The record terminator MUST go back: header_bytes includes it and the
        # join below does not. Forgetting it merges the header into the first
        # data row -- the importer then reads the file headerless and every
        # column becomes DuckDB's generic column0..columnN.
        if header_bytes.endswith(b"\r\n"):
            terminator = b"\r\n"
        elif header_bytes.endswith(b"\n"):
            terminator = b"\n"
        elif header_bytes.endswith(b"\r"):
            terminator = b"\r"
        else:
            terminator = b""
        new_header = (dialect.delimiter.join(written)).encode("ascii") + terminator
        _atomic_write(file_path, new_header + body)

    return name_map


def _validate_csv_header(file_path: str, name_map: Dict[str, Optional[str]], label: str) -> None:
    """Ensure DuckDB reads the header that the sanitizer wrote."""
    try:
        import duckdb

        with duckdb.connect(database=":memory:") as con:
            skip_rows = con.execute("SELECT SkipRows FROM sniff_csv(?, sample_size = 1000)", [file_path]).fetchone()[0]
            columns = [
                column[0]
                for column in con.execute(
                    "SELECT * FROM read_csv_auto(?, hive_partitioning = false, "
                    "auto_type_candidates = ['BOOLEAN', 'INTEGER', 'BIGINT', 'DOUBLE', 'VARCHAR']) LIMIT 0",
                    [file_path],
                ).description
            ]
    except Exception as exc:
        # Not a header question (e.g. a file that is not UTF-8): say what DuckDB said, without paths.
        logger.warning("CSV header validation could not read the file", exc_info=True)
        raise SchemaImportError(_parse_failure_message(label, exc)) from exc

    if (
        skip_rows != 0
        or len(columns) != len(name_map)
        or set(columns) != set(name_map)
        or any(not re.fullmatch(r"[A-Za-z0-9_]+", name) for name in columns)
    ):
        logger.warning(
            "CSV header validation rejected a mismatched header (skip_rows=%s, expected_columns=%s, actual_columns=%s)",
            skip_rows,
            len(name_map),
            len(columns),
        )
        raise SchemaImportError(f"The {label} has an unsafe header.")


def _check_cell_budget(rows: int, cols: int, max_rows: int, max_cols: int, max_cells: int, label: str) -> None:
    """Reject when rows, columns, or their product exceed the budgets."""
    if rows > max_rows or cols > max_cols:
        raise SchemaImportError(
            f"{label} is too large to import: its largest sheet is "
            f"{rows} rows x {cols} columns (limit {max_rows}x{max_cols})."
        )
    if rows * cols > max_cells:
        raise SchemaImportError(
            f"{label} is too large to import: its largest sheet declares "
            f"{rows * cols:,} cells ({rows} rows x {cols} columns; limit {max_cells:,} cells)."
        )


def _workbook_dimensions(file_path: str) -> tuple:
    """Cheapest declared (rows, cols) across sheets, without loading values."""
    from openpyxl import load_workbook

    try:
        wb = load_workbook(file_path, read_only=True, data_only=False)
    except Exception:
        return 0, 0  # not readable as xlsx; real importer produces the 400
    try:
        dims = [(ws.max_row or 0, ws.max_column or 0) for ws in wb.worksheets] or [(0, 0)]
        return max(dims, key=lambda rc: rc[0] * rc[1])
    finally:
        wb.close()


def _assert_datafile_bounded(row_count: Optional[int], column_count: Optional[int]) -> None:
    """Reject a data file whose size would make the pinned importer expand
    unboundedly, before the parse begins.

    Takes pre-computed counts, shared with the later warning below.
    """
    if column_count is not None and column_count > MAX_DATAFILE_COLUMNS:
        raise SchemaImportError(
            f"The data file has {column_count} columns, which exceeds the import limit of {MAX_DATAFILE_COLUMNS}."
        )
    if row_count is not None and row_count > MAX_DATAFILE_ROWS:
        raise SchemaImportError(
            f"The data file has {row_count} rows, which exceeds the import limit of {MAX_DATAFILE_ROWS}."
        )
    if row_count is not None and column_count is not None and row_count * column_count > MAX_DATAFILE_CELLS:
        raise SchemaImportError(
            f"The data file declares {row_count * column_count:,} cells "
            f"({row_count} rows x {column_count} columns), which exceeds the import limit of "
            f"{MAX_DATAFILE_CELLS:,} cells."
        )


_PATH_TOKEN_RE = re.compile(r"(?<![A-Za-z0-9_])[/\\][A-Za-z0-9_./\\=-]{1,}")


def _strip_paths(text: str) -> str:
    """Blind absolute filesystem paths (``/tmp/...``, ``/srv/...``) from a string."""
    return _PATH_TOKEN_RE.sub("<path>", text)


def _parse_failure_message(format_label: str, exc: Exception) -> str:
    """A bounded, path-free explanation of an import failure.

    Dependency exceptions carry absolute filesystem paths and stack traces
    (e.g. ``/tmp/...``, ``/srv/...``) which the 400/500 responses would otherwise
    return verbatim. Never embed raw ``str(exc)``; surface a sanitized, truncated
    reason instead.
    """
    reason = getattr(exc, "reason", None)
    detail = _strip_paths(str(reason if reason is not None else exc)).strip()
    if not detail:
        detail = "the file could not be parsed"
    return f"Failed to parse the {format_label}: {detail}"[:600]


def _excel_sheet_to_csv(file_path: str, warnings: List[ImportWarning]) -> str:
    """Export the first sheet of an Excel data file to a bounded temp CSV.

    The cell budget is enforced on declared dimensions *before* any cell values
    are read, so a sparse-cell bomb never reaches the CSV writer. Empty leading
    rows are skipped; the first non-empty row is the header. Returns the temp
    CSV path (caller-owned; same lifecycle as the spooled upload).
    """
    rows, cols = _workbook_dimensions(file_path)
    _check_cell_budget(rows, cols, MAX_DATAFILE_ROWS, MAX_DATAFILE_COLUMNS, MAX_DATAFILE_CELLS, "The Excel data file")
    try:
        from openpyxl import load_workbook
    except ImportError as exc:
        raise SchemaImportError("Excel data files require openpyxl, which is not installed.") from exc
    try:
        wb = load_workbook(file_path, read_only=True, data_only=True)
    except Exception as exc:
        raise SchemaImportError(_parse_failure_message("Excel data file", exc)) from exc
    try:
        if not wb.worksheets:
            raise SchemaImportError("The Excel data file has no worksheets.")
        ws = wb.worksheets[0]
        header: Optional[List[str]] = None
        data_rows: List[List[Any]] = []
        for raw in ws.iter_rows(values_only=True):
            values = list(raw) if raw else []
            if header is None:
                if not any(v is not None and str(v).strip() != "" for v in values):
                    continue  # skip empty leading rows
                header = ["" if v is None else str(v) for v in values]
                continue
            if len(data_rows) >= MAX_DATAFILE_ROWS:
                break
            data_rows.append(values[: len(header)])
    finally:
        wb.close()
    if not header:
        raise SchemaImportError("The Excel data file has no header row.")
    if len(header) > MAX_DATAFILE_COLUMNS:
        raise SchemaImportError(
            f"The data file has {len(header)} columns, which exceeds the import limit of {MAX_DATAFILE_COLUMNS}."
        )
    if len(data_rows) * len(header) > MAX_DATAFILE_CELLS:
        raise SchemaImportError(
            f"The data file declares {len(data_rows) * len(header):,} cells, "
            f"which exceeds the import limit of {MAX_DATAFILE_CELLS:,} cells."
        )
    fd, csv_path = tempfile.mkstemp(prefix="import-excel-", suffix=".csv")
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as fh:
            writer = csv.writer(fh)
            writer.writerow(header)
            for values in data_rows:
                writer.writerow(["" if v is None else v for v in values])
    except BaseException:
        try:
            os.unlink(csv_path)
        except OSError:
            pass
        raise
    try:
        sheet_names = list(wb.sheetnames)
    except Exception:
        sheet_names = []
    if len(sheet_names) > 1:
        warnings.append(
            ImportWarning(
                code="multi_sheet_dropped",
                detail="Only the first worksheet was imported; additional sheets were ignored.",
            )
        )
    return csv_path


def import_from_data_file(file_path: str, filename: str) -> ImportProposal:
    """Run the matching CLI data importer and map the result onto the proposal.

    ``filename`` (the original upload name) selects the format; ``file_path`` is
    the spooled temp file the caller created and owns.
    """
    ext = _extension_of(filename or file_path)
    importer_key = _DATA_EXTENSION_IMPORTERS.get(ext)
    if importer_key is None:
        raise SchemaImportError(f"Unsupported data file format: {ext or 'unknown'}. Use CSV, Parquet, JSON or .xlsx.")

    if os.path.getsize(file_path) == 0:
        raise SchemaImportError("The uploaded data file is empty.")

    warnings: List[ImportWarning] = []
    spec = DataContractSpecification()

    # Excel data files (.xlsx) have no datacontract-cli importer: export
    # the first sheet to a bounded temp CSV (cell budget enforced before any
    # values are read) and run it through the normal CSV pipeline below. This
    # exported CSV is ours to clean up, unlike file_path.
    excel_temp_path: Optional[str] = None
    if importer_key == "excel":
        file_path = _excel_sheet_to_csv(file_path, warnings)
        excel_temp_path = file_path
        importer_key = "csv"

    try:
        # Compact single-line JSON arrays are misdetected as NDJSON by the CLI's
        # importer (the whole array parses standalone as "one item"), producing an
        # ``array`` model with no fields. Re-encode arrays-of-objects as NDJSON
        # (one object per line) so the importer's "array of objects -> table"
        # branch fires and we get a real field list. No-op otherwise (see helper).
        if importer_key == "json":
            _normalize_json_for_import(file_path)

        # CSV headers are interpolated into DuckDB SQL by the CLI importer *before*
        # any name sanitisation, so sanitize them here (rewriting the header) before
        # the importer ever sees the raw file. This is what closes the file-read
        # subquery route into sample_rows.
        column_count: Optional[int] = None
        csv_name_map: Optional[Dict[str, Optional[str]]] = None
        if importer_key == "csv":
            csv_name_map = _sanitize_csv_headers(file_path, warnings)
            column_count = len(csv_name_map)

        # Computed once and reused below for the "file longer than the
        # sample" warning, instead of re-parsing the file a second time.
        row_count, counted_columns = _data_row_and_column_count(file_path, importer_key)
        if column_count is None:
            column_count = counted_columns

        # Bounds before the (potentially expensive) parse: the wire size cap bounds
        # the upload, not what a hostile file expands into.
        _assert_datafile_bounded(row_count, column_count)

        if importer_key == "csv":
            # An Excel upload reaches here as an exported CSV; name what the user uploaded.
            label = "Excel data file" if excel_temp_path else "CSV file"
            _validate_csv_header(file_path, csv_name_map if csv_name_map is not None else {}, label)

        try:
            if importer_key == "csv":
                from datacontract.imports.csv_importer import import_csv

                spec = import_csv(DataContractSpecification(), file_path, include_examples=True)
            elif importer_key == "parquet":
                from datacontract.imports.parquet_importer import import_parquet

                spec = import_parquet(DataContractSpecification(), file_path)
            elif importer_key == "json":
                from datacontract.imports.json_importer import import_json

                spec = import_json(DataContractSpecification(), file_path, include_examples=True)
        except SchemaImportError:
            raise
        except Exception as exc:  # noqa: BLE001 - surface as a readable 400 (path-free)
            label = "Excel data file" if excel_temp_path else f"{ext.upper()} data file"
            raise SchemaImportError(_parse_failure_message(label, exc)) from exc

        if not spec.models:
            warnings.append(
                ImportWarning(code="no_schema_found", detail="No data rows or columns were detected in the file.")
            )
            return ImportProposal(schema_name="", physical_type=PHYSICAL_TYPE_TABLE, properties=[], warnings=warnings)

        # v1 imports only the first model; a data file maps to one table.
        model_name, model = next(iter(spec.models.items()))
        if len(spec.models) > 1:
            warnings.append(
                ImportWarning(
                    code="multi_schema_dropped",
                    detail=f"Only the first model ({model_name}) was imported; {len(spec.models) - 1} additional model(s) were ignored",
                )
            )

        if row_count is not None and row_count > DATA_IMPORTER_SAMPLE_LIMIT:
            warnings.append(
                ImportWarning(
                    code="sample_truncated",
                    detail=f"The file has {row_count} rows; schema inference is based on the first {DATA_IMPORTER_SAMPLE_LIMIT} rows",
                )
            )

        # CSV/JSON infer a column's type from its sampled values; with no data
        # rows (headers-only file) there is nothing to infer from, so every
        # column falls back to string. Parquet's types come from the file's
        # own declared schema, so they stand even with zero rows.
        types_assumed_from_data = importer_key in ("csv", "json")

        properties: List[Dict[str, Any]] = []
        field_names = list(model.fields.keys())
        dropped_raw_names: List[str] = []
        for field_name, field in model.fields.items():
            if csv_name_map is not None and field_name in csv_name_map and csv_name_map[field_name] is None:
                # A blank CSV header -- no real column to build a property from.
                dropped_raw_names.append(field_name)
                continue
            display_name = csv_name_map.get(field_name) if csv_name_map else None
            prop = _normalize_field(field_name, field, warnings, display_name=display_name)
            if prop:
                properties.append(prop)

        _dedupe_property_names(properties, warnings)

        # Raw field name -> final property name (sanitized + de-duplicated), so the
        # sample rows are keyed exactly the way the applied columns are. The
        # internal ``_source`` key is consumed here and never reaches the payload.
        # A dropped column maps to None so _extract_sample_rows drops its values
        # too, instead of inventing a key for it.
        name_map: Dict[str, Optional[str]] = {}
        for prop in properties:
            source = prop.pop("_source", None)
            if source is not None:
                name_map[str(source)] = prop["name"]
        for raw in dropped_raw_names:
            name_map[raw] = None

        if row_count == 0 and types_assumed_from_data and field_names:
            warnings.append(
                ImportWarning(
                    code="headers_only",
                    detail="The file has column names but no data rows; string types were assumed.",
                )
            )

        sample_rows = _extract_sample_rows(model, field_names, name_map)

        # The CLI names the model after the file it was given — which here is the
        # caller's random temp name. The display filename is the meaningful one.
        if filename:
            derived_name = os.path.splitext(os.path.basename(filename))[0] or model_name
        else:
            derived_name = model_name or os.path.splitext(os.path.basename(file_path))[0]

        # Show the upload cap in bytes; row and cell budgets are separate limits.
        max_size_bytes = MAX_IMPORT_FILE_SIZE_BYTES
        max_size_label = _human_size(max_size_bytes)
        max_size_cells = MAX_DATAFILE_CELLS
        max_size_cells_label = f"{max_size_cells:,}"

        return ImportProposal(
            schema_name=derived_name,
            physical_type=PHYSICAL_TYPE_TABLE,
            properties=properties,
            sample_rows=sample_rows,
            warnings=warnings,
            file_name=os.path.basename(filename or ""),
            file_type=ext,
            file_size_bytes=os.path.getsize(file_path),
            columns=column_count,
            rows=row_count,
            max_supported_size_bytes=max_size_bytes,
            max_supported_size_label=max_size_label,
            max_supported_cells=max_size_cells,
            max_supported_cells_label=max_size_cells_label,
        )
    finally:
        if excel_temp_path and os.path.exists(excel_temp_path):
            os.remove(excel_temp_path)


# ---------------------------------------------------------------------------
# Data-file import helpers.
# ---------------------------------------------------------------------------
def _normalize_field(
    field_name: str,
    field: Any,
    warnings: List[ImportWarning],
    display_name: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """One DataContractSpecification Field -> our flat Property dict, or None.

    ``field_name`` is the model's own (unique) key, kept as ``_source`` for
    mapping sample-row values back later. ``display_name`` is what the user
    should see everywhere else (property name, warning text) -- they differ
    for CSV columns that were read under a placeholder to keep DuckDB from
    merging two headers that collide only by case (see _sanitize_csv_headers).
    """
    raw_name = display_name if display_name is not None else field_name
    original_name = _sanitize_name(raw_name)
    if original_name != raw_name:
        warnings.append(
            ImportWarning(
                code="property_renamed",
                detail=f"{raw_name} -> {original_name}",
                property=raw_name,
            )
        )

    # Nested fields (Field.fields / items / keys / values) are structure our flat
    # model cannot hold; drop them loudly.
    if (field.fields or None) or (field.items or None) or (field.keys or None) or (field.values or None):
        warnings.append(
            ImportWarning(
                code="nested_property_dropped",
                detail=f"{raw_name}: nested fields/items were dropped",
                property=raw_name,
            )
        )
        return None

    logical_type = normalize_logical_type(field.type, warnings, raw_name)
    if logical_type is None:
        return None

    return {
        "name": original_name,
        "logicalType": logical_type,
        "constraints": [],
        # Internal: the raw source field name, used by the caller to key sample
        # rows onto the final property names. Popped before the proposal is
        # serialized -- never part of the API payload.
        "_source": field_name,
    }


def _normalize_json_for_import(file_path: str) -> None:
    """Work around a datacontract-cli quirk: a compact single-line JSON array
    is misdetected as NDJSON (the first line ``[{...}]`` parses standalone, so
    the importer treats the whole array as one item and returns an ``array``
    model with no fields). Re-encode list-of-objects arrays as NDJSON (one
    object per line) so the importer's "array of objects -> table" branch
    fires. No-op for true NDJSON, dicts, primitives or empty files.
    """

    try:
        with open(file_path, "r", errors="replace") as fh:
            data = json.load(fh)
    except Exception:
        return  # already NDJSON / not JSON / unreadable -- leave as is

    if not isinstance(data, list) or not data:
        return
    if not all(isinstance(item, dict) for item in data[:5]):
        return  # simple array / primitives -- importer handles fine

    # One JSON object per line, compactly; the importer's NDJSON path then
    # builds a table model from objects.

    with open(file_path, "w", encoding="utf-8") as fh:
        for item in data:
            fh.write(json.dumps(item, ensure_ascii=False, separators=(",", ":")))
            fh.write("\n")


def _data_row_and_column_count(file_path: str, importer_key: str) -> tuple[Optional[int], Optional[int]]:
    """Best-effort (rows, columns), computed once for the bound check and the
    later "sample truncated" warning. Either may be None; CSV's column count
    always is (the caller already has it from header sanitizing).
    """
    try:
        if importer_key == "csv":
            count = 0
            with open(file_path, "r", errors="replace") as fh:
                for line in fh:
                    if line.strip() and not line.lstrip().startswith("#"):
                        count += 1
            return count - 1, None  # minus header
        if importer_key == "parquet":
            import pyarrow.parquet as pq

            meta = pq.read_metadata(file_path)
            return meta.num_rows, meta.num_columns
        if importer_key == "json":
            import json as jsonlib

            with open(file_path, "r", errors="replace") as fh:
                try:
                    data = jsonlib.load(fh)
                except jsonlib.JSONDecodeError:
                    # NDJSON after _normalize_json_for_import: count parseable
                    # lines; take the column count from the first record.
                    count = 0
                    columns = None
                    fh.seek(0)
                    for line in fh:
                        line = line.strip()
                        if not line:
                            continue
                        try:
                            record = jsonlib.loads(line)
                        except jsonlib.JSONDecodeError:
                            continue
                        if columns is None and isinstance(record, dict):
                            columns = len(record)
                        count += 1
                    return count, columns
            if isinstance(data, list):
                rows = data
            elif isinstance(data, dict) and "rows" in data:
                rows = data["rows"]
            elif isinstance(data, dict):
                # A single-record array normalizes to one-line NDJSON, parsed
                # here as a bare object -- that one line is one row.
                rows = [data]
            else:
                return None, None
            columns = len(rows[0]) if rows and isinstance(rows[0], dict) else None
            return len(rows), columns
    except Exception:
        return None, None
    return None, None


def _extract_sample_rows(
    model: Any, field_names: List[str], name_map: Optional[Dict[str, Optional[str]]] = None
) -> List[Dict[str, Any]]:
    """Up to ``MAX_EXAMPLE_ROWS`` whole source rows for the Sample Data step.

    Whole rows only -- never per-column samples zipped together. The CLI
    samples each column independently (``SELECT DISTINCT col``), so zipping
    those lists invents rows that never existed in the file (and drops
    columns whose sample is empty, e.g. booleans). Every row returned here is
    a row the importer actually read: a dict (JSON/NDJSON) or a tuple/list in
    field order (CSV/Parquet ``SELECT DISTINCT *``).

    Keys are the proposal's final property names (sanitized + de-duplicated)
    via ``name_map`` (raw field name -> applied name), so the wizard can map
    the rows onto the applied columns; without a map each raw name is
    sanitized on the spot. A raw name explicitly mapped to ``None`` (a column
    dropped as not a real property, e.g. a blank CSV header) is left out of
    the row entirely, rather than falling back to a sanitized key for it.
    """
    rows: List[Dict[str, Any]] = []
    field_names = [str(n) for n in field_names]
    mapping = name_map or {}

    def display_name(raw: Any) -> Optional[str]:
        key = str(raw)
        if key in mapping:
            return mapping[key]
        return _sanitize_name(key)

    for row in (getattr(model, "examples", None) or [])[:MAX_EXAMPLE_ROWS]:
        if isinstance(row, dict):
            pairs = ((display_name(k), v) for k, v in row.items())
        elif isinstance(row, (tuple, list)):
            # strict=False: a short row simply leaves the trailing columns
            # out of the dict, where REQUIRED validation flags them.
            pairs = ((display_name(name), value) for name, value in zip(field_names, row, strict=False))
        else:
            continue
        mapped = {name: value for name, value in pairs if name is not None}
        # Skip stub rows (all null/empty): there is nothing to show for them.
        if any(value is not None and value != "" for value in mapped.values()):
            rows.append(mapped)
    return rows


# ---------------------------------------------------------------------------
# Public entry point.
# ---------------------------------------------------------------------------
def import_schema_file(file_path: str, filename: Optional[str] = None) -> ImportProposal:
    """Import a schema from a data file (a path the caller spooled the upload to).

    Args:
        file_path: Absolute path to the spooled temp file (ownership stays
            with the caller, who deletes it in a finally).
        filename: Original upload filename (used to pick the data-file format).

    Returns:
        ImportProposal -- nothing is written anywhere; the caller reviews first.

    Raises:
        SchemaImportError: format/file problems the view maps to 400.
    """
    return import_from_data_file(file_path, filename or file_path)

"""Schema import adapter over the ``datacontract-cli`` importers.

Two ways to get a data-contract schema into the SpeedyMesh form without typing
it: upload a filled-in ODCS Excel template (Mode A), or a file of real data
(CSV / Parquet / JSON, Mode B) from which a schema is inferred.  Neither mode
writes anything -- both produce a reviewable *proposal* shaped exactly like the
frontend's ``Property``/schema model.

The CLI importers take a file *path*, not a stream, and they return two
different spec shapes:

* ``excel_importer.import_excel_as_odcs``    -> ``OpenDataContractStandard``
* ``csv/parquet/json_importer.import_*``     -> ``DataContractSpecification``

This module is the seam that normalizes *both* onto our vocabulary
(``LOGICAL_TYPES``, the constraint strings ``REQUIRED``/``UNIQUE``/``PRIMARY
KEY``), sanitizes property names, and reports loudly and structured (as
``ImportWarning`` objects) everything it had to rename, coerce or drop.

Caller contract: the caller spools the uploaded file to a temp path and is
responsible for deleting it (``views.py`` already imports ``tempfile``).  We
never touch ``uploaded_file`` streams here.
"""

from __future__ import annotations

import csv
import io
import json
import os
import re
import tempfile
import warnings as warnings_module
from dataclasses import dataclass
from dataclasses import field as dataclass_field
from typing import Any, Dict, List, Optional

from datacontract.model.data_contract_specification import (
    DataContractSpecification,
)
from open_data_contract_standard.model import (
    OpenDataContractStandard,
    SchemaProperty,
)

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

CONSTRAINT_REQUIRED = "REQUIRED"
CONSTRAINT_UNIQUE = "UNIQUE"
CONSTRAINT_PRIMARY_KEY = "PRIMARY KEY"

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
MAX_TEMPLATE_ROWS = 50_000
MAX_TEMPLATE_COLUMNS = 1_000
MAX_DATAFILE_ROWS = 250_000
MAX_DATAFILE_COLUMNS = 1_000

# Rows and columns checked apart do not bound the grid either: a file sitting on
# both ceilings is 50,000 x 1,000 = 50,000,000 cells. What the Excel parse
# actually expands is the rectangle the cells really span (see
# _assert_excel_bounded), and with the pinned openpyxl 3.1.5 a 1,000,000-cell
# rectangle costs 3.4 s and 274 MB in a single sheet, against a 300 MiB worker.
# 250,000 cells is roughly 75 MB, a 4x margin; the shipped ODCS template holds
# 3,714 cells over its 12 sheets, so real templates are nowhere near it.
MAX_TEMPLATE_CELLS = 250_000
# Data files cost parse time rather than memory (the CSV importer runs a DuckDB
# scan per column), so the budget there is the row ceiling above at the width of
# an ordinary export: the both-ceilings shape (250,000,000 cells) is 50x over it
# while everyday exports are untouched.
MAX_DATAFILE_CELLS = 5_000_000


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
    # Mode A extras the caller may choose to surface (description, status...).
    description: Optional[Dict[str, Any]] = None
    status: Optional[str] = None
    custom_properties: List[Dict[str, Any]] = dataclass_field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "schema_name": self.schema_name,
            "physical_type": self.physical_type,
            "properties": self.properties,
            "sample_rows": self.sample_rows,
            "warnings": [vars(w) for w in self.warnings],
            "description": self.description,
            "status": self.status,
            "customProperties": self.custom_properties,
        }


# ---------------------------------------------------------------------------
# Name sanitization: satisfy isValidObjectOrPropertyName (letters, numbers,
# underscores; no leading digit; no SQL reserved words) and de-duplicate.
# ---------------------------------------------------------------------------
_VALID_NAME_RE = re.compile(r"[^A-Za-z0-9_]")

# Subset of the frontend SQL_RESERVED_KEYWORDS that actually matters for property
# names. The frontend validator rejects them, so the adapter must not produce
# them either. Keep in sync with formValidators.ts.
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
        "between",
        "both",
        "case",
        "cast",
        "check",
        "collate",
        "column",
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
        "from",
        "full",
        "grant",
        "group",
        "having",
        "in",
        "initially",
        "inner",
        "intersect",
        "into",
        "is",
        "join",
        "lateral",
        "leading",
        "left",
        "like",
        "limit",
        "local",
        "match",
        "materialized",
        "natural",
        "not",
        "null",
        "offset",
        "on",
        "only",
        "or",
        "order",
        "outer",
        "overlaps",
        "placing",
        "primary",
        "references",
        "returning",
        "right",
        "select",
        "setof",
        "some",
        "symmetric",
        "table",
        "then",
        "to",
        "trailing",
        "true",
        "union",
        "unique",
        "using",
        "values",
        "when",
        "where",
        "with",
    )
)


def _sanitize_name(name: str) -> str:
    """Return a valid property-name identifier from ``name``.

    Rules mirror ``isValidObjectOrPropertyName`` in the frontend:
    letters/numbers/underscores only, no leading digit, no SQL keyword.
    Everything else is stripped/underscored. Empty results become ``_``.
    """
    value = (name or "").strip()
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
# Mode A: ODCS Excel template -> proposal.
# ---------------------------------------------------------------------------
_ODCS_IGNORED_SECTIONS = (
    ("team", "team is not stored"),
    ("servers", "servers are not stored"),
    ("slaProperties", "SLA properties are not stored"),
    ("slaDefaultElement", "SLA default element is not stored"),
    ("roles", "roles are not stored"),
    ("price", "pricing is not stored"),
    ("support", "support is not stored"),
    ("authoritativeDefinitions", "authoritative definitions are not stored"),
    ("tags", "tags are not stored"),
    ("domain", "domain is not stored"),
    ("dataProduct", "data product is not stored"),
    ("tenant", "tenant is not stored"),
)


def import_from_odcs(odcs: OpenDataContractStandard) -> ImportProposal:
    """Normalize an imported ODCS object onto the proposal shape (Mode A)."""
    warnings: List[ImportWarning] = []
    schema_objects = odcs.schema_ or []
    custom_properties = [
        {
            "property": item.get("property") if isinstance(item, dict) else getattr(item, "property", None),
            "value": item.get("value") if isinstance(item, dict) else getattr(item, "value", None),
        }
        for item in (odcs.customProperties or [])
    ]

    # Unsupported top-level sections each produce one warning listing what was ignored.
    for attr, reason in _ODCS_IGNORED_SECTIONS:
        value = getattr(odcs, attr, None)
        if value is None or value == [] or value == {}:
            continue
        warnings.append(
            ImportWarning(
                code="odcs_section_dropped",
                detail=f"{attr} ({reason})",
            )
        )

    if not schema_objects:
        warnings.append(
            ImportWarning(
                code="no_schema_found",
                detail="No schema section found in the template",
            )
        )
        return ImportProposal(
            schema_name="",
            physical_type=PHYSICAL_TYPE_TABLE,
            properties=[],
            warnings=warnings,
            description=_odcs_description_dict(odcs.description),
            status=odcs.status,
            custom_properties=custom_properties,
        )

    # v1 imports only the first schema object; multi-table is out of scope.
    schema_obj = schema_objects[0]
    if len(schema_objects) > 1:
        warnings.append(
            ImportWarning(
                code="multi_schema_dropped",
                detail=f"Only the first schema ({schema_obj.name}) was imported; {len(schema_objects) - 1} additional schema(s) were ignored",
            )
        )

    physical_type = (schema_obj.physicalType or "").strip().lower()
    if physical_type and physical_type != PHYSICAL_TYPE_TABLE:
        warnings.append(
            ImportWarning(
                code="physical_type_coerced",
                detail=f"{schema_obj.physicalType} -> table",
            )
        )
    properties: List[Dict[str, Any]] = []
    for prop in schema_obj.properties or []:
        prop_dict = _normalize_property_odcs(prop, warnings)
        if prop_dict:
            properties.append(prop_dict)

    _dedupe_property_names(properties, warnings)

    return ImportProposal(
        schema_name=schema_obj.name or "",
        physical_type=PHYSICAL_TYPE_TABLE,
        properties=properties,
        warnings=warnings,
        description=_odcs_description_dict(odcs.description),
        status=odcs.status,
        custom_properties=custom_properties,
    )


def _odcs_description_dict(description: Any) -> Optional[Dict[str, Any]]:
    """Map the ODCS Description object onto our {purpose, limitations, usage} dict."""
    if not description:
        return None
    return {
        "purpose": getattr(description, "purpose", None) or "",
        "limitations": getattr(description, "limitations", None) or "",
        "usage": getattr(description, "usage", None) or "",
    }


def _normalize_property_odcs(prop: SchemaProperty, warnings: List[ImportWarning]) -> Optional[Dict[str, Any]]:
    """One ODCS SchemaProperty -> our flat Property dict, or None if dropped."""
    name = (prop.name or "").strip()
    if not name:
        warnings.append(ImportWarning(code="unnamed_property_dropped", detail="An unnamed property was dropped"))
        return None

    original_name = name
    sanitized = _sanitize_name(name)
    if sanitized != original_name:
        warnings.append(
            ImportWarning(
                code="property_renamed",
                detail=f"{original_name} -> {sanitized}",
                property=original_name,
            )
        )

    # Nested properties / arrays have no flat representation; drop them loudly.
    if (prop.properties or None) or (prop.items or None):
        warnings.append(
            ImportWarning(
                code="nested_property_dropped",
                detail=f"{original_name}: nested properties/items were dropped",
                property=original_name,
            )
        )
        return None

    logical_type = normalize_logical_type(prop.logicalType, warnings, original_name)
    if logical_type is None:
        return None

    constraints: List[str] = []
    if prop.required or prop.primaryKey:
        constraints.append(CONSTRAINT_REQUIRED)
    if prop.primaryKey and CONSTRAINT_PRIMARY_KEY not in constraints:
        constraints.append(CONSTRAINT_PRIMARY_KEY)
    if prop.unique:
        constraints.append(CONSTRAINT_UNIQUE)

    # Anything on the property our model has no column for.
    _warn_property_extras_dropped(prop, original_name, warnings)

    return {
        "name": sanitized,
        "logicalType": logical_type,
        "constraints": constraints,
    }


_ODCS_PROPERTY_DROPPED_ATTRS = (
    "description",
    "businessName",
    "physicalType",
    "physicalName",
    "classification",
    "partitioned",
    "partitionKeyPosition",
    "criticalDataElement",
    "encryptedName",
    "transformSourceObjects",
    "transformLogic",
    "transformDescription",
    "tags",
    "quality",
    "examples",
    "authoritativeDefinitions",
    "customProperties",
)


def _warn_property_extras_dropped(prop: SchemaProperty, original_name: str, warnings: List[ImportWarning]) -> None:
    """Emit one warning per ODCS property attribute our model cannot store."""
    ignored = []
    for attr in _ODCS_PROPERTY_DROPPED_ATTRS:
        value = getattr(prop, attr, None)
        if value is None:
            continue
        if attr in ("partitioned", "criticalDataElement"):
            # Booleans the exporter stamps as False on every column are not
            # meaningful to surface; only flag when actually set.
            if value:
                ignored.append(attr)
            continue
        if value == [] or value == {} or value == "":
            continue
        ignored.append(attr)
    if ignored:
        warnings.append(
            ImportWarning(
                code="property_field_dropped",
                detail=f"{original_name}: ignored {', '.join(sorted(ignored))}",
                property=original_name,
            )
        )


# ---------------------------------------------------------------------------
# Mode B: data file (CSV / Parquet / JSON) -> proposal.
# The CLI's csv/parquet/json importers return a DataContractSpecification
# (the spec, not ODCS), so this is the explicit field mapping that converts
# onto our proposal shape.
# ---------------------------------------------------------------------------
class ContractImportError(Exception):
    """Raised when an import cannot produce a proposal (bad/missing/empty file,
    unsupported format). The view maps this to a 400 response."""


_DATA_EXTENSION_IMPORTERS = {
    "csv": "csv",
    "parquet": "parquet",
    "json": "json",
    "ndjson": "json",
}


def _extension_of(filename: str) -> str:
    if not filename:
        return ""
    return os.path.splitext(filename)[1].lower().lstrip(".")


def _atomic_write(file_path: str, content: str) -> None:
    """Atomically replace ``file_path`` with ``content`` (write a sibling temp, then rename)."""
    directory = os.path.dirname(os.path.abspath(file_path)) or "."
    fd, tmp = tempfile.mkstemp(dir=directory, prefix=".import-", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as fh:
            fh.write(content)
        os.replace(tmp, file_path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _csv_header_end(raw: str) -> int:
    """Return the offset just past the end of the first CSV record (the header row).

    Respects double-quote escaping (``\"\"``) so a quoted field containing a line
    break is not mistaken for the end of the record.
    """
    in_quotes = False
    i, n = 0, len(raw)
    while i < n:
        c = raw[i]
        if in_quotes:
            if c == '"':
                if i + 1 < n and raw[i + 1] == '"':
                    i += 2
                    continue
                in_quotes = False
        else:
            if c == '"':
                in_quotes = True
            elif c == "\n":
                return i + 1
            elif c == "\r":
                return i + 2 if i + 1 < n and raw[i + 1] == "\n" else i + 1
        i += 1
    return n


def _sanitize_csv_headers(file_path: str, warnings: List[ImportWarning]) -> List[str]:
    """Rewrite a CSV's header row with already-sanitized column names.

    The datacontract-cli CSV importer interpolates the raw header straight into
    DuckDB SQL (``SELECT DISTINCT \"<name>\" ...``). A ``"`` inside a header can
    close that quoted identifier and append a scalar subquery (e.g. over
    ``read_text``), letting a data file read backend files into ``sample_rows``.
    That happens *before* our ``_sanitize_name`` runs on the resulting fields, so
    the raw header must never reach the importer. This rewrites the file so every
    header is already a safe identifier, and reports each rename.

    Data rows are left byte-for-byte untouched (only the header record is
    replaced, preserving its original line terminator). Returns the sanitized
    column names so the caller can bound the column count before import.
    """
    try:
        with open(file_path, "r", encoding="utf-8-sig", errors="replace", newline="") as fh:
            raw = fh.read()
    except OSError as exc:
        raise ContractImportError("The uploaded CSV file could not be read.") from exc

    if not raw:
        return []

    end = _csv_header_end(raw)
    header_raw, body = raw[:end], raw[end:]

    # Sniff the delimiter over the header plus a little body so single-column
    # files and semicolon/tab-delimited files still detect correctly.
    try:
        dialect = csv.Sniffer().sniff((header_raw + body)[:8192], delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel

    try:
        fields = next(csv.reader(io.StringIO(header_raw), dialect=dialect))
    except (csv.Error, StopIteration) as exc:
        raise ContractImportError("The CSV file has an unreadable header row.") from exc

    changed = False
    sanitized: List[str] = []
    for name in fields:
        safe = _sanitize_name(name)
        if safe != name:
            warnings.append(ImportWarning(code="property_renamed", detail=f"{name} -> {safe}", property=name))
            changed = True
        sanitized.append(safe)

    if changed:
        buffer = io.StringIO()
        csv.writer(buffer, dialect=dialect, lineterminator="").writerow(sanitized)
        terminator = "\r\n" if end >= 2 and raw[end - 2 : end] == "\r\n" else "\n"
        _atomic_write(file_path, buffer.getvalue() + terminator + body)

    return sanitized


def _assert_excel_bounded(file_path: str) -> None:
    """Reject a workbook whose grid would make the pinned Excel parser expand
    unboundedly (zip-like / sparse-cell bombs) before import.

    Two different grids are bounded, because they disagree. ``max_row`` /
    ``max_column`` in ``read_only`` mode report the ``<dimension>`` the file
    declares, which is metadata the uploader writes; ``import_excel_as_odcs``
    opens the workbook in normal mode, where openpyxl materializes the rectangle
    the cells really span. Measured with the pinned openpyxl: a sheet declaring
    50,000 x 1,000 but holding two cells expands to two cells, while a sheet
    declaring one cell and holding a value at T50000 expands to 1,000,000 cells,
    3.4 s and 274 MB. So the declared dimension is checked first (free, and a
    file that lies that large is refused on its own), then the real rectangle is
    walked in ``read_only`` mode, which streams one row at a time and stops as
    soon as the budget is gone (0.01 s for that same 1,000,000-cell sheet).
    Both run *before* ``import_excel_as_odcs``.
    """
    try:
        from openpyxl import load_workbook
    except ImportError:
        return
    try:
        wb = load_workbook(file_path, read_only=True, data_only=False)
    except Exception:
        # Not readable as xlsx; let the real importer produce the 400.
        return
    try:
        # Summed over the workbook: the importer opens every sheet, so the same
        # grid split over 50 sheets costs exactly as much as one sheet.
        declared_cells = 0
        real_cells = 0
        for ws in wb.worksheets:
            rows = ws.max_row or 0
            cols = ws.max_column or 0
            if rows > MAX_TEMPLATE_ROWS or cols > MAX_TEMPLATE_COLUMNS:
                raise ContractImportError(
                    "The Excel template is too large to import: its largest sheet is "
                    f"{rows} rows x {cols} columns (limit {MAX_TEMPLATE_ROWS}x{MAX_TEMPLATE_COLUMNS})."
                )
            declared_cells += rows * cols
            if declared_cells > MAX_TEMPLATE_CELLS:
                raise ContractImportError(
                    "The Excel template is too large to import: its sheets declare "
                    f"{declared_cells} cells (limit {MAX_TEMPLATE_CELLS} cells)."
                )

            ws.reset_dimensions()  # walk what the sheet holds, not what it claims
            rows = 0
            cols = 0
            for row in ws.iter_rows():
                rows += 1
                if len(row) > cols:
                    cols = len(row)
                if real_cells + rows * cols > MAX_TEMPLATE_CELLS:
                    raise ContractImportError(
                        "The Excel template is too large to import: its sheets hold "
                        f"{real_cells + rows * cols} cells (limit {MAX_TEMPLATE_CELLS} cells)."
                    )
            real_cells += rows * cols
    finally:
        wb.close()


def _assert_datafile_bounded(file_path: str, importer_key: str, column_count: Optional[int] = None) -> None:
    """Reject a data file whose size would make the pinned importer expand
    unboundedly, before the parse begins.

    Uses cheap counts (CSV/JSON line scans, Parquet metadata) plus the column
    count already computed while sanitizing CSV headers.
    """
    if column_count is not None and column_count > MAX_DATAFILE_COLUMNS:
        raise ContractImportError(
            f"The data file has {column_count} columns, which exceeds the import limit of {MAX_DATAFILE_COLUMNS}."
        )
    rows = _data_row_count(file_path, importer_key)
    if rows is not None and rows > MAX_DATAFILE_ROWS:
        raise ContractImportError(
            f"The data file has {rows} rows, which exceeds the import limit of {MAX_DATAFILE_ROWS}."
        )
    if rows is not None and column_count is not None and rows * column_count > MAX_DATAFILE_CELLS:
        raise ContractImportError(
            f"The data file has {rows} rows x {column_count} columns = {rows * column_count} cells, "
            f"which exceeds the import limit of {MAX_DATAFILE_CELLS} cells."
        )


_PATH_TOKEN_RE = re.compile(r"(?<![A-Za-z0-9_])[/\\][A-Za-z0-9_./\\-]{1,}")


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


def import_from_data_file(file_path: str, filename: str) -> ImportProposal:
    """Run the matching CLI data importer and map the result onto the proposal.

    ``filename`` (the original upload name) selects the format; ``file_path`` is
    the spooled temp file the caller created and owns.
    """
    ext = _extension_of(filename or file_path)
    importer_key = _DATA_EXTENSION_IMPORTERS.get(ext)
    if importer_key is None:
        raise ContractImportError(f"Unsupported data file format: {ext or 'unknown'}. Use CSV, Parquet or JSON.")

    if os.path.getsize(file_path) == 0:
        raise ContractImportError("The uploaded data file is empty.")

    warnings: List[ImportWarning] = []
    spec = DataContractSpecification()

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
    if importer_key == "csv":
        column_count = len(_sanitize_csv_headers(file_path, warnings))

    # Bounds before the (potentially expensive) parse: the wire size cap bounds
    # the upload, not what a hostile file expands into.
    _assert_datafile_bounded(file_path, importer_key, column_count)

    try:
        if importer_key == "csv":
            from datacontract.imports.csv_importer import import_csv

            spec = import_csv(spec, file_path, include_examples=True)
        elif importer_key == "parquet":
            from datacontract.imports.parquet_importer import import_parquet

            spec = import_parquet(spec, file_path)
        elif importer_key == "json":
            from datacontract.imports.json_importer import import_json

            spec = import_json(spec, file_path, include_examples=True)
    except ContractImportError:
        raise
    except Exception as exc:  # noqa: BLE001 - surface as a readable 400 (path-free)
        raise ContractImportError(_parse_failure_message(f"{ext.upper()} data file", exc)) from exc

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

    row_count = _data_row_count(file_path, importer_key)
    if row_count is not None and row_count > DATA_IMPORTER_SAMPLE_LIMIT:
        warnings.append(
            ImportWarning(
                code="sample_truncated",
                detail=f"The file has {row_count} rows; schema inference is based on the first {DATA_IMPORTER_SAMPLE_LIMIT} rows",
            )
        )

    # ``required``/``unique``/``primaryKey`` are derived from VALUES fore csv/json;
    # with no data rows (headers-only file) there is nothing to infer from, so the
    # ticket rule is: names only, string types, no constraints, warning.
    # (Parquet constraints come from the declared schema, so they stand even
    # when the file has zero data rows.)
    constraints_from_data = importer_key in ("csv", "json")
    add_constraints = not (constraints_from_data and row_count == 0)

    properties: List[Dict[str, Any]] = []
    field_names = list(model.fields.keys())
    for field_name, field in model.fields.items():
        prop = _normalize_field(field_name, field, warnings, add_constraints=add_constraints)
        if prop:
            properties.append(prop)

    _dedupe_property_names(properties, warnings)

    if row_count == 0 and constraints_from_data and field_names:
        warnings.append(
            ImportWarning(
                code="headers_only",
                detail="The file has column names but no data rows; string types were assumed and no constraints were set.",
            )
        )

    sample_rows = _extract_sample_rows(model, field_names, warnings)

    # The CLI names the model after the file it was given — which here is the
    # caller's random temp name. The display filename is the meaningful one.
    if filename:
        derived_name = os.path.splitext(os.path.basename(filename))[0] or model_name
    else:
        derived_name = model_name or os.path.splitext(os.path.basename(file_path))[0]

    return ImportProposal(
        schema_name=derived_name,
        physical_type=PHYSICAL_TYPE_TABLE,
        properties=properties,
        sample_rows=sample_rows,
        warnings=warnings,
    )


# ---------------------------------------------------------------------------
# Mode B helpers.
# ---------------------------------------------------------------------------
def _normalize_field(
    field_name: str, field: Any, warnings: List[ImportWarning], add_constraints: bool = True
) -> Optional[Dict[str, Any]]:
    """One DataContractSpecification Field -> our flat Property dict, or None."""
    original_name = _sanitize_name(field_name)
    if original_name != field_name:
        warnings.append(
            ImportWarning(
                code="property_renamed",
                detail=f"{field_name} -> {original_name}",
                property=field_name,
            )
        )

    # Nested fields (Field.fields / items / keys / values) are structure our flat
    # model cannot hold; drop them loudly.
    if (field.fields or None) or (field.items or None) or (field.keys or None) or (field.values or None):
        warnings.append(
            ImportWarning(
                code="nested_property_dropped",
                detail=f"{field_name}: nested fields/items were dropped",
                property=field_name,
            )
        )
        return None

    logical_type = normalize_logical_type(field.type, warnings, field_name)
    if logical_type is None:
        return None

    constraints: List[str] = []
    if add_constraints:
        # The CLI deprecates `primary` in favour of `primaryKey` (spec v1.1.0)
        # and emits a DeprecationWarning on every access of the old name.
        # Prefer the new attribute and read the legacy one quietly — it is
        # removed outright in v1.1.0, so this keeps a CLI bump painless.
        with warnings_module.catch_warnings():
            warnings_module.simplefilter("ignore", DeprecationWarning)
            # OR both names: a contract may have used either spelling, and
            # neither attribute is guaranteed present across CLI versions.
            primary = bool(getattr(field, "primaryKey", None)) or bool(getattr(field, "primary", None))
        if field.required or primary:
            constraints.append(CONSTRAINT_REQUIRED)
        if primary and CONSTRAINT_PRIMARY_KEY not in constraints:
            constraints.append(CONSTRAINT_PRIMARY_KEY)
        if field.unique:
            constraints.append(CONSTRAINT_UNIQUE)

    # Anything else our model cannot store is dropped (loudly, one warning).
    _warn_field_extras_dropped(field_name, field, warnings)

    return {
        "name": original_name,
        "logicalType": logical_type,
        "constraints": constraints,
    }


_FIELD_DROPPED_ATTRS = (
    "format",
    "description",
    "minimum",
    "maximum",
    "exclusiveMinimum",
    "exclusiveMaximum",
    "pattern",
    "enum",
    "minLength",
    "maxLength",
    "precision",
    "scale",
    "default",
    "quality",
    "tags",
    "references",
    "pii",
    "classification",
)


def _warn_field_extras_dropped(field_name: str, field: Any, warnings: List[ImportWarning]) -> None:
    """Emit one warning per Field attribute our model cannot store."""
    handled_as_constraints = ("required", "unique", "primary", "primaryKey")
    truthiness_only = ("pii",)
    ignored = []
    for attr in _FIELD_DROPPED_ATTRS:
        if attr in handled_as_constraints:
            continue
        value = getattr(field, attr, None)
        if value is None:
            continue
        if attr in truthiness_only:
            if value:
                ignored.append(attr)
            continue
        if value == [] or value == {} or value == "":
            continue
        ignored.append(attr)
    if ignored:
        warnings.append(
            ImportWarning(
                code="property_field_dropped",
                detail=f"{field_name}: ignored {', '.join(sorted(ignored))}",
                property=field_name,
            )
        )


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


def _data_row_count(file_path: str, importer_key: str) -> Optional[int]:
    """Best-effort data-row count for the "file longer than the sample" warning.

    Returns None when the count cannot be determined cheaply (so the warning
    is simply skipped).
    """
    try:
        if importer_key == "csv":
            count = 0
            with open(file_path, "r", errors="replace") as fh:
                for line in fh:
                    if line.strip() and not line.lstrip().startswith("#"):
                        count += 1
            return count - 1  # minus header
        if importer_key == "parquet":
            import pyarrow.parquet as pq

            return pq.read_metadata(file_path).num_rows
        if importer_key == "json":
            import json as jsonlib

            with open(file_path, "r", errors="replace") as fh:
                try:
                    data = jsonlib.load(fh)
                except jsonlib.JSONDecodeError:
                    # NDJSON after _normalize_json_for_import: count parseable lines.

                    count = 0
                    fh.seek(0)
                    for line in fh:
                        line = line.strip()
                        if line:
                            try:
                                jsonlib.loads(line)
                                count += 1
                            except jsonlib.JSONDecodeError:
                                continue
                    return count
            if isinstance(data, list):
                return len(data)
            if isinstance(data, dict) and "rows" in data:
                return len(data["rows"])
            return None
    except Exception:
        return None
    return None


def _extract_sample_rows(model: Any, field_names: List[str], warnings: List[ImportWarning]) -> List[Dict[str, Any]]:
    """Up to MAX_EXAMPLE_ROWS rows for the Sample Data step (Mode B).

    Prefers whole-row dicts the importer already produced (JSON/CSV with
    include_examples=True); falls back to synthesizing rows from per-field
    example values (CSV/Parquet) so the prefill is still useful.
    """
    rows: List[Dict[str, Any]] = []

    model_examples = getattr(model, "examples", None) or []
    if model_examples:
        for row in model_examples[:MAX_EXAMPLE_ROWS]:
            if isinstance(row, dict):
                rows.append({str(k): v for k, v in row.items()})
        if rows:
            return rows

    # Synthesize from per-field examples (zip by index).
    example_values = {name: list(getattr(field, "examples", None) or []) for name, field in model.fields.items()}
    max_len = max((len(v) for v in example_values.values()), default=0)
    max_len = min(max_len, MAX_EXAMPLE_ROWS)
    for i in range(max_len):
        row = {}
        for name, values in example_values.items():
            if i < len(values):
                row[name] = values[i]
        if row:
            rows.append(row)
    return rows


# ---------------------------------------------------------------------------
# Public entry point.
# ---------------------------------------------------------------------------
def import_contract_file(file_path: str, mode: str, filename: Optional[str] = None) -> ImportProposal:
    """Import a schema from a file (a path the caller spooled the upload to).

    Args:
        file_path: Absolute path to the spooled temp file (ownership stays
            with the caller, who deletes it in a finally).
        mode: 'template' (ODCS Excel) or 'data' (CSV/Parquet/JSON).
        filename: Original upload filename (used to pick the data-file format).

    Returns:
        ImportProposal -- nothing is written anywhere; the caller reviews first.

    Raises:
        ContractImportError: modal/format/file problems the view maps to 400.
    """
    kind = (mode or "").strip().lower()
    if kind == "template":
        from datacontract.imports.excel_importer import import_excel_as_odcs

        # Reject workbooks whose declared dimensions would exhaust a worker
        # before the real (non-read-only) import expands them.
        _assert_excel_bounded(file_path)
        try:
            odcs = import_excel_as_odcs(file_path)
        except ContractImportError:
            raise
        except Exception as exc:  # noqa: BLE001 - surface as a readable 400 (path-free)
            raise ContractImportError(_parse_failure_message("ODCS Excel template", exc)) from exc
        return import_from_odcs(odcs)

    if kind == "data":
        return import_from_data_file(file_path, filename or file_path)

    raise ContractImportError(f'Unknown import mode: {mode or ""}. Use "template" or "data".')

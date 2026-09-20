"""Reads what an Apache Hop pipeline does, straight out of its ``.hpl``.

SPEED-1054: the lineage graph used to jump from the orchestrator to storage, so
it said a file went in and a table came out and nothing about what happened in
between, or what else went into it. Hop is where the work happens -- it reads
the uploaded file or the external source, transforms it, and can join several
inputs into one output.

None of that needs new bookkeeping. The ``.hpl`` already describes the
transforms, their order, and the files they read;
``airflow/plugins/speedymesh/pipeline_rewrite.py`` already parses the same
document to rewrite both ends of it.

Two deliberate limits on what is read out:

* **No secrets.** A transform can carry ``httpPassword``, ``httpLogin`` or a
  URL with credentials in it. Only the transform's name, its type and a
  sanitised reference are surfaced; an HTTP source is reduced to scheme and
  host, never its path, query or userinfo.
* **No trust in the document.** A ``.hpl`` is user-supplied content. It is
  parsed for display only, every field is optional, and a malformed document
  yields an empty result rather than an exception.
"""

from __future__ import annotations

import logging
import posixpath
import re
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from typing import Optional
from urllib.parse import urlsplit

logger = logging.getLogger(__name__)

FILE_INPUT_TYPES = frozenset(
    {
        "CSVInput",
        "ExcelInput",
        "GetFileNames",
        "JsonInput",
        "ParquetFileInput",
        "TextFileInput",
        "TextFileInput2",
        "getXMLData",
        "XMLInput",
        "AvroFileInput",
        "OrcFileInput",
    }
)

HTTP_INPUT_TYPES = frozenset({"Http", "HttpPost", "Rest", "RestConnector"})

SERVICE_INPUT_TYPES = frozenset({"GoogleSheetsInput", "SalesforceInput", "MongoDbInput"})

DATABASE_INPUT_TYPES = frozenset({"TableInput", "DatabaseLookup"})

LITERAL_TYPES = frozenset({"DataGrid", "RowGenerator", "GetVariable", "GetSystemInfo"})

OUTPUT_TYPES = frozenset({"ParquetFileOutput"})

INPUT_TYPES = FILE_INPUT_TYPES | HTTP_INPUT_TYPES | SERVICE_INPUT_TYPES | DATABASE_INPUT_TYPES

_PLACEHOLDER = re.compile(r"^\s*(<to-be-filled>|\$\{[^}]*\}|)\s*$")

_EXTERNAL_FILE = re.compile(r"external_files/(?P<key>(?:[^/\\]+/)?(?P<name>[^/\\]+))$")


@dataclass
class HopInput:
    """One thing a pipeline reads."""

    transform: str
    transform_type: str
    kind: str
    reference: Optional[str] = None
    external_file: Optional[str] = None


@dataclass
class HopTransform:
    name: str
    type: str
    role: str  # "input" | "output" | "processing"


@dataclass
class HopPipeline:
    name: Optional[str] = None
    transforms: list = field(default_factory=list)
    inputs: list = field(default_factory=list)
    outputs: list = field(default_factory=list)
    hops: list = field(default_factory=list)

    @property
    def is_empty(self) -> bool:
        return not self.transforms


def _role(transform_type: str) -> str:
    if transform_type in INPUT_TYPES:
        return "input"
    if transform_type in OUTPUT_TYPES:
        return "output"
    return "processing"


def _is_placeholder(value: Optional[str]) -> bool:
    return value is None or bool(_PLACEHOLDER.match(value))


def _file_references(transform: ET.Element) -> list:
    """Every file path a transform names, in document order, de-duplicated.

    Hop spells this differently per transform: ``<file><name>`` for most file
    inputs, a bare ``<filename>`` for a few. Empty ``<file/>`` blocks are normal
    in an unconfigured template and are skipped rather than reported as inputs
    with no location.
    """
    found = []
    for file_el in transform.findall("file"):
        for name_el in file_el.findall("name"):
            if not _is_placeholder(name_el.text):
                found.append(name_el.text.strip())
    for tag in ("filename", "filename_base"):
        el = transform.find(tag)
        if el is not None and not _is_placeholder(el.text):
            found.append(el.text.strip())

    seen, ordered = set(), []
    for ref in found:
        if ref not in seen:
            seen.add(ref)
            ordered.append(ref)
    return ordered


def _safe_url(raw: Optional[str]) -> Optional[str]:
    """Reduce a URL to scheme and host.

    A Hop HTTP transform can hold credentials in the URL and an API key in the
    query string. The lineage view needs to say *which service* was read, not
    reproduce the request, so everything after the host is dropped.
    """
    if _is_placeholder(raw):
        return None
    try:
        parts = urlsplit(raw.strip())
        if not parts.hostname:
            return None
        host = parts.hostname
        if parts.port:
            host = f"{host}:{parts.port}"
    except ValueError:
        return None
    return f"{parts.scheme}://{host}" if parts.scheme else host


def _external_file_match(reference: str):
    return _EXTERNAL_FILE.search(posixpath.normpath(reference.replace("\\", "/")))


def external_file_stem(reference: str) -> Optional[str]:
    """Return the file name of an external-files reference, or None.

    Both a data product used as an input and an uploaded spreadsheet are staged
    under ``external_files/``; the backend resolves which is which by name.
    """
    match = _external_file_match(reference)
    return match.group("name") if match else None


def external_file_key(reference: str, owner: Optional[str] = None) -> Optional[str]:
    """Return the MinIO object key, relative to the bucket, or None.

    The staged object keeps the owner segment -- pipeline/views.py writes it as
    ``external_files/<user_id>/<file>`` (external_files_prefix) -- so the key
    must carry it too. Dropping it yields a URN that looks plausible and never
    resolves against anything ingestion wrote.

    Not every reference carries that segment itself. A wizard-created pipeline
    is authored against Hop's own ``${PROJECT_HOME}/external_files/<file>``
    placeholder, which names no owner at all -- the same gap
    ``pipeline_rewrite.py``'s ``rewrite_pipeline_content`` closes on the
    Airflow side by taking the caller's ``user_id`` as a parameter, since the
    document itself never says whose file this is. ``owner`` plays that role
    here: it is used only when the reference has no owner segment of its own,
    and without one there is nothing trustworthy to key by.
    """
    match = _external_file_match(reference)
    if not match:
        return None
    key = match.group("key")
    if "/" not in key:
        if not owner:
            return None
        return f"external_files/{owner}/{key}"
    return f"external_files/{key}"


def _http_input(transform: ET.Element, name: str, ttype: str) -> HopInput:
    # urlInField means the address arrives as a field from an upstream
    # transform, so the document holds a field name, not a location.
    if (transform.findtext("urlInField") or "").strip().upper() == "Y":
        field_name = (transform.findtext("urlField") or "").strip() or None
        return HopInput(
            transform=name,
            transform_type=ttype,
            kind="http",
            reference=f"url from field '{field_name}'" if field_name else None,
        )
    return HopInput(
        transform=name,
        transform_type=ttype,
        kind="http",
        reference=_safe_url(transform.findtext("url")),
    )


def _file_inputs(transform: ET.Element, name: str, ttype: str) -> list:
    refs = _file_references(transform)
    if not refs:
        return [HopInput(transform=name, transform_type=ttype, kind="file")]
    return [
        HopInput(
            transform=name,
            transform_type=ttype,
            kind="file",
            reference=ref,
            external_file=external_file_stem(ref),
        )
        for ref in refs
    ]


def _inputs_for(transform: ET.Element, name: str, ttype: str) -> list:
    if ttype in FILE_INPUT_TYPES:
        return _file_inputs(transform, name, ttype)
    if ttype in HTTP_INPUT_TYPES:
        return [_http_input(transform, name, ttype)]
    if ttype in SERVICE_INPUT_TYPES:
        return [HopInput(transform=name, transform_type=ttype, kind="service")]
    if ttype in DATABASE_INPUT_TYPES:
        return [
            HopInput(
                transform=name,
                transform_type=ttype,
                kind="database",
                reference=(transform.findtext("connection") or "").strip() or None,
            )
        ]
    return []


def parse(content: str) -> HopPipeline:
    """Parse a ``.hpl`` document. Never raises on bad input."""
    if not content:
        return HopPipeline()
    try:
        root = ET.fromstring(content)
    except ET.ParseError as exc:
        logger.warning("Could not parse Hop pipeline: %s", exc)
        return HopPipeline()

    pipeline = HopPipeline(name=(root.findtext("info/name") or "").strip() or None)

    for transform in root.findall("transform"):
        name = (transform.findtext("name") or "").strip()
        ttype = (transform.findtext("type") or "").strip()
        if not name and not ttype:
            continue
        role = _role(ttype)
        pipeline.transforms.append(HopTransform(name=name, type=ttype, role=role))
        if role == "input":
            pipeline.inputs.extend(_inputs_for(transform, name, ttype))
        elif role == "output":
            pipeline.outputs.append(name)

    for hop in root.findall("order/hop"):
        source, target = (hop.findtext("from") or "").strip(), (hop.findtext("to") or "").strip()
        if source and target:
            pipeline.hops.append((source, target))

    pipeline.inputs = _collapse_feeders(pipeline)
    return pipeline


# GetFileNames does not read data; it produces a list of paths for a real file
# input downstream. Counting both would draw two incoming edges for one source,
# and the whole point of the Hop step is that the number of edges is the number
# of things that actually went in.
_FEEDER_TYPES = frozenset({"GetFileNames"})


def _collapse_feeders(pipeline: HopPipeline) -> list:
    """Drop feeder transforms that hand off to another input, and de-duplicate."""
    input_transforms = {t.name for t in pipeline.transforms if t.role == "input"}
    feeds_an_input = {
        source for source, target in pipeline.hops if source in input_transforms and target in input_transforms
    }

    kept, seen = [], set()
    for item in pipeline.inputs:
        if item.transform_type in _FEEDER_TYPES and item.transform in feeds_an_input:
            continue
        # Two transforms naming the same file are one source, not two.
        key = (item.kind, item.reference) if item.reference else (item.kind, item.transform)
        if key in seen:
            continue
        seen.add(key)
        kept.append(item)
    return kept


def summarise(pipeline: HopPipeline) -> dict:
    """The JSON shape the lineage document carries for a Hop step."""
    return {
        "pipeline_name": pipeline.name,
        "transform_count": len(pipeline.transforms),
        "transforms": [{"name": t.name, "type": t.type, "role": t.role} for t in pipeline.transforms],
        "inputs": [
            {
                "transform": i.transform,
                "transform_type": i.transform_type,
                "kind": i.kind,
                "reference": i.reference,
            }
            for i in pipeline.inputs
        ],
        "outputs": pipeline.outputs,
        "hop_count": len(pipeline.hops),
    }

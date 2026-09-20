"""Tells DataHub what the Hop task actually read and wrote

The DataHub Airflow plugin publishes a dataJob for every task, but a dataJob
with no inputs and no outputs is just a name: the lineage view can draw an edge
next to it, and never confirm one. Setting ``inlets``/``outlets`` on the Hop
task turns the edges into real DataHub lineage between the pipeline's sources
and the product's parquet object.

The sources are read from the ``.hpl`` itself, which already describes them -
no new bookkeeping. This deliberately mirrors the reading done by
``backend/data_lineage/hop_pipeline.py``, the same way ``process/validation.py``
mirrors ``dag_factory/schema.py``: the two run in different containers and
cannot import from one another. Keep both implementations consistent.

Nothing here may break a pipeline run. A catalogue is not a precondition for
moving data, so every failure path returns "no lineage" rather than raising.
"""

import logging
import posixpath
import re
import xml.etree.ElementTree as ET

task_logger = logging.getLogger("airflow.task")

# Keep in step with FILE_INPUT_TYPES / HTTP_INPUT_TYPES in
# backend/data_lineage/hop_pipeline.py.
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

PIPELINES_BUCKET = "pipelines"
DATA_PRODUCTS_BUCKET = "data-products"
PLATFORM_S3 = "s3"
DEFAULT_ENV = "PROD"

_EXTERNAL_FILE = re.compile(r"external_files/(?P<key>(?:[^/\\]+/)?[^/\\]+)$")


def dataset_urn(name, env=DEFAULT_ENV):
    return f"urn:li:dataset:(urn:li:dataPlatform:{PLATFORM_S3},{name},{env})"


def product_output_urn(user_id, dag_display_name, dag_id):
    """The parquet object the Hop task writes.

    Mirrors PARQUET_OUTPUT_TARGET in pipeline_rewrite.py, which points every
    ParquetFileOutput at minio://data-products/<user>/<display>/<dag_id>.
    """
    return dataset_urn(f"{DATA_PRODUCTS_BUCKET}/{user_id}/{dag_display_name}/{dag_id}.parquet")


def external_file_urn(object_key):
    """``object_key`` is relative to the bucket, owner segment included.

    pipeline/views.py stages these as ``external_files/<user_id>/<file>``, so a
    key without the owner segment names an object that does not exist and the
    inlet points at nothing.
    """
    return dataset_urn(f"{PIPELINES_BUCKET}/{object_key}")


def _external_file_key(reference):
    match = _EXTERNAL_FILE.search(posixpath.normpath(reference.replace("\\", "/")))
    return f"external_files/{match.group('key')}" if match else None


def input_file_keys(content):
    """Every external file the pipeline reads, as bucket-relative object keys."""
    try:
        root = ET.fromstring(content)
    except ET.ParseError as exc:
        task_logger.warning("Could not read Hop pipeline for lineage: %s", exc)
        return []

    # A GetFileNames that hands paths to another input is not itself a source;
    # counting it would publish the same file twice.
    input_names = {
        (t.findtext("name") or "").strip()
        for t in root.findall("transform")
        if (t.findtext("type") or "").strip() in FILE_INPUT_TYPES
    }
    feeders = {
        (h.findtext("from") or "").strip()
        for h in root.findall("order/hop")
        if (h.findtext("from") or "").strip() in input_names and (h.findtext("to") or "").strip() in input_names
    }

    found = []
    for transform in root.findall("transform"):
        ttype = (transform.findtext("type") or "").strip()
        name = (transform.findtext("name") or "").strip()
        if ttype not in FILE_INPUT_TYPES or name in feeders:
            continue
        for file_el in transform.findall("file"):
            for name_el in file_el.findall("name"):
                if not name_el.text:
                    continue
                external = _external_file_key(name_el.text.strip())
                if external and external not in found:
                    found.append(external)
    return found


def read_pipeline(path):
    try:
        with open(path, "r") as handle:
            return handle.read()
    except OSError as exc:
        task_logger.warning("Could not open Hop pipeline %s for lineage: %s", path, exc)
        return None


def hop_task_lineage(pipeline_path, user_id, dag_display_name, dag_id):
    """Return ``(inlets, outlets)`` as DataHub dataset URNs for the Hop task."""
    outlets = [product_output_urn(user_id, dag_display_name, dag_id)]
    content = read_pipeline(pipeline_path)
    if not content:
        return [], outlets
    try:
        inlets = [external_file_urn(key) for key in input_file_keys(content)]
    except Exception:  # pragma: no cover - lineage is never worth a failed run
        task_logger.warning("Hop lineage extraction failed; continuing without inlets", exc_info=True)
        inlets = []
    return inlets, outlets

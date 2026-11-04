"""Run the pipeline the wizard is about to create on a few rows, before saving it.

The wizard's answers fill the template exactly as Create would
(``template_fill``). The filled pipeline and the saved connection's login for
this one run go into a Hop container of the run's own, started from the
shared Hop server's image, with a memory cap, a time limit and a row cap
(``SM_SAMPLE_ROWS``). The Parquet result is read back and the container
removed. Nothing is written to MinIO, so no contract check or product preview
reacts to a test.

At most ``MAX_PARALLEL`` tests run at a time in this process and at most
``MAX_WAITING`` are started or waiting, one per user. A run's state is kept in
the cache for ``STATE_SECONDS``, for its owner only.
"""

import io
import logging
import math
import os
import re
import tarfile
import threading
import time
import uuid
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta, timezone

import docker
import pyarrow.parquet as pq
from django.conf import settings
from django.core.cache import cache

from connection import services as connection_services
from hop import manager as hop_manager
from utils.minio import client as minio_client
from utils.ssrf_guard import UnsafeURLError, validate_allowlisted_https_url
from utils.update_hpl_file import set_pipeline_parameter

from . import checks, template_fill
from .models import Pipeline

logger = logging.getLogger(__name__)

SAMPLE_ROWS = 20
TIMEOUT_SECONDS = 90
MAX_PARALLEL = 2
MAX_WAITING = 6
STATE_SECONDS = 15 * 60
HEAP = "-Xmx512m"
CONTAINER_MEMORY = "768m"
HOP_RUN = "/opt/hop/hop-run.sh"
TEST_RUN_LABEL = "speedymesh.pipeline.test-run"
SANDBOX_NETWORK_LABEL = "speedymesh.hop-sandbox"
EXAMPLE_LENGTH = 200
FOLDER = "/tmp/sm-test-{id}"
OUTPUT = "out"
# The largest result a test reads back into the backend.
MAX_RESULT_BYTES = 20 * 1024 * 1024
TOO_LARGE = object()

ALLOWED_HOSTS = {
    "adhmat": "ADHMAT_ALLOWED_HOSTS",
    "dhis2": "DHIS2_ALLOWED_HOSTS",
    "fhir": "FHIR_ALLOWED_HOSTS",
    "rest_api": "REST_API_ALLOWED_HOSTS",
    "web_file": "WEB_FILE_ALLOWED_HOSTS",
}

# "FHIR_PAGE_LIMIT: more than 20 pages ... (script#13)", as the templates fail.
_NAMED_FAILURE = re.compile(r"\b((?:ADHMAT|DHIS2|FHIR|API|FILE)_[A-Z_]+): (.+?)(?: \(script#\d+\))?$", re.M)
# "2026/10/15 10:00:00 - Call API.0 - ERROR ...": the step that failed.
_FAILED_STEP = re.compile(r" - ([^\n]+?)\.\d+ - ERROR")

_slots = threading.BoundedSemaphore(MAX_PARALLEL)
# The user of each run started and not finished yet, so one user can't fill the queue.
_active = set()
_active_lock = threading.Lock()


class SampleRunRefused(ValueError):
    """The request can't be tested; the message says why, for the user."""

    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def _key(run_id):
    return f"pipeline-test-run:{run_id}"


def _save(run_id, state):
    cache.set(_key(run_id), state, STATE_SECONDS)


def state_of(run_id, user_id):
    """The run's state if ``user_id`` started it, else None."""
    state = cache.get(_key(run_id))
    if not state or state.get("owner") != str(user_id):
        return None
    return {k: v for k, v in state.items() if k != "owner"}


def prepare(user_id, data):
    """``(pipeline, variables)``: the filled pipeline for ``data`` and the login to run it with.

    Raises SampleRunRefused when the template or the connection can't be tested.
    """
    template = data.get("template")
    if template not in template_fill.CONNECTION_TEMPLATES:
        raise SampleRunRefused("Only templates that read a saved connection can be tested before saving.")
    connector_type, address_key = template_fill.CONNECTION_TEMPLATES[template]
    connection_id = data.get("connectionId")
    connection = connection_services.get_visible(user_id, connection_id) if connection_id else None
    if connection is None or connection.connector_type != connector_type:
        raise SampleRunRefused("Choose a saved connection to test with.", status=404)
    values = connection_services.values_of(connection)
    address = values[address_key]
    try:
        validate_allowlisted_https_url(address, getattr(settings, ALLOWED_HOSTS[connector_type]))
    except UnsafeURLError as refused:
        raise SampleRunRefused(str(refused)) from refused

    xml = minio_client.get_object("pipelines", f"templates/{template}").read()
    try:
        filled = template_fill.fill(template, xml, data, connection, address)
    except ValueError as unusable:
        raise SampleRunRefused(str(unusable)) from unusable

    _write_to_folder(filled, "/tmp")  # refuses a pipeline without a Parquet output
    bundle = connection_services.runtime_bundle(user_id, [connection.id])
    if bundle["missing"]:
        raise SampleRunRefused("This connection can't be used for a test.", status=404)
    return filled, bundle["variables"]


# The steps a test of a saved pipeline may run: ones that read or reshape
# rows, by their Hop 2.19 id. Anything else (database writes, file and
# message outputs, POST requests, shell commands, Java code, sub-pipelines)
# is not tested, so a test can't change data elsewhere. JavaScript is allowed
# because the connection templates read their sources with it; a script can
# still call out, as it can in a Hop Web run.
_READ_STEPS = frozenset(
    {
        "CSVInput", "DataGrid", "DBJoin", "DBLookup", "ExcelInput", "Fake", "GetFileNames", "GetVariable",
        "getXMLData", "GoogleSheetsInput", "Http", "JsonInput", "JsonNormalizeInput", "LoadFileInput",
        "ODataInput", "ParquetFileInput", "PropertyInput", "RandomValue", "RowGenerator", "SASInput",
        "SystemInfo", "TableInput", "TextFileInput2", "XMLInputStream", "YamlInput",
    }
)  # fmt: skip
_SHAPE_STEPS = frozenset(
    {
        "Abort", "AnalyticQuery", "Append", "BlockingTransform", "BlockUntilTransformsFinish", "Calculator",
        "CheckSum", "CloneRow", "Coalesce", "ConcatFields", "Constant", "Delay", "Denormaliser",
        "DetectEmptyStream", "DetectLastRow", "Dummy", "FieldSplitter", "FieldsChangeSequence", "FilterRows",
        "Flattener", "Formula", "GroupBy", "Html2Text", "IfNull", "JoinRows", "MemoryGroupBy", "MergeJoin",
        "MergeRows", "MultiwayMergeJoin", "Normaliser", "NullIf", "NumberRange", "ParquetFileOutput",
        "RegexEval", "RepeatFields", "ReplaceString", "ReservoirSampling", "SampleRows", "ScriptValueMod",
        "SelectValues", "Sequence", "SetValueConstant", "SetValueField", "SortedMerge", "SortRows",
        "SplitFieldToRows3", "StandardizePhoneNumber", "StreamLookup", "StringCut", "StringOperations",
        "SwitchCase", "Unique", "UniqueRowsByHashSet", "Validator", "ValueMapper", "WriteToLog",
    }
)  # fmt: skip


def _may_run_in_a_test(transform):
    kind = transform.findtext("type") or ""
    if kind == "Rest":
        # A REST call only reads with a fixed GET.
        return (transform.findtext("method") or "GET").upper() == "GET" and transform.findtext("dynamicMethod") != "Y"
    return kind in _READ_STEPS or kind in _SHAPE_STEPS


def prepare_saved(user_id, name):
    """``(pipeline, variables)`` for a test of ``user_id``'s saved pipeline ``name``.

    Run from the Hop editor. The file is tested as saved, with the logins of
    the saved connections it names. Raises SampleRunRefused when the pipeline
    can't be tested safely or isn't ready.
    """
    pipeline = Pipeline.objects.filter(owner_id=user_id, name=name).only("minio_path").first()
    if pipeline is None:
        raise SampleRunRefused("Pipeline not found.", status=404)
    xml = minio_client.get_object("pipelines", pipeline.minio_path).read().decode("utf-8")
    if checks.blocking(checks.check(xml)):
        raise SampleRunRefused("Fix the red items in the pipeline check first.")
    # The output's own file name doesn't count: a test writes elsewhere anyway.
    scanned = _write_to_folder(xml, "/tmp")
    if "external_files" in scanned or "${PROJECT_HOME}" in scanned or "minio://" in scanned:
        raise SampleRunRefused(
            "This pipeline reads files stored in SpeedyMesh, which a test can't open yet. "
            "Run it from its data product instead."
        )
    root = ET.fromstring(xml)
    others = [t.findtext("name") for t in root.findall("transform") if not _may_run_in_a_test(t)]
    if others:
        raise SampleRunRefused(
            f'The step "{others[0]}" can do more than read and reshape rows, so it isn\'t run in a test. '
            "Run the pipeline from its data product instead."
        )
    connection_ids = [
        (parameter.findtext("default_value") or "").strip()
        for parameter in root.findall("info/parameters/parameter")
        if (parameter.findtext("name") or "").startswith(connection_services.CONNECTION_PARAMETER)
    ]
    connection_ids = [connection_id for connection_id in connection_ids if connection_id]
    variables = {}
    if connection_ids:
        # runtime_bundle revalidates ADHMAT publishers against the current
        # allow-list and reports a refused connection as missing.  Keeping the
        # check there also leaves every other connector's saved-run path alone.
        bundle = connection_services.runtime_bundle(user_id, connection_ids)
        if bundle["missing"]:
            raise SampleRunRefused("This pipeline reads through a connection you can no longer use.")
        variables = bundle["variables"]
    return xml, variables


def _write_to_folder(xml, folder):
    """Point every Parquet output at ``folder``/out.parquet."""
    root = ET.fromstring(xml)
    outputs = [t for t in root.findall("transform") if t.findtext("type") == "ParquetFileOutput"]
    if not outputs:
        raise SampleRunRefused("This pipeline writes no Parquet output to show.")
    for transform in outputs:
        base = transform.find("filename_base")
        if base is None:
            base = ET.SubElement(transform, "filename_base")
        base.text = f"{folder}/{OUTPUT}"
    return ET.tostring(root, encoding="unicode")


def for_run(pipeline, variables, folder):
    """The pipeline as one test run executes it: output in ``folder``, rows capped, login set.

    The login only lives in this copy, which only the run's own container
    receives, for the length of the run.
    """
    pipeline = _write_to_folder(pipeline, folder)
    pipeline = set_pipeline_parameter(
        pipeline, "SM_SAMPLE_ROWS", str(SAMPLE_ROWS), "Test run: stop after this many rows"
    )
    for name, value in sorted(variables.items()):
        pipeline = set_pipeline_parameter(pipeline, name, value, "")
    return pipeline


def start(user_id, pipeline, variables):
    """Start a test of ``pipeline`` in the background. Returns its id.

    Raises SampleRunRefused when this user already has a test going, or the
    queue is full.
    """
    owner = str(user_id)
    with _active_lock:
        if owner in _active:
            raise SampleRunRefused("Your last test is still running. Wait for it to finish.", status=429)
        if len(_active) >= MAX_WAITING:
            raise SampleRunRefused("Too many tests are running right now. Try again in a minute.", status=429)
        _active.add(owner)
    # The dashed form: the detail URL's <uuid:run_id> only matches that.
    run_id = str(uuid.uuid4())
    folder = FOLDER.format(id=run_id)
    try:
        pipeline_xml = for_run(pipeline, variables, folder)
        _save(run_id, {"owner": owner, "status": "waiting"})
        threading.Thread(target=_run, args=(run_id, owner, pipeline_xml, folder), daemon=True).start()
    except Exception:
        _release(owner)
        raise
    return run_id


def _release(owner):
    with _active_lock:
        _active.discard(owner)


def _run(run_id, owner, pipeline_xml, folder):
    try:
        with _slots:
            _save(run_id, {"owner": owner, "status": "running"})
            try:
                result = execute(pipeline_xml, folder)
            except Exception:
                logger.exception("Pipeline test run %s failed unexpectedly", run_id)
                result = {"status": "failed", "reason": None, "message": "The test could not run. Try again later."}
            _save(run_id, {"owner": owner, **result})
    finally:
        _release(owner)


def _ensure_sandbox_network(client, name, project):
    """Create the test bridge on first use and reject networks we do not own."""
    try:
        network = client.networks.get(name)
    except docker.errors.NotFound:
        try:
            client.networks.create(
                name,
                driver="bridge",
                internal=False,
                labels={hop_manager.PROJECT_LABEL: project, SANDBOX_NETWORK_LABEL: "true"},
            )
        except docker.errors.APIError as exc:
            # 409: another test created it after our first lookup.
            if exc.status_code != 409:
                return False
        try:
            network = client.networks.get(name)
        except docker.errors.APIError:
            return False
    except docker.errors.APIError:
        return False
    details = network.attrs
    labels = details.get("Labels") or {}
    return (
        details.get("Name") == name
        and details.get("Driver") == "bridge"
        and details.get("Internal") is False
        and labels.get(hop_manager.PROJECT_LABEL) == project
        and labels.get(SANDBOX_NETWORK_LABEL) == "true"
    )


def execute(pipeline_xml, folder):
    """Run the pipeline in a Hop container of its own and read its output.

    The container comes from the shared Hop server's image, so a test runs the
    same Hop and plugins as a scheduled run, but shares nothing with it: the
    login is only ever in this container, which is removed when the run ends,
    and its memory cap is its own, so a test can't push hop-server out of
    memory.
    """
    client = hop_manager.get_client()
    server = hop_manager.find_hop_server(client)
    if server is None:
        return {
            "status": "failed",
            "reason": None,
            "message": "The Hop server is not running, so nothing can be tested.",
        }
    project = hop_manager.get_project_name()
    sandbox_network = os.getenv("HOP_SANDBOX_NETWORK") or f"{project}_hop_sandbox"
    if sandbox_network in (f"{project}_default", hop_manager.get_login_network()):
        return {
            "status": "failed",
            "reason": None,
            "message": "The test sandbox network is configured as an internal service network.",
        }
    if not _ensure_sandbox_network(client, sandbox_network, project):
        return {
            "status": "failed",
            "reason": None,
            "message": "The test sandbox network is not this project's dedicated bridge network.",
        }
    _sweep(client)
    # From the container's own record: server.image would ask the images API,
    # which the socket proxy refuses (IMAGES=0).
    container = client.containers.create(
        server.attrs["Image"],
        entrypoint=[HOP_RUN],
        command=["-j", "default", "-r", "local", "-f", f"{folder}/pipeline.hpl", "-l", "Basic"],
        environment={"HOP_OPTIONS": HEAP},
        mem_limit=CONTAINER_MEMORY,
        network=sandbox_network,
        cap_drop=["ALL"],
        security_opt=["no-new-privileges"],
        labels={TEST_RUN_LABEL: "true", hop_manager.PROJECT_LABEL: hop_manager.get_project_name()},
        log_config=docker.types.LogConfig(type="json-file", config={"max-size": "1m", "max-file": "1"}),
    )
    try:
        if not container.put_archive("/tmp", _folder_archive(folder, pipeline_xml)):
            raise RuntimeError("Could not copy the pipeline into the test container")
        container.start()
        deadline = time.monotonic() + TIMEOUT_SECONDS
        while True:
            container.reload()
            if container.status == "exited":
                break
            if time.monotonic() > deadline:
                container.kill()
                return {
                    "status": "timed_out",
                    "message": f"The test stopped after {TIMEOUT_SECONDS} seconds. Narrow the request, or create the pipeline without testing.",
                }
            time.sleep(1)
        code = container.attrs["State"]["ExitCode"]
        log = container.logs(stdout=True, stderr=True).decode("utf-8", "replace")
        parquet = _read_file(container, f"{folder}/{OUTPUT}.parquet")
        if parquet is TOO_LARGE:
            return {
                "status": "failed",
                "reason": None,
                "message": "The test produced too much data to show. Add a Sample rows or Filter rows step and try again.",
            }
        if code != 0 or parquet is None:
            return failure_from_log(log)
        return describe_parquet(parquet)
    finally:
        try:
            container.remove(force=True)
        except Exception:
            logger.warning("Could not remove the test run container %s", container.id)


def _folder_archive(folder, pipeline_xml):
    """``folder`` with the pipeline in it, as a tar to unpack in /tmp.

    The folder is open to everyone: the test container may run as any user,
    and nothing else runs in it.
    """
    name = folder.removeprefix("/tmp/")
    content = pipeline_xml.encode("utf-8")
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w") as archive:
        directory = tarfile.TarInfo(name)
        directory.type, directory.mode = tarfile.DIRTYPE, 0o777
        archive.addfile(directory)
        entry = tarfile.TarInfo(f"{name}/pipeline.hpl")
        entry.size, entry.mode = len(content), 0o644
        archive.addfile(entry, io.BytesIO(content))
    return buffer.getvalue()


def _sweep(client):
    """Remove test containers a backend restart left behind."""
    stale = datetime.now(timezone.utc) - timedelta(seconds=TIMEOUT_SECONDS + 60)
    leftovers = client.containers.list(
        all=True,
        filters={"label": [TEST_RUN_LABEL, f"{hop_manager.PROJECT_LABEL}={hop_manager.get_project_name()}"]},
    )
    for container in leftovers:
        try:
            created = datetime.fromisoformat(container.attrs["Created"][:19]).replace(tzinfo=timezone.utc)
            if created < stale:
                container.remove(force=True)
        except Exception:
            logger.warning("Could not remove the leftover test run container %s", container.id)


def _read_file(container, path):
    """The file's bytes, None when it isn't there, or TOO_LARGE past MAX_RESULT_BYTES."""
    try:
        stream, stat = container.get_archive(path)
    except Exception:
        return None
    if (stat or {}).get("size", 0) > MAX_RESULT_BYTES:
        # Only the templates stop at SM_SAMPLE_ROWS; any other pipeline writes
        # everything it reads, which must not land in this process.
        return TOO_LARGE
    with tarfile.open(fileobj=io.BytesIO(b"".join(stream))) as archive:
        member = archive.next()
        handle = archive.extractfile(member) if member else None
        return handle.read() if handle else None


def failure_from_log(log):
    """A failed run, explained by the template's named reason when there is one.

    The raw log stays on the server: it can hold source data.
    """
    named = _NAMED_FAILURE.findall(log)
    if named:
        reason, message = named[-1]
        return {"status": "failed", "reason": reason, "message": message.strip()}
    step = _FAILED_STEP.findall(log)
    where = f' in the step "{step[0].strip()}"' if step else ""
    return {"status": "failed", "reason": None, "message": f"The pipeline stopped{where}. Open it in Hop to see why."}


def _cell(value):
    """A value as the wizard shows it: numbers and booleans as they are, long text cut."""
    if value is None or isinstance(value, bool):
        return value
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, int):
        return value
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    text = str(value)
    return text if len(text) <= EXAMPLE_LENGTH else text[: EXAMPLE_LENGTH - 1] + "…"


def describe_parquet(content):
    """What the wizard shows: columns with their Parquet types, the first rows, empty values."""
    table = pq.read_table(io.BytesIO(content))
    shown = table.slice(0, SAMPLE_ROWS)
    columns = [
        {"name": field.name, "type": str(field.type), "empty": table.column(field.name).null_count}
        for field in table.schema
    ]
    rows = [{name: _cell(value) for name, value in row.items()} for row in shown.to_pylist()]
    return {"status": "passed", "rowCount": table.num_rows, "columns": columns, "rows": rows}

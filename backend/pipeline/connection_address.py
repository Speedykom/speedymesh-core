"""Keep a pipeline's copy of its connection's address current.

A pipeline made from a saved connection reads the login through run-time
variables, but the template keeps the server's address in a pipeline parameter
(DHIS2_URL, FHIR_URL, API_URL, ADHMAT_URL) written when the pipeline was created. Changing
the connection's address therefore left every existing pipeline, in the Hop
editor and in scheduled runs (both open the same file in MinIO), on the old
server. When a connection's address changes, this rewrites that parameter in
every pipeline that still names the connection.

The web CSV template is not listed: with a connection it keeps no address and
reads SM_CONN_<key>_BASE_URL at run time.
"""

import logging
import xml.etree.ElementTree as ET
from io import BytesIO
from urllib.parse import urlsplit

from django.conf import settings

from connection.services import CONNECTION_PARAMETER
from utils.minio import client
from utils.ssrf_guard import UnsafeURLError, validate_allowlisted_https_url
from utils.update_hpl_file import dhis2_api_root, point_every_call_at

from .models import Pipeline

logger = logging.getLogger(__name__)

PIPELINES_BUCKET = "pipelines"

# Connection type -> (the parameter holding its address, the hosts a pipeline may call).
ADDRESS_PARAMETERS = {
    "adhmat": ("ADHMAT_URL", "ADHMAT_ALLOWED_HOSTS"),
    "dhis2": ("DHIS2_URL", "DHIS2_ALLOWED_HOSTS"),
    "fhir": ("FHIR_URL", "FHIR_ALLOWED_HOSTS"),
    "rest_api": ("API_URL", "REST_API_ALLOWED_HOSTS"),
}


def address_of(connector_type, values):
    """The connection's address as its pipelines store it, or None for other types."""
    if connector_type not in ADDRESS_PARAMETERS:
        return None
    base_url = values.get("base_url") or ""
    if connector_type == "dhis2":
        return dhis2_api_root(base_url)
    return base_url if base_url.endswith("/") else base_url + "/"


def _names_connection(root, connection_id):
    for parameter in root.findall("info/parameters/parameter"):
        name = parameter.findtext("name") or ""
        if (
            name.startswith(CONNECTION_PARAMETER)
            and (parameter.findtext("default_value") or "").strip() == connection_id
        ):
            return True
    return False


def repoint(xml_content, connector_type, connection_id, base_url):
    """``xml_content`` reading from ``base_url``, or None when there is nothing to change.

    A pipeline that no longer names the connection (its owner pointed it
    elsewhere in the Hop editor) is left alone.
    """
    parameter_name, _ = ADDRESS_PARAMETERS[connector_type]
    root = ET.fromstring(xml_content)
    if not _names_connection(root, str(connection_id)):
        return None
    address = address_of(connector_type, {"base_url": base_url})

    changed = False
    declared = False
    for parameter in root.findall("info/parameters/parameter"):
        if parameter.findtext("name") != parameter_name:
            continue
        declared = True
        default = parameter.find("default_value")
        if default is None:
            default = ET.SubElement(parameter, "default_value")
        if default.text != address:
            default.text = address
            changed = True
    if not declared and connector_type == "dhis2":
        # DHIS2 pipelines saved before the template had parameters carry the
        # server in each call's URL, as the wizard wrote it.
        before = ET.tostring(root, encoding="unicode")
        point_every_call_at(root, base_url)
        changed = ET.tostring(root, encoding="unicode") != before
    return ET.tostring(root, encoding="unicode") if changed else None


def check_address(connector_type, base_url):
    """Raise ValueError when pipelines of this connection type couldn't use ``base_url``.

    The checks pipeline creation makes before it writes an address: the
    template's own shape rules, then the hosts a pipeline may call.
    """
    if connector_type not in ADDRESS_PARAMETERS:
        return
    parsed = urlsplit(base_url or "")
    if parsed.scheme != "https" or not parsed.netloc:
        raise ValueError("Pipelines need an https address.")
    if connector_type != "dhis2" and (parsed.query or parsed.fragment):
        # update_fhir_template and update_api_template refuse these too.
        raise ValueError("Pipelines can't use an address with ? or # in it. Remove that part.")
    _, allowed_hosts = ADDRESS_PARAMETERS[connector_type]
    try:
        validate_allowlisted_https_url(base_url, getattr(settings, allowed_hosts))
    except UnsafeURLError as refused:
        raise ValueError(f"Pipelines may not call this address: {refused}") from refused


def repoint_pipelines(connection, base_url):
    """Point every pipeline that reads through ``connection`` at ``base_url``.

    Returns ``(moved, failed)``, the ids of the pipelines whose file changed
    and of those that could not be rewritten. Best effort: a file that can't
    be read or written is logged and skipped, so saving the connection never
    fails because of one pipeline; saving the address again retries it.
    """
    connector_type = connection.connector_type
    if connector_type not in ADDRESS_PARAMETERS or not base_url:
        return [], []
    try:
        check_address(connector_type, base_url)
    except ValueError:
        logger.warning(
            "Connection %s now points at %s, which pipelines can't use; its pipelines keep their address",
            connection.id,
            urlsplit(base_url).netloc,
        )
        return [], []

    moved, failed = [], []
    for pipeline in Pipeline.objects.filter(connection_id=connection.id).only("id", "minio_path"):
        try:
            content = client.get_object(PIPELINES_BUCKET, pipeline.minio_path).read()
            updated = repoint(content, connector_type, connection.id, base_url)
            if updated is None:
                continue
            data = updated.encode("utf-8")
            client.put_object(
                PIPELINES_BUCKET,
                pipeline.minio_path,
                data=BytesIO(data),
                length=len(data),
                content_type="application/xml",
            )
            moved.append(str(pipeline.id))
        except Exception:
            logger.exception("Could not point pipeline %s at connection %s's new address", pipeline.id, connection.id)
            failed.append(str(pipeline.id))
    return moved, failed

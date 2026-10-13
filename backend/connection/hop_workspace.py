"""Make a user's saved connections usable in their Hop Web workspace.

A pipeline built from a saved connection reads its login through
``${SM_CONN_<key>_...}`` variables. Scheduled runs get them from Airflow
(airflow/plugins/speedymesh/connections.py). For runs started in the Hop Web
editor, SpeedyMesh writes the same variables into the workspace project's
``project-config.json``, for every connection the user can use: their own and
their teams'. People who can use a team connection may see its login.

``project-config.json`` is never checkpointed to MinIO
(``hop.manager._checkpoint_member_is_safe``), so these values only live inside
the user's own container. Hop reads the project's variables when an editor
session opens the project, so a change shows up after reloading Hop Web.
"""

import io
import json
import logging
import posixpath
import tarfile

from hop import manager as hop_manager

from . import services

logger = logging.getLogger(__name__)

PROJECT_CONFIG_FILE = "project-config.json"
DESCRIPTION = "SpeedyMesh saved connection (managed by SpeedyMesh, changes are overwritten)"


def merge_variables(project_config, variables):
    """``project_config`` with exactly ``variables`` as its connection variables.

    Variables the user or SpeedyMesh set for anything else are kept as they
    are; connection variables that are no longer in ``variables`` (deleted
    connection, lost team) are removed.
    """
    config = project_config.setdefault("config", {})
    kept = [
        entry
        for entry in config.get("variables") or []
        if not str(entry.get("name", "")).startswith(services.VARIABLE_PREFIX)
    ]
    managed = [{"name": name, "value": variables[name], "description": DESCRIPTION} for name in sorted(variables)]
    config["variables"] = kept + managed
    return project_config


def _read_project_config(container):
    stream, _ = container.get_archive(posixpath.join(hop_manager.HOP_PROJECT_PATH, PROJECT_CONFIG_FILE))
    with tarfile.open(fileobj=io.BytesIO(b"".join(stream))) as archive:
        return json.loads(archive.extractfile(archive.next()).read().decode("utf-8"))


def write_connection_variables(container, user_id):
    """Write the connection variables of ``user_id`` into the workspace. Returns how many."""
    try:
        project_config = _read_project_config(container)
    except Exception:
        # No project yet (setup not finished); the next start writes them.
        logger.info("hop setup: the workspace has no project configuration yet; connections not written")
        return 0
    variables = services.workspace_variables(user_id)
    merged = merge_variables(project_config, variables)
    hop_manager._put_bytes(
        container,
        hop_manager.HOP_PROJECT_PATH,
        PROJECT_CONFIG_FILE,
        json.dumps(merged, indent=2).encode("utf-8"),
    )
    return len(variables)


def sync_user_workspace(user_id):
    """Refresh the connection variables in ``user_id``'s running workspace, if any."""
    from utils.keycloak_auth import get_user_by_id

    username = (get_user_by_id(user_id) or {}).get("username")
    if not username:
        return 0
    client = hop_manager.get_client()
    container = hop_manager.find_container(client, hop_manager.hop_instance_label(username))
    if container is None or container.status != "running" or not hop_manager.workspace_is_current(container):
        return 0
    return write_connection_variables(container, user_id)

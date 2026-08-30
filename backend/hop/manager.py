"""Single owner of the Hop workspace container lifecycle (SPEED-657).

Before this module the per-user Apache Hop web container was created, started,
stopped and removed from five places — login (``auth.views``), lazy/async
provisioning and the queue-checkout consumer (``hop.views``), the inactivity
reaper (``hop.activity``) and logout (``auth.views``). Each called
``docker.from_env()`` directly and two of them duplicated the entire ~40-line
one-time container setup, so every change to the container shape was a
five-file edit and the two create paths had already drifted (different network,
different port publishing).

This module is now the ONLY code that talks to the Docker daemon for Hop
workspaces: ``grep -rn "docker.from_env" backend/`` should show it here alone
(the pipeline-execution containers in ``pipeline.views`` are a separate
concern). Callers keep their own orchestration policy — capacity math, the
Redis allocator lock, queue handling and the async state machine from
SPEED-648/654 — and use the helpers here for every daemon interaction.

All tunables come from the environment, so a deployment changes image, limits
or network by configuration, never by editing code.
The container shape retains the defaults that the lifecycle callers used
before this module became their single owner.
"""

import io
import json
import logging
import os
import posixpath
import tarfile

import docker

logger = logging.getLogger(__name__)

# --- labels, naming & shared redis keys ------------------------------------
# Centralised so the login, checkout and reaper paths can never drift on a
# literal string. The values are unchanged from the previous inline usage.
HOP_INSTANCE_LABEL = "hop_instance"
HOP_INSTANCE_PREFIX = "hop_instance_of_"
HOP_WORKSPACE_GENERATION_LABEL = "speedymesh.hop.workspace-generation"
HOP_WORKSPACE_IMAGE_LABEL = "speedymesh.hop.workspace-image"
HOP_WORKSPACE_GENERATION = "minio-vfs-v1"
QUEUE_NAME = "hop_waiting_queue"
ALLOC_LOCK = "hop_alloc_lock"
PORT_BASE = 61000
HOP_PROJECT_PATH = "/usr/local/tomcat/webapps/ROOT/config/projects/default"
HOP_EXTERNAL_FILES_PATH = f"{HOP_PROJECT_PATH}/external_files"


def hop_instance_label(username):
    """The ``hop_instance`` label value identifying a user's workspace."""
    return f"{HOP_INSTANCE_PREFIX}{username}"


def container_name(assigned_port):
    """Container name for a workspace port. The ``/hop/{port-PORT_BASE}/`` proxy
    convention depends on this mapping, so it lives in one place."""
    return f"hop{assigned_port}"


def strip_hop_instance_prefix(hop_label):
    """Username from a ``hop_instance_of_<username>`` label.

    Fixed-prefix strip (not ``split('_')[-1]``) so usernames that themselves
    contain underscores resolve correctly.
    """
    if hop_label.startswith(HOP_INSTANCE_PREFIX):
        return hop_label[len(HOP_INSTANCE_PREFIX) :]
    return hop_label


# --- config seams (config, not code) ---------------------------------------
def get_image():
    # HOP_INSTANCE_IMAGE is the deployed contract: the service environment passes it
    # from BACKEND_HOP_INSTANCE_IMAGE, which the service environment sets. The
    # SPEED-657 refactor read HOP_IMAGE instead, a name nothing sets, so the
    # configured image was silently ignored and provisioning fell back to the
    # default. When that image is absent the backend tries to pull it, the
    # socket proxy forbids pulls (IMAGES=0, correctly), and every workspace
    # start ends in the error state (SPEED-912). HOP_IMAGE stays honoured as a
    # fallback for anyone who exported it directly.
    return os.getenv("HOP_INSTANCE_IMAGE") or os.getenv("HOP_IMAGE") or "speedymesh-hop-minio:2.19.0"


def get_mem_limit():
    return os.getenv("HOP_MEM_LIMIT", "3.8g")


def get_jvm_opts():
    return os.getenv("HOP_JVM_OPTS", "-Xms1g -Xmx3g -XX:MaxMetaspaceSize=200m -XX:+UseG1GC")


def get_nb_instances():
    return int(os.getenv("NB_HOP_INSTANCES", "2"))


# The login path and the queue consumer historically attach the container to
# different networks and only the consumer publishes 8080 to the host. That
# divergence is preserved verbatim here (behaviour-neutral) but centralised and
# made overridable; collapsing it to a single network is a follow-up that needs
# the runtime proxy routing, so it is deliberately not
# changed in this refactor.
def get_login_network():
    return os.getenv("HOP_NETWORK", "speedymesh_default")


def get_checkout_network():
    return os.getenv("HOP_CHECKOUT_NETWORK", "backup_network")


def minio_env():
    """MinIO API settings shared by the container environment and SDK sync.

    Returns a dict or None when any of the three values is missing (callers
    fail closed on None rather than starting a half-configured container).
    """
    access_key = os.getenv("MINIO_ACCESS_KEY")
    secret_key = os.getenv("MINIO_SECRET_KEY")
    url = os.getenv("MINIO_URL")
    if not all([access_key, secret_key, url]):
        return None
    return {"access_key": access_key, "secret_key": secret_key, "url": url}


# --- docker client & discovery ---------------------------------------------
def get_client():
    """The one place the Hop lifecycle opens a Docker daemon connection."""
    return docker.from_env()


def ensure_network(client, name):
    """Create the bridge network if it does not exist yet (idempotent)."""
    try:
        client.networks.get(name)
    except docker.errors.APIError:
        client.networks.create(name, driver="bridge")


def list_hop_containers(client, running_only=False):
    """Every Hop workspace container (running + stopped unless running_only)."""
    return client.containers.list(all=not running_only, filters={"label": HOP_INSTANCE_LABEL})


def find_container(client, hop_instance_string):
    """The container labelled with this hop_instance string, or None."""
    for container in list_hop_containers(client):
        if container.labels.get(HOP_INSTANCE_LABEL) == hop_instance_string:
            return container
    return None


def get_container_by_name(client, name):
    """The container with this exact name, or None. Used by the pre-create
    stale-name guard — a ``hop<port>`` container could exist without the
    ``hop_instance`` label (manual/legacy) and would otherwise surface as a raw
    docker 409. Keeps this daemon read inside the single owner."""
    try:
        return client.containers.get(name)
    except docker.errors.NotFound:
        return None


def workspace_is_current(container):
    """Whether a workspace was provisioned for the current runtime contract.

    Comparing both an explicit generation and the configured image reference
    catches FTP-era containers as well as deployments that change the image.
    A tag alone is insufficient because Compose can rebuild a tag in place.
    """
    labels = container.labels or {}
    return (
        labels.get(HOP_WORKSPACE_GENERATION_LABEL) == HOP_WORKSPACE_GENERATION
        and labels.get(HOP_WORKSPACE_IMAGE_LABEL) == get_image()
    )


# --- lifecycle mutations (the single writer) -------------------------------
def create_container(
    client,
    *,
    hop_instance_string,
    username,
    user_id,
    assigned_port,
    network,
    publish_port,
):
    """Create a per-user Hop container — the single ``containers.run`` for a
    workspace, so image, memory, JVM options and labels are identical for the
    login and queue-consumer paths.

    ``publish_port`` preserves the historical difference between the two
    callers: the queue consumer binds 8080 to ``127.0.0.1:{port}``, login does
    not (it is reached over the docker network by container name).
    """
    minio = minio_env()
    ports = {"8080/tcp": ("127.0.0.1", int(assigned_port))} if publish_port else None
    return client.containers.run(
        get_image(),
        tty=True,
        name=container_name(assigned_port),
        detach=True,
        user="0",
        mem_limit=get_mem_limit(),
        network=network,
        environment={
            "USER_ID": user_id,
            "MINIO_ACCESS_KEY": minio["access_key"] if minio else None,
            "MINIO_SECRET_KEY": minio["secret_key"] if minio else None,
            "MINIO_URL": minio["url"] if minio else None,
            "HOP_OPTIONS": get_jvm_opts(),
        },
        ports=ports,
        log_config=docker.types.LogConfig(
            type="json-file",
            config={"max-size": "10m", "max-file": "3"},
        ),
        labels={
            "hop_instance": hop_instance_string,
            "assigned_port": str(assigned_port),
            "username": username,
            "user_id": user_id,
            HOP_WORKSPACE_GENERATION_LABEL: HOP_WORKSPACE_GENERATION,
            HOP_WORKSPACE_IMAGE_LABEL: get_image(),
        },
    )


def start_container(container):
    """Start a stopped workspace container."""
    container.start()


def ensure_current_container(
    client,
    container,
    *,
    hop_instance_string,
    username,
    user_id,
    network,
    publish_port,
):
    """Reuse a current workspace or replace a legacy one in place.

    Returns ``(container, created)``. Replacement preserves the assigned port
    and therefore its public route. Callers run one-time setup when ``created``
    is true, using their existing allocator and cleanup semantics.
    """
    if workspace_is_current(container):
        if container.status != "running":
            start_container(container)
        return container, False

    labels = container.labels or {}
    assigned_port = labels.get("assigned_port")
    if not assigned_port:
        name = getattr(container, "name", "")
        if name.startswith("hop") and name[3:].isdigit():
            assigned_port = name[3:]
    if not assigned_port:
        raise RuntimeError(
            f"Legacy Hop workspace {getattr(container, 'name', '<unknown>')} has no recoverable assigned port"
        )

    logger.info(
        "recycling legacy Hop workspace %s (generation=%s image=%s)",
        getattr(container, "name", "<unknown>"),
        labels.get(HOP_WORKSPACE_GENERATION_LABEL, "missing"),
        labels.get(HOP_WORKSPACE_IMAGE_LABEL, "missing"),
    )
    stop_container(container, remove=True, force=True, timeout=0)
    replacement = create_container(
        client,
        hop_instance_string=hop_instance_string,
        username=username,
        user_id=user_id,
        assigned_port=assigned_port,
        network=network,
        publish_port=publish_port,
    )
    return replacement, True


def stop_container(container, *, remove, force=False, timeout=None):
    """Stop a workspace container and optionally remove it.

    Both callers stop-and-remove today (logout with ``timeout=0, force=True``,
    the reaper gracefully). Keeping the stop/remove decision here is what lets a
    future ``stop``-only (keep the stopped container for a fast restart) policy
    land in one place instead of two.
    """
    if timeout is not None:
        container.stop(timeout=timeout)
    else:
        container.stop()
    if remove:
        container.remove(force=force)


def _put_bytes(container, destination, filename, content):
    """Copy one in-memory file into a container using Docker's archive API."""
    archive_buffer = io.BytesIO()
    with tarfile.open(fileobj=archive_buffer, mode="w") as archive:
        archive_entry = tarfile.TarInfo(filename)
        archive_entry.size = len(content)
        archive_entry.mode = 0o644
        archive.addfile(archive_entry, io.BytesIO(content))
    if not container.put_archive(destination, archive_buffer.getvalue()):
        raise RuntimeError(f"Could not copy {filename} into Hop workspace")


def _read_minio_object(storage_client, bucket, object_name):
    response = storage_client.get_object(bucket, object_name)
    try:
        return response.read()
    finally:
        response.close()
        response.release_conn()


def copy_minio_object_to_container(container, bucket, object_name, destination, filename=None, storage_client=None):
    """Copy a MinIO object into a running Hop workspace without FTP."""
    if storage_client is None:
        from utils.minio import client as storage_client

    target_name = filename or posixpath.basename(object_name.rstrip("/"))
    if not target_name:
        raise ValueError("MinIO object name does not contain a file name")
    container.exec_run(f"mkdir -p {destination}")
    content = _read_minio_object(storage_client, bucket, object_name)
    _put_bytes(container, destination, target_name, content)


def sync_external_files(container, user_id, storage_client=None):
    """Mirror one user's MinIO external-file prefix into their Hop workspace."""
    if storage_client is None:
        from utils.minio import client as storage_client

    prefix = f"external_files/{user_id}/"
    container.exec_run(f"mkdir -p {HOP_EXTERNAL_FILES_PATH}")
    copied = 0
    for object_info in storage_client.list_objects("pipelines", prefix=prefix, recursive=True):
        object_name = object_info.object_name
        filename = posixpath.basename(object_name.rstrip("/"))
        if not filename:
            continue
        content = _read_minio_object(storage_client, "pipelines", object_name)
        _put_bytes(container, HOP_EXTERNAL_FILES_PATH, filename, content)
        copied += 1
    return copied


def run_one_time_setup(container, username, user_id):
    """Create the per-user project skeleton and sync external files from MinIO.

    Only called right after :func:`create_container` (never for a restarted
    container). This is the block that used to be copied verbatim in both the
    login and queue-consumer paths.
    """
    container.exec_run(f"mkdir -p {HOP_PROJECT_PATH}")

    hop_projects_json = {
        "projects": [
            {
                "name": "default",
                "description": f"User-specific Hop project for {username}",
                "filename": HOP_PROJECT_PATH,
                "default": True,
            }
        ]
    }
    hop_projects_content = json.dumps(hop_projects_json, indent=2)
    container.exec_run(
        "bash -c 'cat > /usr/local/tomcat/webapps/ROOT/config/hop-projects.json "
        f'<< "EOF"\n{hop_projects_content}\nEOF\''
    )
    container.exec_run("mkdir -p /usr/local/tomcat/webapps/ROOT/audit/default")

    try:
        copied = sync_external_files(container, user_id)
        logger.info("hop setup: %d external file(s) synced from MinIO", copied)
    except Exception:
        logger.warning("hop setup: external files sync from MinIO failed", exc_info=True)

    container.restart()

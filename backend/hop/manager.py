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
workspaces: per-user workspace callers use this module for discovery as well
as lifecycle mutations. Callers keep their own orchestration policy — capacity math, the
Redis allocator lock, queue handling and the async state machine from
SPEED-648/654 — and use the helpers here for every daemon interaction.

All tunables come from the environment, so a deployment changes image, limits
or network by configuration, never by editing code.
The container shape retains the defaults that the lifecycle callers used
before this module became their single owner.
"""

import hashlib
import io
import json
import logging
import os
import posixpath
import tarfile
import time
import uuid

import docker

from pipeline.external_files import external_files_prefix

logger = logging.getLogger(__name__)

# --- labels, naming & shared redis keys ------------------------------------
# Centralised so the login, checkout and reaper paths can never drift on a
# literal string. The values are unchanged from the previous inline usage.
HOP_INSTANCE_LABEL = "hop_instance"
HOP_INSTANCE_PREFIX = "hop_instance_of_"
HOP_WORKSPACE_GENERATION_LABEL = "speedymesh.hop.workspace-generation"
HOP_WORKSPACE_IMAGE_LABEL = "speedymesh.hop.workspace-image"
HOP_WORKSPACE_NETWORK_LABEL = "speedymesh.hop.workspace-network"
HOP_WORKSPACE_PUBLISH_PORT_LABEL = "speedymesh.hop.workspace-publish-port"
HOP_WORKSPACE_GENERATION = "minio-vfs-v1"
# Which deployment's Compose project owns a workspace (SPEED-948).
PROJECT_LABEL = "project"

# The workspace image runs as the unprivileged "hop" user (hop/Dockerfile).
# Docker's archive API preserves the uid/gid recorded in the tar and tarfile
# defaults those to 0, so anything injected would land root-owned and
# unwritable for the process that has to use it.
# Overridable so a deployment running a workspace image with a different
# runtime user is not silently broken; _assert_image_runs_unprivileged refuses
# the mismatch rather than letting it fail at the point of use.
HOP_CONTAINER_UID = int(os.getenv("HOP_CONTAINER_UID", "501"))
HOP_CONTAINER_GID = int(os.getenv("HOP_CONTAINER_GID", "501"))
HOP_CONTAINER_USER = os.getenv("HOP_CONTAINER_USER", "hop")
QUEUE_NAME = "hop_waiting_queue"
# A checkout claim remains here until it either starts successfully or is
# atomically deferred. This makes a worker crash or a Redis transition failure
# recoverable instead of losing the item after an rpop.
QUEUE_PROCESSING_NAME = f"{QUEUE_NAME}:processing"
ALLOC_LOCK = "hop_alloc_lock"
PORT_BASE = 61000
# The HTTP routing configuration proxies /hop/0/../hop/30/ to
# hop61000..hop61030. Ports are shared by every deployment on the daemon, so a
# free one is searched across all of these, not just the first NB_HOP_INSTANCES.
PORT_SLOTS = 31
HOP_PROJECT_PATH = "/usr/local/tomcat/webapps/ROOT/config/projects/default"
HOP_EXTERNAL_FILES_PATH = f"{HOP_PROJECT_PATH}/external_files"
HOP_AUDIT_PATH = "/usr/local/tomcat/webapps/ROOT/audit/default"
WORKSPACE_CHECKPOINT_BUCKET = "pipelines"
WORKSPACE_CHECKPOINT_PREFIX = "workspace-checkpoints"


class HopServerNotFound(RuntimeError):
    """The shared Hop executor container is not on this daemon.

    Carries the reference that was looked for, because "not found" without the
    name it searched under sends the reader to the socket proxy instead of the
    name (SPEED-1057).
    """


class WorkspaceMigrationRequired(RuntimeError):
    """A running legacy workspace must be saved by its owner before upgrade.

    Hop RAP keeps unsaved editor state in the browser/server session and has no
    remote, non-interactive save-all API.  Stopping a running legacy container
    therefore cannot be made safe by copying its filesystem alone.
    """

    def __init__(self, container):
        self.container = container
        super().__init__(
            "This Hop workspace uses the previous runtime. Save all open work in Hop, then confirm the upgrade."
        )


class WorkspaceMigrationFailed(RuntimeError):
    """A migration failed, with an explicit rollback-safety result.

    The UI may only restore an editable legacy Hop iframe when the server has
    completed every rollback step. Network failures and partial rollback stay
    unconfirmed so the UI keeps the editor safely unavailable.
    """

    def __init__(self, workspace_restored):
        self.workspace_restored = workspace_restored
        super().__init__("Hop workspace migration failed")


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


# The workspace image published by the shared Hop build. The suffix is part of
# that build's tag, not a deployment selector: every deployment runs this same
# image, and which deployment a workspace belongs to is decided by PROJECT_NAME
# (see get_project_name). Kept as a named constant so the tag exists exactly
# once under backend/ so callers can share it instead of repeating it.
DEFAULT_HOP_INSTANCE_IMAGE = "speedymesh-hop-minio:2.19.0-hotfix"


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
    return os.getenv("HOP_INSTANCE_IMAGE") or os.getenv("HOP_IMAGE") or DEFAULT_HOP_INSTANCE_IMAGE


def get_mem_limit():
    return os.getenv("HOP_MEM_LIMIT", "3.8g")


PROVISIONING_REASON_IMAGE_MISSING = "image_missing"


def classify_provisioning_error(error):
    """Name the cause of a failed workspace start when it is a known one.

    A missing workspace image used to hide behind a generic 500: containers.run
    raises ImageNotFound, docker-py then tries to pull, and the socket proxy
    refuses the pull (IMAGES=0, deliberately, SPEED-912) with a 403 on
    images/create. Both shapes mean the same thing for the operator: the image
    has to be rebuilt on this host. Anything else is reported unchanged.

    Returns (reason, message), or (None, None) for an unclassified error.
    """
    text = str(error)
    if isinstance(error, docker.errors.ImageNotFound) or (
        isinstance(error, docker.errors.APIError) and "images/create" in text
    ):
        return (
            PROVISIONING_REASON_IMAGE_MISSING,
            f"workspace image {get_image()} is not present on this host and pulls are disabled; "
            "rebuild it with this deployment's make start target",
        )
    return None, None


def get_jvm_opts():
    return os.getenv("HOP_JVM_OPTS", "-Xms1g -Xmx3g -XX:MaxMetaspaceSize=200m -XX:+UseG1GC")


def get_nb_instances():
    return int(os.getenv("NB_HOP_INSTANCES", "2"))


# The Compose service that runs the shared Hop executor, and the variable a
# deployment uses when it runs that executor under a name Compose did not pick.
HOP_SERVER_SERVICE = "hop-server"
HOP_SERVER_CONTAINER_VAR = "HOP_SERVER_CONTAINER"


def get_project_name():
    # Instance namespace used to label Hop workspaces (SPEED-948).
    # This is independent of DOCKER_PROJECT_NAME, which identifies the
    # deployment type rather than the individual instance.
    return os.getenv("PROJECT_NAME", "speedymesh")


# The login path and the queue consumer historically attach the container to
# different networks and only the consumer publishes 8080 to the host. That
# divergence is preserved verbatim here (behaviour-neutral) but centralised and
# made overridable; collapsing it to a single network is a follow-up that needs
# the runtime proxy routing, so it is deliberately not
# changed in this refactor.
#
# SPEED-948: the default used to be the literal "speedymesh_default", which
# only matched Compose's default-network name for the "speedymesh" project.
# Since SPEED-771 gave every deployment its own Compose project (and thus its
# own "<project>_default" network), that literal would have pointed a
# non-speedymesh deployment's Hop containers at another deployment's network
# if one happened to exist, or at nothing at all. It now follows PROJECT_NAME,
# matching Compose's own "<project>_default" naming convention.
def get_login_network():
    return os.getenv("HOP_NETWORK", f"{get_project_name()}_default")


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


def container_project(container):
    """The deployment a workspace belongs to, or None for a container without
    the label, which no deployment adopts (it still holds its port)."""
    return (container.labels or {}).get(PROJECT_LABEL)


def list_hop_containers(client, running_only=False, all_projects=False):
    """This deployment's Hop workspace containers (running + stopped unless
    running_only).

    Several deployments can share one Docker daemon and the same usernames,
    so ownership and capacity are per project.
    Only port reservation needs every project's containers (all_projects=True):
    ``hop<port>`` names and published ports are host-wide.
    """
    containers = client.containers.list(all=not running_only, filters={"label": HOP_INSTANCE_LABEL})
    if all_projects:
        return containers
    project = get_project_name()
    return [c for c in containers if container_project(c) == project]


def find_container(client, hop_instance_string):
    """The container labelled with this hop_instance string, or None."""
    for container in list_hop_containers(client):
        if container.labels.get(HOP_INSTANCE_LABEL) == hop_instance_string:
            return container
    return None


def find_current_container(client, hop_instance_string):
    """Return one user's workspace only when it matches the current contract.

    Pipeline routes use this guard before copying/opening files so a legacy
    workspace can only be changed through its owner-confirmed migration flow.
    """
    container = find_container(client, hop_instance_string)
    if container is not None and not workspace_is_current(container):
        raise WorkspaceMigrationRequired(container)
    return container


def get_container_by_name(client, name):
    """The container with this exact name, or None. Used by the pre-create
    stale-name guard — a ``hop<port>`` container could exist without the
    ``hop_instance`` label (manual/legacy) and would otherwise surface as a raw
    docker 409. Keeps this daemon read inside the single owner."""
    try:
        return client.containers.get(name)
    except docker.errors.NotFound:
        return None


def find_hop_server(client):
    """The shared Hop executor container, or None.

    This is the long-lived ``hop-server`` service, not a per-user workspace.
    Compose names its container ``<project>-hop-server-<index>``, so a lookup by
    the bare service name only ever resolved on a stack that runs without a
    project name, and every deployment that sets one failed here (SPEED-1057).
    Resolve it by the Compose labels instead: the index is not ours to predict,
    and a deployment that runs the executor under a name of its own states that
    outright in ``HOP_SERVER_CONTAINER``.
    """
    override = os.getenv(HOP_SERVER_CONTAINER_VAR)
    if override:
        return get_container_by_name(client, override)
    matches = client.containers.list(
        filters={
            "label": [
                f"com.docker.compose.project={get_project_name()}",
                f"com.docker.compose.service={HOP_SERVER_SERVICE}",
            ]
        }
    )
    return matches[0] if matches else None


def hop_server_reference():
    """How the executor was looked for, for an operator reading a failure."""
    override = os.getenv(HOP_SERVER_CONTAINER_VAR)
    if override:
        return f"container '{override}'"
    return f"compose service '{HOP_SERVER_SERVICE}' of project '{get_project_name()}'"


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
def _assert_image_runs_unprivileged(client):
    """Refuse a workspace image that does not match this code's assumptions.

    The image is configurable (BACKEND_HOP_INSTANCE_IMAGE) and both mismatches
    fail silently otherwise. An image with no USER runs the workspace as root,
    quietly keeping the privilege this code removes. An image whose runtime uid
    differs makes every injected file unwritable while put_archive still
    reports success, so the failure only shows up later as a pipeline that
    cannot write.
    """
    image = get_image()
    try:
        attributes = client.images.get(image).attrs
    except Exception:
        # Not inspectable here (absent locally). containers.run reports that
        # clearly on its own; do not turn it into a different error.
        return
    if not isinstance(attributes, dict):
        return
    configured = attributes.get("Config", {}).get("User")
    if configured is None:
        # Docker always reports Config.User; absent means it runs as root.
        configured = ""
    if not isinstance(configured, str):
        return
    configured = configured.strip()
    if not configured:
        raise RuntimeError(
            f"Hop workspace image {image} declares no USER, so the workspace would "
            "run as root. Use an image that drops privilege, or set its USER."
        )
    numeric = configured.split(":", 1)[0]
    if numeric.isdigit() and int(numeric) != HOP_CONTAINER_UID:
        raise RuntimeError(
            f"Hop workspace image {image} runs as uid {numeric}, but this build injects "
            f"files owned by {HOP_CONTAINER_UID}. Those files would not be writable. "
            "Set HOP_CONTAINER_UID/HOP_CONTAINER_GID to match the image."
        )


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
    _assert_image_runs_unprivileged(client)
    minio = minio_env()
    ports = {"8080/tcp": ("127.0.0.1", int(assigned_port))} if publish_port else None
    return client.containers.run(
        get_image(),
        tty=True,
        name=container_name(assigned_port),
        detach=True,
        # No user override: the image already declares the unprivileged "hop"
        # user. Forcing root here gave every workspace, and therefore every
        # pipeline it runs, root inside the container (SPEED-1005).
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
            HOP_WORKSPACE_NETWORK_LABEL: network,
            HOP_WORKSPACE_PUBLISH_PORT_LABEL: str(bool(publish_port)).lower(),
            # SPEED-948: label the owning instance explicitly because containers
            # created through the Docker SDK receive no Compose project identity.
            PROJECT_LABEL: get_project_name(),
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
    allow_running_migration=False,
    readiness_check=None,
    migration_guard=None,
):
    """Reuse a current workspace or safely replace a legacy one.

    Returns ``(container, created, setup_complete)``. A running legacy
    workspace is deliberately not touched until its owner has confirmed that
    their work is saved; a stopped legacy workspace is checkpointed and
    migrated automatically.
    """
    if workspace_is_current(container):
        if container.status != "running":
            start_container(container)
        return container, False, False

    if container.status == "running" and not allow_running_migration:
        raise WorkspaceMigrationRequired(container)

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

    legacy_network, legacy_publish_port = workspace_runtime_shape(container, network, publish_port)
    return migrate_legacy_workspace(
        client,
        container,
        hop_instance_string=hop_instance_string,
        username=username,
        user_id=user_id,
        assigned_port=assigned_port,
        network=legacy_network,
        publish_port=legacy_publish_port,
        readiness_check=readiness_check,
        migration_guard=migration_guard,
    )


def workspace_runtime_shape(container, fallback_network, fallback_publish_port):
    """Recover a legacy workspace's network and port-publication shape."""
    # Docker's list response does not include HostConfig.PortBindings. Reload
    # the legacy container before deriving its runtime shape so a replacement
    # preserves the reverse-proxy port mapping used by checkout workspaces.
    container.reload()
    labels = container.labels or {}
    network = labels.get(HOP_WORKSPACE_NETWORK_LABEL)
    publish_label = labels.get(HOP_WORKSPACE_PUBLISH_PORT_LABEL)
    attrs = getattr(container, "attrs", None)
    if not isinstance(attrs, dict):
        attrs = {}
    if not network:
        networks = attrs.get("NetworkSettings", {}).get("Networks", {})
        if networks:
            network = next(iter(networks))
    if publish_label is None and attrs:
        bindings = attrs.get("HostConfig", {}).get("PortBindings", {})
        publish_port = bool(bindings.get("8080/tcp"))
    elif publish_label is not None:
        publish_port = publish_label.lower() == "true"
    else:
        publish_port = fallback_publish_port
    return network or fallback_network, publish_port


def _archive_bytes(container, path):
    stream, _ = container.get_archive(path)
    return b"".join(stream)


def _checkpoint_member_is_safe(name):
    """Only persist user work; never carry Hop metadata or credentials.

    project-config.json is generated by run_one_time_setup and carries the
    user's saved-connection logins as project variables
    (connection/hop_workspace.py), so it is regenerated, never checkpointed.
    """
    clean = posixpath.normpath(name).lstrip("/")
    parts = clean.split("/")
    return (
        clean not in ("", ".", "project-config.json")
        and ".." not in parts
        and parts[0] not in {"metadata", "external_files"}
    )


def _append_checkpoint_path(destination, source, path):
    """Copy regular files from a Docker archive into a safe, rooted tar."""
    source_archive = tarfile.open(fileobj=io.BytesIO(source), mode="r:")
    try:
        root = path.lstrip("/")
        root_basename = posixpath.basename(root)
        for member in source_archive.getmembers():
            name = posixpath.normpath(member.name).lstrip("/")
            if name == root:
                relative = ""
            elif name.startswith(f"{root}/"):
                relative = name[len(root) + 1 :]
            elif name == root_basename:
                relative = ""
            elif name.startswith(f"{root_basename}/"):
                relative = name[len(root_basename) + 1 :]
            else:
                continue
            if not _checkpoint_member_is_safe(relative) or not (member.isdir() or member.isreg()):
                continue
            output_name = posixpath.join(root, relative)
            copied = tarfile.TarInfo(output_name)
            copied.mode = member.mode
            copied.mtime = member.mtime
            _own_by_runtime_user(copied)
            if member.isdir():
                copied.type = tarfile.DIRTYPE
                destination.addfile(copied)
            else:
                payload = source_archive.extractfile(member)
                if payload is None:
                    continue
                copied.size = member.size
                destination.addfile(copied, payload)
    finally:
        source_archive.close()


def checkpoint_workspace(container, user_id, storage_client=None):
    """Persist user workspace files to MinIO before legacy replacement.

    This is intentionally not a remote save-all: unsaved RAP editor state has
    no non-interactive persistence API. The UI requires the user to save first.
    """
    if storage_client is None:
        from utils.minio import client as storage_client

    archive_buffer = io.BytesIO()
    with tarfile.open(fileobj=archive_buffer, mode="w") as checkpoint:
        _append_checkpoint_path(checkpoint, _archive_bytes(container, HOP_PROJECT_PATH), HOP_PROJECT_PATH)
        _append_checkpoint_path(checkpoint, _archive_bytes(container, HOP_AUDIT_PATH), HOP_AUDIT_PATH)
    archive = archive_buffer.getvalue()
    checksum = hashlib.sha256(archive).hexdigest()
    checkpoint_id = str(uuid.uuid4())
    prefix = f"{WORKSPACE_CHECKPOINT_PREFIX}/{user_id}/{checkpoint_id}"
    archive_key = f"{prefix}/workspace.tar"
    manifest_key = f"{prefix}/manifest.json"
    manifest = {
        "archive_key": archive_key,
        "sha256": checksum,
        "size": len(archive),
        "generation": HOP_WORKSPACE_GENERATION,
        "created_at": int(time.time()),
    }
    storage_client.put_object(
        WORKSPACE_CHECKPOINT_BUCKET,
        archive_key,
        io.BytesIO(archive),
        len(archive),
        content_type="application/x-tar",
    )
    stored = storage_client.stat_object(WORKSPACE_CHECKPOINT_BUCKET, archive_key)
    if getattr(stored, "size", None) != len(archive):
        raise RuntimeError("Hop workspace checkpoint verification failed")
    manifest_bytes = json.dumps(manifest, sort_keys=True).encode("utf-8")
    storage_client.put_object(
        WORKSPACE_CHECKPOINT_BUCKET,
        manifest_key,
        io.BytesIO(manifest_bytes),
        len(manifest_bytes),
        content_type="application/json",
    )
    logger.info("checkpointed persisted Hop workspace %s for user %s", container.name, user_id)
    return manifest


def _reown_archive(archive):
    """Rewrite a checkpoint archive so its entries belong to the runtime user.

    Checkpoints written while the workspace still ran as root carry uid/gid 0.
    Restoring one verbatim succeeds, and then Hop cannot write its own project
    and audit files, so the breakage surfaces later as a failing pipeline
    instead of at restore. Normalising on the way in keeps old checkpoints
    usable across the upgrade.
    """
    source = io.BytesIO(archive)
    target = io.BytesIO()
    with tarfile.open(fileobj=source, mode="r:") as original:
        with tarfile.open(fileobj=target, mode="w") as rewritten:
            for member in original.getmembers():
                payload = original.extractfile(member) if member.isreg() else None
                rewritten.addfile(_own_by_runtime_user(member), payload)
    return target.getvalue()


def restore_workspace_checkpoint(container, checkpoint, storage_client=None):
    """Verify and restore a checkpoint into the freshly configured workspace."""
    if storage_client is None:
        from utils.minio import client as storage_client
    archive = _read_minio_object(storage_client, WORKSPACE_CHECKPOINT_BUCKET, checkpoint["archive_key"])
    if hashlib.sha256(archive).hexdigest() != checkpoint["sha256"]:
        raise RuntimeError("Hop workspace checkpoint checksum does not match")
    # After the integrity check, so the checksum still covers what was stored.
    archive = _reown_archive(archive)
    if not container.put_archive("/", archive):
        raise RuntimeError("Could not restore Hop workspace checkpoint")


def wait_for_workspace_ready(container, readiness_check, migration_guard=None):
    """Wait for the replacement before deleting the rollback container."""
    if readiness_check is None:
        return
    timeout = int(os.getenv("HOP_MIGRATION_READY_TIMEOUT_SECONDS", "120"))
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if migration_guard is not None:
            migration_guard()
        if readiness_check(container):
            return
        time.sleep(2)
    raise RuntimeError("Replacement Hop workspace did not become ready before timeout")


def migrate_legacy_workspace(
    client,
    legacy,
    *,
    hop_instance_string,
    username,
    user_id,
    assigned_port,
    network,
    publish_port,
    readiness_check=None,
    migration_guard=None,
):
    """Checkpoint, replace and verify a legacy workspace with rollback."""
    if migration_guard is not None:
        migration_guard()
    checkpoint = checkpoint_workspace(legacy, user_id)
    original_name = legacy.name
    rollback_name = f"{original_name}-rollback-{uuid.uuid4().hex[:8]}"
    replacement = None
    renamed = False
    try:
        if migration_guard is not None:
            migration_guard()
        if legacy.status == "running":
            legacy.stop()
        legacy.rename(rollback_name)
        renamed = True
        if migration_guard is not None:
            migration_guard()
        replacement = create_container(
            client,
            hop_instance_string=hop_instance_string,
            username=username,
            user_id=user_id,
            assigned_port=assigned_port,
            network=network,
            publish_port=publish_port,
        )
        if migration_guard is not None:
            migration_guard()
        run_one_time_setup(replacement, username, user_id)
        if migration_guard is not None:
            migration_guard()
        restore_workspace_checkpoint(replacement, checkpoint)
        if migration_guard is None:
            wait_for_workspace_ready(replacement, readiness_check)
        else:
            wait_for_workspace_ready(replacement, readiness_check, migration_guard)
        if migration_guard is not None:
            migration_guard()
        legacy.remove(force=False)
        logger.info("migrated Hop workspace %s to %s", original_name, replacement.name)
        return replacement, True, True
    except Exception as error:
        logger.exception("legacy Hop workspace migration failed; rolling back %s", original_name)
        if replacement is not None:
            try:
                stop_container(replacement, remove=True, force=True, timeout=0)
            except Exception:
                logger.exception("could not remove failed Hop workspace replacement")
        name_restored = not renamed
        if renamed:
            try:
                legacy.rename(original_name)
                name_restored = True
            except Exception:
                logger.exception("could not restore legacy Hop workspace name")
        legacy_restarted = False
        try:
            legacy.start()
            legacy_restarted = True
        except Exception:
            logger.exception("could not restart legacy Hop workspace")
        raise WorkspaceMigrationFailed(name_restored and legacy_restarted) from error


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


def _own_by_runtime_user(entry):
    """Record the workspace image's runtime user on a tar entry.

    Without this the entry carries uid/gid 0, and in a container that runs as
    "hop" every injected file is root-owned, so Hop cannot write its own
    project or audit directory.
    """
    entry.uid = HOP_CONTAINER_UID
    entry.gid = HOP_CONTAINER_GID
    entry.uname = HOP_CONTAINER_USER
    entry.gname = HOP_CONTAINER_USER
    return entry


def _put_bytes(container, destination, filename, content):
    """Copy one in-memory file into a container using Docker's archive API."""
    archive_buffer = io.BytesIO()
    with tarfile.open(fileobj=archive_buffer, mode="w") as archive:
        archive_entry = tarfile.TarInfo(filename)
        archive_entry.size = len(content)
        archive_entry.mode = 0o644
        _own_by_runtime_user(archive_entry)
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

    prefix = external_files_prefix(user_id)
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


def write_saved_connections(container, user_id):
    """Put the user's saved-connection logins into the workspace (connection/hop_workspace.py).

    Never fails a workspace start: without them the editor still works, only
    runs of pipelines built from a saved connection need the login typed in.
    """
    try:
        from connection.hop_workspace import write_connection_variables

        written = write_connection_variables(container, user_id)
        logger.info("hop setup: %d saved-connection variable(s) written to the workspace", written)
    except Exception:
        logger.warning("hop setup: writing saved-connection variables into the workspace failed", exc_info=True)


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
    container.exec_run("mkdir -p /usr/local/tomcat/webapps/ROOT/audit/hop-gui")

    explorer_state = {"nameStateMap": {"panel-visible": {"name": "panel-visible", "stateMap": {"visible": False}}}}
    explorer_state_content = json.dumps(explorer_state, indent=2)
    container.exec_run(
        "bash -c 'cat > /usr/local/tomcat/webapps/ROOT/audit/hop-gui/"
        "explorer-perspective-state-state.json "
        f'<< "EOF"\n{explorer_state_content}\nEOF\''
    )

    project_config = {
        "metadataBaseFolder": "${PROJECT_HOME}/metadata",
        "unitTestsBasePath": "${PROJECT_HOME}",
        "dataSetsCsvFolder": "${PROJECT_HOME}/datasets",
        "enforcingExecutionInHome": True,
        "parentProjectName": "",
        "config": {
            "variables": [
                {
                    "name": "EXTERNAL_FILES",
                    "value": HOP_EXTERNAL_FILES_PATH,
                    "description": "Files uploaded through SpeedyMesh",
                }
            ]
        },
    }
    project_config_content = json.dumps(project_config, indent=2)
    container.exec_run(
        f"bash -c 'cat > {HOP_PROJECT_PATH}/project-config.json << \"EOF\"\n{project_config_content}\nEOF'"
    )

    try:
        copied = sync_external_files(container, user_id)
        logger.info("hop setup: %d external file(s) synced from MinIO", copied)
    except Exception:
        logger.warning("hop setup: external files sync from MinIO failed", exc_info=True)

    container.restart()

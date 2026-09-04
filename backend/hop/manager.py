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
import tarfile

import docker

from .env_contract import DEFAULT_WORKSPACE_IMAGE

logger = logging.getLogger(__name__)

# --- labels, naming & shared redis keys ------------------------------------
# Centralised so the login, checkout and reaper paths can never drift on a
# literal string. The values are unchanged from the previous inline usage.
HOP_INSTANCE_LABEL = "hop_instance"
HOP_INSTANCE_PREFIX = "hop_instance_of_"
QUEUE_NAME = "hop_waiting_queue"
ALLOC_LOCK = "hop_alloc_lock"
PORT_BASE = 61000
HOP_WEBAPP_LIB = "/usr/local/tomcat/webapps/ROOT/WEB-INF/lib"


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
    return os.getenv("HOP_INSTANCE_IMAGE") or os.getenv("HOP_IMAGE") or DEFAULT_WORKSPACE_IMAGE


def get_mem_limit():
    return os.getenv("HOP_MEM_LIMIT", "3.8g")


def get_jvm_opts():
    return os.getenv("HOP_JVM_OPTS", "-Xms1g -Xmx3g -XX:MaxMetaspaceSize=200m -XX:+UseG1GC")


def get_nb_instances():
    return int(os.getenv("NB_HOP_INSTANCES", "2"))


def get_project_name():
    # Instance namespace used to label Hop workspaces (SPEED-948).
    # This is independent of DOCKER_PROJECT_NAME, which identifies the
    # deployment type rather than the individual instance.
    return os.getenv("PROJECT_NAME", "speedymesh")


def get_commons_net_jar():
    return os.getenv("HOP_COMMONS_NET_JAR", "/hop/libs/commons-net-3.11.1.jar")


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
    """MinIO credentials shared by the container env and the FTP setup, and by
    callers that fail closed before starting a container.

    Returns a dict or None when any of the three values is missing (callers
    fail closed on None rather than starting a half-configured container).
    """
    access_key = os.getenv("MINIO_ACCESS_KEY")
    secret_key = os.getenv("MINIO_SECRET_KEY")
    host = os.getenv("MINIO_HOST")
    if not all([access_key, secret_key, host]):
        return None
    return {"access_key": access_key, "secret_key": secret_key, "host": host}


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
            "MINIO_HOST": minio["host"] if minio else None,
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
            # SPEED-948: label the owning instance explicitly because containers
            # created through the Docker SDK receive no Compose project identity.
            "project": get_project_name(),
        },
    )


def start_container(container):
    """Start a stopped workspace container."""
    container.start()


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


def run_one_time_setup(container, username, user_id):
    """One-time setup for a freshly CREATED container: the FTP jar, the Hop
    project skeleton, and the per-user external-files sync from MinIO.

    Only called right after :func:`create_container` (never for a restarted
    container). This is the block that used to be copied verbatim in both the
    login and queue-consumer paths.
    """
    minio = minio_env()

    jar_path = get_commons_net_jar()
    try:
        with open(jar_path, "rb") as jar_file:
            jar_content = jar_file.read()
    except OSError as exc:
        raise RuntimeError(f"Bundled Hop FTP library is unavailable: {jar_path}") from exc
    if not jar_content:
        raise RuntimeError(f"Bundled Hop FTP library is empty: {jar_path}")

    archive_buffer = io.BytesIO()
    jar_name = os.path.basename(jar_path)
    with tarfile.open(fileobj=archive_buffer, mode="w") as archive:
        archive_entry = tarfile.TarInfo(jar_name)
        archive_entry.size = len(jar_content)
        archive_entry.mode = 0o644
        archive.addfile(archive_entry, io.BytesIO(jar_content))
    if not container.put_archive(HOP_WEBAPP_LIB, archive_buffer.getvalue()):
        raise RuntimeError("Bundled Hop FTP library could not be installed")
    logger.info("hop setup: bundled FTP library installed")

    project_path = "/usr/local/tomcat/webapps/ROOT/config/projects/default"
    container.exec_run(f"mkdir -p {project_path}")

    hop_projects_json = {
        "projects": [
            {
                "name": "default",
                "description": f"User-specific Hop project for {username}",
                "filename": project_path,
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

    external_files_path = f"{project_path}/external_files"
    container.exec_run(f"mkdir -p {external_files_path}")
    if minio:
        ftp_cmd = (
            f"cd {external_files_path} && wget -r -nd "
            f'"ftp://{minio["access_key"]}:{minio["secret_key"]}@{minio["host"]}'
            f'/pipelines/external_files/{user_id}/"'
        )
        result = container.exec_run(f"bash -c '{ftp_cmd}'")
        if result.exit_code != 0:
            logger.warning("hop setup: external files sync failed: %s", result.output.decode())
        else:
            logger.info("hop setup: external files synced")

    container.restart()

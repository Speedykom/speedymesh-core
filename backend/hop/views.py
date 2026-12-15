import json
import logging
import os
import secrets
import threading
import time
import uuid

import redis
import requests
from bs4 import BeautifulSoup
from django.http import HttpResponse, JsonResponse
from django.utils.datastructures import MultiValueDictKeyError
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from core import settings
from hop import manager
from utils.keycloak_auth import get_user_by_id, get_user_id_by_username, retrieve_current_user_id

from .activity import start_inactivity_cleanup

logger = logging.getLogger(__name__)

# setup Redis client to cache waiting users
redis_client_for_hop = redis.Redis(
    host=os.getenv("REDIS_HOST", "backend_channels"),
    port=int(os.getenv("REDIS_PORT", 6379)),
    username=settings.REDIS_USERNAME,
    password=settings.REDIS_PASSWORD,
    db=0,
    decode_responses=True,
    socket_connect_timeout=5,
    socket_timeout=5,
    retry_on_timeout=True,
)

if not settings.TESTING:
    start_inactivity_cleanup(redis_client_for_hop)


def get_file_by_name(filename: str) -> any:
    """Looks for a file by it name and return the found item"""
    if os.path.isfile(os.path.join(settings.HOP_FILES_DIR, filename)):
        return os.path.join(settings.HOP_FILES_DIR, filename)
    else:
        return False


def get_xml_content(content: str) -> any:
    """Receives a content, open and read it, then convert to xml format an return it"""
    contents = None
    # iterate over the file
    with open(content) as f:
        contents = f.read()
    return BeautifulSoup(contents, "xml")


class GetSingleHopAPIView(APIView):
    """
    Returns a single hop data in xml format
    """

    keycloak_scopes = {
        "GET": "pipeline:read",
        "POST": "pipeline:update",
        "PATCH": "pipeline:update",
        "DELETE": "pipeline:update",
    }

    @swagger_auto_schema(
        operation_summary="Get a HOP pipeline file",
        operation_description="Returns the XML info block of a single HOP pipeline file by filename.",
        tags=["HOP"],
        responses={200: openapi.Response(description="XML content"), 404: "File not found"},
    )
    def get(self, request, filename: str):
        """Returns a single file"""
        result = get_file_by_name(filename)
        if result:
            bs_content = get_xml_content(result)
            bs_data = bs_content.find("info")
            return HttpResponse(bs_data.prettify(), content_type="text/xml")
        else:
            return Response(
                {"status": "error", "message": "No match found! No filename match: {}".format(filename)}, status=404
            )

    @swagger_auto_schema(
        operation_summary="Add a tag to a HOP pipeline file",
        operation_description="Adds a new XML tag to the info block of a HOP pipeline file.",
        tags=["HOP"],
        responses={200: openapi.Response(description="Updated XML content"), 404: "File not found"},
    )
    def post(self, request, filename):
        """Receive a request and add a new tag"""
        result = get_file_by_name(filename)
        if result:
            bs_content = get_xml_content(result)
            # find the info tag content
            bsc_data = bs_content.find("info")

            # iterate over the request dict, find the xml tag and update it content
            for key, value in request.data.items():
                bs_data = bs_content.new_tag(key)
                bs_data.string = value
                bsc_data.append(bs_data)  # append the new tag to the tree

            # find the info tag content and return as the response
            bsc_data = bs_content.find("info")
            return HttpResponse(bsc_data.prettify(), content_type="text/xml")
        else:
            return Response(
                {"status": "error", "message": "No match found! No filename match: {}".format(filename)}, status=404
            )

    @swagger_auto_schema(
        operation_summary="Update a tag in a HOP pipeline file",
        operation_description="Updates an existing XML tag in a HOP pipeline file.",
        tags=["HOP"],
        responses={200: openapi.Response(description="Updated XML content"), 404: "File not found"},
    )
    def patch(self, request, filename):
        """Receive a request and update the file based on the request given"""
        result = get_file_by_name(filename)
        if result:
            bs_content = get_xml_content(result)

            # iterate over the request dict, find the xml tag and update it content
            for key, value in request.data.items():
                bs_data = bs_content.find(key)
                bs_data.string = value

            with open(filename, "w") as f:
                # convert the files to a string and write to the file
                contents = "".join(str(item) for item in bs_content.contents)
                f.write(contents)

            # find the info tag content and return as the response
            bsc_data = bs_content.find("info")
            return HttpResponse(bsc_data.prettify(), content_type="text/xml")
        else:
            return Response(
                {"status": "error", "message": "No match found! No filename match: {}".format(filename)}, status=404
            )

    @swagger_auto_schema(
        operation_summary="Delete tags from a HOP pipeline file",
        operation_description="Removes specified XML tags from a HOP pipeline file.",
        tags=["HOP"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            properties={
                "tags": openapi.Schema(type=openapi.TYPE_ARRAY, items=openapi.Schema(type=openapi.TYPE_STRING))
            },
        ),
        responses={200: openapi.Response(description="Updated XML content"), 404: "File not found"},
    )
    def delete(self, request, filename):
        """Receive a request and delete a tag (s) based on the request given"""
        result = get_file_by_name(filename)
        if result:
            bs_content = get_xml_content(result)

            # iterate over the request list
            for item in request.data["tags"]:
                tag = bs_content.find(item)  # find the xml tag
                tag.decompose()  # remove the tag from the tree

            # find the info tag content and return as the response
            bsc_data = bs_content.find("info")
            return HttpResponse(bsc_data.prettify(), content_type="text/xml")
        else:
            return Response(
                {"status": "error", "message": "No match found! No filename match: {}".format(filename)}, status=404
            )


class NewHopAPIView(APIView):
    parser_classes = (MultiPartParser,)
    keycloak_scopes = {
        "POST": "pipeline:add",
    }

    def validate_file_extension(self, value):
        """Receives a file and validate it extension"""
        ext = os.path.splitext(value.name)[1].lower()
        valid_extensions = [".hpl"]
        if ext not in valid_extensions:
            return "File type not supported! Please upload a .hpl file."

    @swagger_auto_schema(
        operation_summary="Upload a new HOP pipeline file",
        operation_description="Uploads a .hpl HOP pipeline file to the server.",
        tags=["HOP"],
        responses={
            200: "File uploaded successfully",
            409: "File already exists",
            500: "Invalid file type or missing file",
        },
    )
    def post(self, request):
        """Receives a request to upload a file and sends it to filesystem for now. Later the file will be uploaded to minio server."""
        try:
            file_obj = request.data["file"]
            filename = request.data["filename"]
            extensionError = self.validate_file_extension(file_obj)

            # validate the file extension
            if extensionError:
                return Response({"status": "error", "message": extensionError}, status=500)

            # check that a filename is passed
            if len(filename) != 0:
                # check if the filename does exist and throw error otherwise; save the file as the name passed
                if get_file_by_name(filename):
                    return Response({"status": "error", "message": "{} already exists".format(filename)}, status=409)
                else:
                    # replace the file storage from filestorage to minio
                    # upload_file_to_minio("hop-bucket", file_obj)
                    return Response({"status": "success", "message": "template file uploaded successfully"}, status=200)
            else:
                # check if the filename does exist and throw error otherwise; save the file as it is
                if get_file_by_name(file_obj.name):
                    return Response(
                        {"status": "error", "message": "{} already exists".format(file_obj.name)}, status=409
                    )
                else:
                    # replace the file storage from filestorage to minio
                    # upload_file_to_minio("hop-bucket", file_obj)
                    return Response({"status": "success", "message": "template file uploaded successfully"}, status=200)
        except MultiValueDictKeyError:
            return Response({"status": "error", "message": "Please provide a file to upload"}, status=500)


def provision_hop_instance(username, user_id):
    """Start (or create) the per-user Hop container.

    This is the provisioning work the login endpoint used to do inline
    (moved here for SPEED-648 so it can also run lazily on first Playground
    use). Behaviour is unchanged: capacity is guarded by NB_HOP_INSTANCES,
    a full house puts the user on the redis waiting queue, and a fresh
    container gets its one-time setup (project config and external-files sync
    from MinIO).

    Returns None on success, or a JsonResponse the caller should return.
    """
    nb_instances = manager.get_nb_instances()
    redis_queue_name = manager.QUEUE_NAME

    if manager.minio_env() is None:
        logger.error("Missing MinIO environment variables")
        return JsonResponse({"result": "Missing MinIO credentials"}, status=500)

    client = manager.get_client()

    # Ensure the checkout network exists before a queued workspace needs it.
    manager.ensure_network(client, manager.get_checkout_network())

    hop_instance_string = manager.hop_instance_label(username)
    container = None
    is_new_container = False
    setup_complete = False
    claimed_from_queue = False
    try:
        # ---- allocation critical section --------------------------------
        # serialize scan -> capacity check -> port choice -> create/start
        # across ALL users: without this, two concurrent starts both see the
        # same free port and one dies on a docker name clash instead of
        # being queued. the slow one-time setup runs outside the lock.
        allocator_acquired = False
        allocator_token = f"login:{username}:{uuid.uuid4().hex}"
        for _ in range(60):  # wait up to ~30s for the allocator
            if redis_client_for_hop.set(manager.ALLOC_LOCK, allocator_token, nx=True, ex=ALLOC_LOCK_TTL):
                allocator_acquired = True
                break
            time.sleep(0.5)
        if not allocator_acquired:
            return JsonResponse(
                {"status": "error", "message": "Workspace allocator is busy. Please retry shortly."},
                status=503,
            )

        allocator_lease = None
        try:
            allocator_lease = _AllocatorLease(manager.ALLOC_LOCK, allocator_token)
            allocator_lease.start()
            hop_instance_used_ports = set()
            number_of_running_hop_instances = 0
            existing_container = None
            assigned_port = None

            project = manager.get_project_name()
            all_containers = manager.list_hop_containers(client, all_projects=True)

            for cont in all_containers:
                cont_labels = cont.labels

                # reserve ports from every container (running or stopped), in every
                # deployment on this daemon: hop{port} names and ports are host-wide
                if "assigned_port" in cont_labels:
                    hop_instance_used_ports.add(cont_labels["assigned_port"])

                # capacity and ownership are this deployment's own
                if manager.container_project(cont) != project:
                    continue

                if cont.status == "running":
                    number_of_running_hop_instances += 1

                if cont_labels.get("hop_instance") == hop_instance_string:
                    existing_container = cont

            MAX_RUNNING_INSTANCES = nb_instances
            current_queue = redis_client_for_hop.lrange(redis_queue_name, 0, -1)

            # capacity rule: only an ALREADY RUNNING container of this user is
            # exempt. a stopped container still needs a free running slot. a
            # queued user waits for the queue consumer unless they are already
            # next in line and a slot is free (see below), which is the one case
            # where serving them here jumps nobody.
            already_running = existing_container is not None and existing_container.status == "running"
            if not already_running:
                if number_of_running_hop_instances >= MAX_RUNNING_INSTANCES:
                    # full house: wait. only enqueue once, a user who is already
                    # waiting must not get a second entry.
                    if hop_instance_string not in current_queue:
                        redis_client_for_hop.lpush(redis_queue_name, hop_instance_string)
                    return JsonResponse(
                        {
                            "status": "error",
                            "message": "No Hop instance slot is currently available. You are in the waiting queue.",
                        },
                        status=503,
                    )
                if hop_instance_string in current_queue:
                    # A slot IS free and this user is already queued. Serving
                    # them here is only correct if the queue would serve them
                    # next anyway: entries go in with lpush (head) and come out
                    # with rpop (tail), so the tail is next in line. Claiming
                    # that position is exactly what the drain would do, so it
                    # jumps nobody. Anyone further back keeps waiting.
                    #
                    # Refusing the user who IS next would lock them out for good
                    # (SPEED-854): the only drain is the authenticated checkout
                    # poll, and they cannot reach it while login is what fails.
                    if current_queue[-1] != hop_instance_string:
                        return JsonResponse(
                            {
                                "status": "error",
                                "message": "No Hop instance slot is currently available. You are in the waiting queue.",
                            },
                            status=503,
                        )
                    # Drop the entry only once the workspace really exists (see
                    # below), so any failure before that leaves the position intact.
                    claimed_from_queue = True

            for i in range(manager.PORT_SLOTS):
                potential_port = str(manager.PORT_BASE + i)
                if potential_port not in hop_instance_used_ports:
                    assigned_port = potential_port
                    break

            if existing_container:
                container, is_new_container, setup_complete = manager.ensure_current_container(
                    client,
                    existing_container,
                    hop_instance_string=hop_instance_string,
                    username=username,
                    user_id=user_id,
                    network=manager.get_login_network(),
                    publish_port=False,
                    readiness_check=workspace_answers,
                    migration_guard=allocator_lease.raise_if_lost,
                )
                if is_new_container:
                    logger.info("recreated legacy container with hop_instance %s", hop_instance_string)
                elif container.status == "running":
                    logger.info("container %s is already running", container.name)
            else:
                # container doesn't exist => create a new one
                logger.info("creating new container with hop_instance %s", hop_instance_string)
                is_new_container = True

                # no free port means every Hop slot is taken; refuse rather than
                # fall through with an unassigned port and create a broken hopNone container
                if assigned_port is None:
                    logger.error(
                        "No free Hop port available for user %s - all instance slots are allocated. "
                        "Ensure free ports exist or remove any unused/stopped Hop instances.",
                        username,
                    )
                    return JsonResponse(
                        {
                            "status": "error",
                            "message": "No Hop instance slot is currently available. Please retry shortly.",
                        },
                        status=503,
                    )

                # final safety net: a container named hop{port} could exist without
                # the hop_instance label (manual creation, legacy state), invisible to
                # the scan above. Surface a clear error rather than a raw docker 409.
                name = manager.container_name(assigned_port)
                stale = manager.get_container_by_name(client, name)
                if stale is not None:
                    return JsonResponse(
                        {
                            "status": "error",
                            "message": f"Container name {name} is already in use (id={stale.id[:12]}, status={stale.status}) but is not tracked by a hop_instance label. Remove it manually and retry.",
                        },
                        status=409,
                    )

                container = manager.create_container(
                    client,
                    hop_instance_string=hop_instance_string,
                    username=username,
                    user_id=user_id,
                    assigned_port=assigned_port,
                    network=manager.get_login_network(),
                    publish_port=False,
                )
                setup_complete = False

            # The workspace now exists (started or created), so the user no
            # longer belongs in the waiting queue. Removing the entry here
            # rather than before provisioning means every failure path above
            # leaves their position intact instead of silently dropping them.
            if claimed_from_queue:
                try:
                    redis_client_for_hop.lrem(redis_queue_name, 0, hop_instance_string)
                except Exception:
                    # The workspace is already up. Failing to tidy the queue must
                    # not abort the login, which would leave a running container
                    # holding a slot while the user gets no credentials. A left
                    # over entry is harmless now: the guard above serves this
                    # same user again while they are next in line.
                    logger.warning(
                        "could not clear the waiting-queue entry for %s; the workspace is running",
                        username,
                        exc_info=True,
                    )
        finally:
            if allocator_lease is not None:
                allocator_lease.stop()
            if allocator_acquired:
                _release_lock_if_owned(manager.ALLOC_LOCK, allocator_token)

        # one-time setup for freshly created containers runs outside the
        # allocator lock; the container already reserves its name and port.
        if is_new_container and not setup_complete:
            manager.run_one_time_setup(container, username, user_id)
        # Every start, not only the first: connections change between sessions.
        manager.write_saved_connections(container, user_id)

    except manager.WorkspaceMigrationRequired:
        # The old workspace stays up so its owner can save unsaved Hop RAP
        # editor state.  Filesystem checkpointing alone cannot safely capture
        # that browser/session state.
        write_workspace_state(
            username,
            "migration_required",
            "Save all open work in Hop, then select Upgrade workspace.",
        )
        return None
    except Exception as e:
        if is_new_container and container is not None:
            try:
                manager.stop_container(container, remove=True, force=True, timeout=0)
            except Exception:
                logger.exception("Failed to remove incomplete Hop instance for user %s", username)
        logger.exception("Hop instance setup failed for user %s", username)
        reason, classified = manager.classify_provisioning_error(e)
        body = {"status": "error", "message": classified or str(e), "error_type": type(e).__name__}
        if reason:
            body["reason"] = reason
        return JsonResponse(body, status=500)

    return None


# ---------------------------------------------------------------------------
# workspace state (SPEED-654): explicit lifecycle reporting + async start
#
# The Playground endpoint never blocks and never lets the frontend guess:
# it reports one of none | starting | queued | running | error. Transient
# states live in redis (shared across workers); "running" is always derived
# from docker plus an HTTP probe, so a container that is up but whose Tomcat
# is still booting is honestly reported as "starting".
# ---------------------------------------------------------------------------

WS_STATE_TTL = 1200  # seconds; a stale "starting"/"error" state expires on its own
HOP_PROXY_SESSION_TTL = 300
HOP_PROXY_SESSION_COOKIE = "hop_proxy_session"
ALLOC_LOCK_TTL = 60
ALLOC_LOCK_REFRESH_INTERVAL = 20

_REFRESH_LOCK_IF_OWNED = """
if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('expire', KEYS[1], ARGV[2])
end
return 0
"""
_RELEASE_LOCK_IF_OWNED = """
if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('del', KEYS[1])
end
return 0
"""


def _ws_state_key(username):
    return f"hop_ws_state_{username}"


def _ws_lock_key(username):
    return f"hop_ws_lock_{username}"


def _hop_proxy_session_key(token):
    return f"hop_proxy_session_token_{token}"


def _hop_proxy_session_owner_key(username):
    return f"hop_proxy_session_owner_{username}"


def issue_hop_proxy_session(username, assigned_port):
    """Create one short-lived, server-side session for a workspace owner."""
    token = secrets.token_urlsafe(32)
    owner_key = _hop_proxy_session_owner_key(username)
    previous_token = redis_client_for_hop.get(owner_key)
    if previous_token:
        redis_client_for_hop.delete(_hop_proxy_session_key(previous_token))
    redis_client_for_hop.set(
        _hop_proxy_session_key(token),
        json.dumps({"username": username, "assigned_port": int(assigned_port)}),
        ex=HOP_PROXY_SESSION_TTL,
    )
    redis_client_for_hop.set(owner_key, token, ex=HOP_PROXY_SESSION_TTL)
    return token


def read_hop_proxy_session(token):
    """Return the server-side identity bound to an opaque proxy cookie."""
    if not token:
        return None
    raw = redis_client_for_hop.get(_hop_proxy_session_key(token))
    if not raw:
        return None
    try:
        session = json.loads(raw)
        if not isinstance(session.get("username"), str) or not isinstance(session.get("assigned_port"), int):
            return None
        return session
    except (TypeError, ValueError):
        return None


def clear_hop_proxy_session(username):
    """Invalidate the current proxy cookie for a workspace, if one exists."""
    owner_key = _hop_proxy_session_owner_key(username)
    token = redis_client_for_hop.get(owner_key)
    redis_client_for_hop.delete(owner_key)
    if token:
        redis_client_for_hop.delete(_hop_proxy_session_key(token))


def migration_lock_is_active(username):
    """Whether a workspace migration owns the durable per-user lock.

    The lock is claimed before the migration view can persist its richer
    workspace state. It is therefore the authoritative guard during that
    short interval: serving a legacy editor URL then would allow a reload to
    write after the migration checkpoint.
    """
    return redis_client_for_hop.get(_ws_lock_key(username)) == "migration"


def _refresh_lock_if_owned(key, token, ttl):
    """Extend a Redis lock only when this request still owns it."""
    return bool(redis_client_for_hop.eval(_REFRESH_LOCK_IF_OWNED, 1, key, token, ttl))


def _release_lock_if_owned(key, token):
    """Release a Redis lock without deleting a newer holder's lease."""
    return bool(redis_client_for_hop.eval(_RELEASE_LOCK_IF_OWNED, 1, key, token))


class _AllocatorLease:
    """Renew an allocator lease and expose loss of ownership to its caller."""

    def __init__(self, key, token, ttl=ALLOC_LOCK_TTL, interval=ALLOC_LOCK_REFRESH_INTERVAL):
        self.key = key
        self.token = token
        self.ttl = ttl
        self.interval = interval
        self._stop = threading.Event()
        self._ownership_lost = threading.Event()
        self._thread = None
        self._started = False

    def start(self):
        self._thread = threading.Thread(target=self._renew, daemon=True)
        self._thread.start()
        self._started = True

    def _renew(self):
        while not self._stop.wait(self.interval):
            try:
                if not _refresh_lock_if_owned(self.key, self.token, self.ttl):
                    logger.error("lost ownership of Hop allocator lock")
                    self._ownership_lost.set()
                    return
            except Exception:
                logger.exception("could not renew Hop allocator lock")
                self._ownership_lost.set()
                return

    def raise_if_lost(self):
        if self._ownership_lost.is_set():
            raise RuntimeError("Lost Hop allocator lock; workspace migration was rolled back safely.")

    def stop(self):
        self._stop.set()
        if self._started and self._thread is not None:
            self._thread.join(timeout=self.interval + 1)
            if self._thread.is_alive():
                logger.error("Hop allocator lease thread did not stop before the join timeout")


def read_workspace_state(username):
    """The transient state stored by the async starter, or None."""
    raw = redis_client_for_hop.get(_ws_state_key(username))
    if not raw:
        return None
    try:
        return json.loads(raw)
    except (TypeError, ValueError):
        return None


def write_workspace_state(username, state, message="", reason=None):
    payload = {"state": state, "since": int(time.time()), "message": message}
    if reason:
        # a classified cause (hop.manager.classify_provisioning_error) that the
        # upload endpoints and the status endpoint can act on
        payload["reason"] = reason
    redis_client_for_hop.set(_ws_state_key(username), json.dumps(payload), ex=WS_STATE_TTL)
    return payload


def clear_workspace_state(username):
    redis_client_for_hop.delete(_ws_state_key(username))


def workspace_answers(container):
    """True once the Tomcat inside the container actually serves the Hop UI.

    container.status == "running" only means the process started; during boot
    the web app is not reachable yet and the proxy would show a raw 502/404.
    """
    try:
        # probe "/ui" (no trailing slash): the Hop image serves the UI there and
        # returns 404 for "/ui/", which would keep the workspace stuck "starting".
        probe = requests.get(f"http://{container.name}:8080/ui", timeout=2, allow_redirects=False)
        # only a real, expected response counts as ready. a 404 (webapp not
        # deployed yet) or a 5xx means Hop Web is still coming up — reporting
        # that as "running" would let the frontend mount the raw error page.
        return 200 <= probe.status_code < 400
    except requests.RequestException:
        return False


def get_queue_position(username):
    """1-based position in the waiting queue, or None if not queued."""
    hop_instance_string = manager.hop_instance_label(username)
    try:
        items = redis_client_for_hop.lrange(manager.QUEUE_NAME, 0, -1)
    except Exception:
        return None
    items = [i.decode("utf-8") if isinstance(i, bytes) else i for i in items]
    if hop_instance_string in items:
        # lpush adds at the head, rpop serves from the tail — count from the tail
        return len(items) - items.index(hop_instance_string)
    return None


def _workspace_start_worker(username, user_id):
    """Runs provision_hop_instance in the background and records the outcome."""
    try:
        error = provision_hop_instance(username, user_id)
        if error is not None:
            reason = None
            try:
                body = json.loads(error.content)
                message = body.get("message", "provisioning failed")
                reason = body.get("reason")
            except (TypeError, ValueError, AttributeError):
                message = "provisioning failed"
            # a 503 only means "queued" when the user is ACTUALLY on the waiting
            # queue. provision also returns 503 without queuing (no free port,
            # allocator busy) — treat those as an error so the status endpoint
            # shows the retry screen instead of a poll loop that never resolves.
            if error.status_code == 503 and get_queue_position(username) is not None:
                clear_workspace_state(username)  # queued state is derived live
            else:
                write_workspace_state(username, "error", message, reason=reason)
        else:
            # success: "running" is derived from docker + probe, no state needed
            # A running legacy workspace intentionally reports
            # migration_required rather than being treated as a normal start.
            current_state = read_workspace_state(username)
            if not current_state or current_state.get("state") != "migration_required":
                clear_workspace_state(username)
    except Exception as e:
        logger.exception("workspace start failed for %s", username)
        reason, classified = manager.classify_provisioning_error(e)
        write_workspace_state(username, "error", classified or str(e), reason=reason)
    finally:
        redis_client_for_hop.delete(_ws_lock_key(username))


def start_workspace_async(username, user_id):
    """Kick provisioning off in the background — at most one start per user."""
    if not redis_client_for_hop.set(_ws_lock_key(username), "1", nx=True, ex=WS_STATE_TTL):
        return  # a start is already in flight
    write_workspace_state(username, "starting")
    threading.Thread(target=_workspace_start_worker, args=(username, user_id), daemon=True).start()


class HopProxyAPIView(APIView):
    """Reports the state of the current user's Hop workspace.

    Never blocks and never exposes a half-started instance: the frontend
    mounts the Hop iframe only when the reported state is "running".
    """

    keycloak_scopes = {
        "GET": "pipeline:read",
    }

    @swagger_auto_schema(
        operation_summary="Get HOP workspace state for the current user",
        operation_description=(
            "Returns the workspace lifecycle state (none | starting | queued | "
            "running | error), the queue position when queued, and the web UI "
            "URL once running. In lazy provisioning mode a request while no "
            "workspace exists kicks off provisioning in the background. Pass "
            "?retry=1 to clear an error state and try again."
        ),
        tags=["HOP"],
        responses={200: openapi.Response(description="Workspace state"), 500: "Error"},
    )
    def get(self, request):
        try:
            user_id = retrieve_current_user_id(request)
            user_payload = get_user_by_id(user_id)
            username = user_payload["username"]
            hop_instance_string = manager.hop_instance_label(username)
            lazy_mode = os.getenv("HOP_PROVISIONING", "login").lower() == "lazy"

            client = manager.get_client()
            user_container = manager.find_container(client, hop_instance_string)

            ws_state = read_workspace_state(username)
            migration_locked = migration_lock_is_active(username)
            queue_position = get_queue_position(username)
            retry_requested = request.query_params.get("retry") == "1"

            # An explicit retry can recover an error immediately. A "starting"
            # state is only stale when its start lock has disappeared: deleting
            # a live lock here would let repeated clicks launch two workers.
            # Never delete a migration lock from this recovery path.
            stale_start = (
                ws_state
                and ws_state.get("state") == "starting"
                and redis_client_for_hop.get(_ws_lock_key(username)) != "1"
            )
            if retry_requested and ws_state and (ws_state.get("state") == "error" or stale_start):
                clear_workspace_state(username)
                if redis_client_for_hop.get(_ws_lock_key(username)) == "1":
                    redis_client_for_hop.delete(_ws_lock_key(username))
                ws_state = None

            container_info = None
            state = "none"
            message = ""
            editor_available = False
            since = ws_state.get("since") if ws_state else None

            # Migration state is authoritative over a running legacy
            # container. A reload must not obtain an editable URL while the
            # backend is checkpointing or replacing that workspace.
            if migration_locked or (ws_state and ws_state.get("state") == "migrating"):
                state = "migration_required"
                message = (ws_state or {}).get(
                    "message", "Workspace upgrade is in progress. Editing is temporarily unavailable."
                )
            elif ws_state and ws_state.get("state") == "error":
                # An unconfirmed failure is not safe to expose as editable.
                state = "error"
                message = ws_state.get("message", "")
            elif (
                user_container
                and not manager.workspace_is_current(user_container)
                and user_container.status == "running"
                and user_container.labels.get("assigned_port")
                and workspace_answers(user_container)
            ):
                assigned_port = user_container.labels.get("assigned_port")
                container_info = {
                    "name": user_container.name,
                    "status": user_container.status,
                    "hop_instance": hop_instance_string,
                    "port": int(assigned_port),
                }
                state = "migration_required"
                message = "Save all open work in Hop, then select Upgrade workspace."
                editor_available = True
            elif (
                user_container
                and user_container.status == "running"
                and user_container.labels.get("assigned_port")
                and workspace_answers(user_container)
            ):
                assigned_port = user_container.labels.get("assigned_port")
                container_info = {
                    "name": user_container.name,
                    "status": user_container.status,
                    "hop_instance": hop_instance_string,
                    "port": int(assigned_port),
                }
                state = "running"
                # A current, ready workspace is just as editable as a legacy
                # one. The frontend uses this explicit flag before issuing its
                # HttpOnly iframe session, so leaving the default False would
                # strand a healthy workspace on "Hop instance unavailable".
                editor_available = True
                clear_workspace_state(username)
            elif ws_state and ws_state.get("state") == "starting":
                state = "starting"
            elif queue_position:
                state = "queued"
            elif user_container is not None and user_container.status == "running":
                # container up but Tomcat still booting
                state = "starting"
            # else: state stays "none" (no container, or a stopped one)

            # SPEED-648/654: in lazy mode a workspace that does not exist (or
            # is stopped) is started in the background on first Playground use.
            # An owner-confirmed retry has the same intentional start behavior
            # even when the deployment normally provisions on login; otherwise
            # a stopped/deleted workspace would remain at "none" forever.
            if (lazy_mode or retry_requested) and state == "none":
                start_workspace_async(username, user_id)
                state = "starting"
                since = int(time.time())

            return Response(
                {
                    "status": "success",
                    "user": username,
                    "container": container_info,
                    "hop_web_ui_url": f"/hop/{container_info['port'] - manager.PORT_BASE}/" if container_info else None,
                    "workspace": {
                        "state": state,
                        "queue_position": queue_position,
                        "since": since,
                        "message": message,
                        "editor_available": editor_available,
                    },
                },
                status=200,
            )

        except Exception as e:
            return Response(
                {
                    "status": "error",
                    "message": str(e),
                },
                status=500,
            )


class HopWorkspaceProxySessionAPIView(APIView):
    """Exchange a Keycloak-authenticated SPA request for an iframe cookie."""

    keycloak_scopes = {"POST": "pipeline:read", "DELETE": "pipeline:read"}

    def post(self, request):
        try:
            user_id = retrieve_current_user_id(request)
            username = get_user_by_id(user_id)["username"]
            client = manager.get_client()
            container = manager.find_container(client, manager.hop_instance_label(username))
            workspace_state = read_workspace_state(username)

            if (
                container is None
                or container.status != "running"
                or not container.labels.get("assigned_port")
                or migration_lock_is_active(username)
                or (workspace_state and workspace_state.get("state") in {"migrating", "error"})
                or not workspace_answers(container)
            ):
                return Response(status=403)

            assigned_port = int(container.labels["assigned_port"])
            token = issue_hop_proxy_session(username, assigned_port)
            response = Response(status=204)
            response.set_cookie(
                HOP_PROXY_SESSION_COOKIE,
                token,
                max_age=HOP_PROXY_SESSION_TTL,
                secure=True,
                httponly=True,
                samesite="Lax",
                # Scope to /hop/ rather than a single slot so logout can
                # clear it through the same frontend-origin proxy endpoint.
                # The server-side assigned-port binding remains mandatory.
                path="/hop/",
            )
            return response
        except Exception:
            logger.exception("Unable to issue Hop proxy session")
            return Response(status=503)

    def delete(self, request):
        """Revoke the workspace cookie before the SPA clears its bearer token."""
        try:
            user_id = retrieve_current_user_id(request)
            username = get_user_by_id(user_id)["username"]
            clear_hop_proxy_session(username)
            response = Response(status=204)
            response.delete_cookie(HOP_PROXY_SESSION_COOKIE, path="/hop/", samesite="Lax")
            return response
        except Exception:
            logger.exception("Unable to revoke Hop proxy session")
            return Response(status=503)


class HopWorkspaceProxyAccessAPIView(APIView):
    """Validate a slot-bound iframe session before nginx proxies Hop Web.

    The browser can only obtain this HttpOnly cookie through the authenticated
    session endpoint above. Nginx calls this view through an internal
    ``auth_request`` subrequest for every ``/hop/<slot>/`` request.

    RAP continuously fetches canvas deltas while the editor is open.  This
    endpoint is consequently a hot path: it must only consult the
    short-lived, slot-bound session and the Redis migration revocation state.
    In particular, do not query Docker here.  Listing containers per canvas
    delta serializes the editor behind Docker-daemon RPC and can leave the
    browser's remote canvas partially painted.  Docker readiness is checked
    before issuing the session; migration and logout revoke the session.
    """

    permission_classes = [AllowAny]
    # A RAP editor loads hundreds of protected resources in a short burst, and
    # nginx performs this check once per resource. This route remains protected
    # by the opaque, slot-bound Hop cookie below; applying the anonymous DRF
    # throttle would turn a valid editor load into nginx 500 responses.
    throttle_classes = []

    def get(self, request):
        session = read_hop_proxy_session(request.COOKIES.get(HOP_PROXY_SESSION_COOKIE))
        if session is None:
            return Response(status=401)

        # Set by the nginx location that proxies the request, never parsed from
        # the client URI: dot segments there can name a different slot.
        slot = request.headers.get("X-Hop-Proxy-Slot", "")
        if not (slot.isascii() and slot.isdecimal()) or int(slot) >= manager.PORT_SLOTS:
            return Response(status=403)

        assigned_port = manager.PORT_BASE + int(slot)
        if session["assigned_port"] != assigned_port:
            return Response(status=403)

        workspace_state = read_workspace_state(session["username"])
        if migration_lock_is_active(session["username"]) or (
            workspace_state and workspace_state.get("state") in {"migrating", "error"}
        ):
            return Response(status=403)

        return Response(status=204)


class HopWorkspaceMigrationAPIView(APIView):
    """Explicit owner-confirmed upgrade for a running legacy Hop workspace."""

    keycloak_scopes = {"POST": "pipeline:update"}

    @swagger_auto_schema(
        operation_summary="Upgrade a legacy Hop workspace after saving work",
        operation_description=(
            "Requires confirm_saved=true. The backend checkpoints persisted project files to MinIO, "
            "creates and verifies a replacement, and rolls back to the legacy container on failure."
        ),
        tags=["HOP"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["confirm_saved"],
            properties={"confirm_saved": openapi.Schema(type=openapi.TYPE_BOOLEAN)},
        ),
        responses={
            200: "Workspace upgraded",
            400: "Save confirmation required",
            404: "Workspace not found",
            503: "Workspace allocator busy",
        },
    )
    def post(self, request):
        if request.data.get("confirm_saved") is not True:
            return Response(
                {"status": "error", "message": "Save all open Hop work before confirming the upgrade."},
                status=400,
            )
        try:
            user_id = retrieve_current_user_id(request)
            username = get_user_by_id(user_id)["username"]
            if not redis_client_for_hop.set(_ws_lock_key(username), "migration", nx=True, ex=WS_STATE_TTL):
                return Response(
                    {"status": "error", "message": "Workspace migration is already in progress."}, status=409
                )
            # The lock below is the authoritative per-request revocation, and
            # invalidating the short-lived cookie closes any already-issued
            # iframe session as defence in depth.
            clear_hop_proxy_session(username)
            allocator_acquired = False
            allocator_lock = None
            try:
                # Migration replaces a workspace container, so it must share
                # the allocator critical section with login provisioning and
                # checkout polling. Otherwise they can scan/create alongside
                # the replacement and collide on a container name or port.
                allocator_token = f"migration:{username}:{uuid.uuid4().hex}"
                if not redis_client_for_hop.set(
                    manager.ALLOC_LOCK,
                    allocator_token,
                    nx=True,
                    ex=ALLOC_LOCK_TTL,
                ):
                    return Response(
                        {"status": "error", "message": "Workspace allocator is busy. Please retry shortly."},
                        status=503,
                    )
                allocator_acquired = True
                allocator_lock = _AllocatorLease(manager.ALLOC_LOCK, allocator_token)
                allocator_lock.start()
                client = manager.get_client()
                hop_instance_string = manager.hop_instance_label(username)
                container = manager.find_container(client, hop_instance_string)
                if container is None:
                    return Response({"status": "error", "message": "Hop workspace not found."}, status=404)
                if manager.workspace_is_current(container):
                    clear_workspace_state(username)
                    return Response({"status": "success", "message": "Hop workspace is already current."}, status=200)
                write_workspace_state(username, "migrating", "Upgrading saved workspace files…")
                replacement, _, _ = manager.ensure_current_container(
                    client,
                    container,
                    hop_instance_string=hop_instance_string,
                    username=username,
                    user_id=user_id,
                    network=manager.get_login_network(),
                    publish_port=False,
                    allow_running_migration=True,
                    readiness_check=workspace_answers,
                    migration_guard=allocator_lock.raise_if_lost,
                )
                clear_workspace_state(username)
                return Response(
                    {
                        "status": "success",
                        "message": "Hop workspace upgraded successfully.",
                        "container": replacement.name,
                    },
                    status=200,
                )
            except Exception as error:
                logger.exception("Hop workspace migration failed for %s", username)
                message = "Unable to upgrade the Hop workspace. Please retry shortly."
                workspace_restored = bool(getattr(error, "workspace_restored", False))
                if workspace_restored:
                    # The manager confirmed name restoration and restart, so
                    # HopProxyAPIView may serve the legacy editor again.
                    clear_workspace_state(username)
                else:
                    write_workspace_state(username, "error", message)
                return Response(
                    {
                        "status": "error",
                        "message": message,
                        "workspace_restored": workspace_restored,
                    },
                    status=500,
                )
            finally:
                if allocator_lock is not None:
                    allocator_lock.stop()
                if allocator_acquired:
                    _release_lock_if_owned(manager.ALLOC_LOCK, allocator_token)
                redis_client_for_hop.delete(_ws_lock_key(username))
        except Exception:
            logger.exception("Hop workspace migration request failed")
            return Response(
                {"status": "error", "message": "Unable to upgrade the Hop workspace. Please retry shortly."},
                status=500,
            )


class HopInstancesCheckout(APIView):
    """
    all the logic behind the organized queue, polling, and hop instance lifetime is represented in this view
    """

    keycloak_scopes = {
        "GET": "pipeline:read",
    }

    @swagger_auto_schema(
        operation_summary="Poll HOP instance queue and start next container",
        operation_description="Checks the Redis queue and starts the next HOP container instance if capacity is available.",
        tags=["HOP"],
        responses={200: "Polling activated or queue empty", 500: "Error"},
    )
    def get(self, request):
        nb_instances = manager.get_nb_instances()
        redis_queue_name = manager.QUEUE_NAME

        try:
            all_items = redis_client_for_hop.lrange(redis_queue_name, 0, -1)
            all_items = [item.decode("utf-8") if isinstance(item, bytes) else item for item in all_items]
        except Exception:
            logger.exception("redis connection error")
            return JsonResponse({"status": "error", "message": "redis connection failed"}, status=500)

        logger.debug("hop queue contains %d item(s)", len(all_items))

        client = manager.get_client()

        # Ensure the network used by checked-out workspace containers exists.
        manager.ensure_network(client, manager.get_checkout_network())

        # capacity check, queue claim, port selection and container create/start
        # must be serialized with login/lazy provisioning (provision_hop_instance),
        # otherwise two allocators pick the same free port or exceed
        # NB_HOP_INSTANCES, and a popped queue item can be lost on failure. Share
        # the same global allocator lock. This is a background poll, so if another
        # allocation currently holds the lock we skip this tick and retry on the
        # next one instead of blocking.
        allocator_token = f"checkout:{uuid.uuid4().hex}"
        if not redis_client_for_hop.set(manager.ALLOC_LOCK, allocator_token, nx=True, ex=ALLOC_LOCK_TTL):
            return Response({"status": "allocator busy, will retry"}, status=200)

        allocator_lease = None
        queued_item = None
        created_container = None
        try:
            allocator_lease = _AllocatorLease(manager.ALLOC_LOCK, allocator_token)
            allocator_lease.start()
            # A prior worker may have stopped after claiming an item but before
            # completing it. Restore that durable claim to the queue head before
            # selecting work; with lpush/rpop queue ordering it retries after
            # all currently waiting users instead of blocking them.
            recovered_item = redis_client_for_hop.rpoplpush(manager.QUEUE_PROCESSING_NAME, redis_queue_name)
            if recovered_item:
                logger.warning("recovered interrupted Hop checkout claim %s", recovered_item)
            # count running containers for capacity, but reserve ports from ALL
            # containers (a stopped hop{port} still owns its name/port) — one all=True scan.
            containers = manager.list_hop_containers(client)
            number_of_running_hop_instances = sum(1 for c in containers if c.status == "running")
            MAX_RUNNING_INSTANCES = nb_instances
            if number_of_running_hop_instances < MAX_RUNNING_INSTANCES:
                # example of queued item: hop_instance_of_dhia
                # Move the tail item to the durable processing list atomically.
                # It is never absent from both lists, including if this worker
                # fails before it reaches a retry path.
                queued_item = redis_client_for_hop.rpoplpush(redis_queue_name, manager.QUEUE_PROCESSING_NAME)
                logger.info("claimed apache hop instance %s", queued_item)

                if not queued_item:
                    return Response({"status": "no hop instance available in queue"}, status=200)

                if isinstance(queued_item, bytes):
                    queued_item = queued_item.decode("utf-8")

                # Find existing container by hop_instance label instead of name
                existing_container = manager.find_container(client, queued_item)

                username = manager.strip_hop_instance_prefix(queued_item)
                # Resolve the user id for both reuse and replacement. A legacy
                # workspace is rebuilt with the same current identity contract.
                # Look up the current owner of the username, not the container's
                # user_id label: the label belongs to whoever created the
                # container, which can be a deleted account whose username was
                # later given to someone else.
                user_id = get_user_id_by_username(username)

                if existing_container:
                    container, was_created, setup_complete = manager.ensure_current_container(
                        client,
                        existing_container,
                        hop_instance_string=queued_item,
                        username=username,
                        user_id=user_id,
                        network=manager.get_checkout_network(),
                        publish_port=True,
                        readiness_check=workspace_answers,
                        migration_guard=allocator_lease.raise_if_lost,
                    )
                    if was_created:
                        created_container = container
                        if not setup_complete:
                            manager.run_one_time_setup(container, username, user_id)
                        logger.info("recreated legacy container with hop_instance %s", queued_item)
                    elif container.status == "running":
                        logger.info("container already running with hop_instance %s", queued_item)
                    manager.write_saved_connections(container, user_id)
                else:
                    assigned_port = None
                    hop_instance_used_ports = set()

                    # reserve ports from all containers (running or stopped) so a
                    # stopped hop{port} name/port is never reused mid-allocation
                    for container in manager.list_hop_containers(client, all_projects=True):
                        assigned_port_label = container.labels.get("assigned_port")
                        if assigned_port_label:
                            hop_instance_used_ports.add(assigned_port_label)

                    # Find an available port
                    for i in range(manager.PORT_SLOTS):
                        potential_port = str(manager.PORT_BASE + i)
                        if potential_port not in hop_instance_used_ports:
                            assigned_port = potential_port
                            break

                    # no free port (every slot reserved by a stopped container):
                    # never create hop0/port 0. Keep the durable claim for the
                    # next poll to recover and report a retriable capacity
                    # condition (503, like provision_hop_instance), not a 500.
                    if assigned_port is None:
                        return JsonResponse(
                            {"status": "error", "message": "No free Hop port available. Retry shortly."},
                            status=503,
                        )

                    if queued_item:
                        container = manager.create_container(
                            client,
                            hop_instance_string=queued_item,
                            username=username,
                            user_id=user_id,
                            assigned_port=assigned_port,
                            network=manager.get_checkout_network(),
                            publish_port=True,
                        )
                        created_container = container
                        manager.run_one_time_setup(container, username, user_id)
                        manager.write_saved_connections(container, user_id)

                        logger.info("container started with name %s, hop_instance %s", container.name, queued_item)
                # The workspace is now served (or was already running), so
                # consume its durable claim. If Redis rejects this transition,
                # the generic failure path leaves the item recoverable.
                redis_client_for_hop.lrem(manager.QUEUE_PROCESSING_NAME, 1, queued_item)
        except manager.WorkspaceMigrationRequired:
            # Do not recycle a running legacy workspace from the background
            # queue consumer. Its owner must save and confirm the upgrade.
            # Move the durable claim to the queue head atomically; rpop then
            # serves later users first, avoiding a migration-blocked workspace
            # serializing the whole queue.
            if queued_item:
                try:
                    redis_client_for_hop.rpoplpush(manager.QUEUE_PROCESSING_NAME, redis_queue_name)
                except Exception:
                    # The item remains in the processing list and the next
                    # checkout tick restores it before claiming new work.
                    logger.exception("Failed to defer workspace awaiting migration")
            write_workspace_state(
                username,
                "migration_required",
                "Save all open work in Hop, then select Upgrade workspace.",
            )
            return Response({"status": "workspace migration required"}, status=200)
        except Exception as e:
            if created_container is not None:
                try:
                    manager.stop_container(created_container, remove=True, force=True, timeout=0)
                except Exception:
                    logger.exception("Failed to remove incomplete queued Hop instance")
            # Leave a claimed item in the durable processing list. The next
            # checkout tick restores it atomically before processing new work.
            return JsonResponse({"status": "error", "message": str(e)}, status=500)
        finally:
            if allocator_lease is not None:
                allocator_lease.stop()
            _release_lock_if_owned(manager.ALLOC_LOCK, allocator_token)

        return Response({"status": "hop instances checkout polling is activated"}, status=200)

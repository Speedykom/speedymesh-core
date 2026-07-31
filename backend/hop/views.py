import json
import logging
import os
import threading
import time
import uuid

import docker
import redis
import requests
from asgiref.sync import async_to_sync
from bs4 import BeautifulSoup
from channels.layers import get_channel_layer
from django.http import HttpResponse, JsonResponse
from django.utils.datastructures import MultiValueDictKeyError
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from core import settings
from utils.docker_container_manager import start_docker_container, stop_docker_container
from utils.keycloak_auth import get_user_by_id, get_user_id_by_username, retrieve_current_user_id

from .activity import _strip_hop_instance_prefix, start_inactivity_cleanup
from .instances import (
    available_instances,
    container_threads,
    instances_lock,
    nb_instances,
    user_instances,
    waiting_queue,
)

logger = logging.getLogger(__name__)

# setup Redis client to cache waiting users
redis_client_for_hop = redis.Redis(
    host=os.getenv("REDIS_HOST", "backend_channels"),
    port=int(os.getenv("REDIS_PORT", 6379)),
    db=0,
    decode_responses=True,
    socket_connect_timeout=5,
    socket_timeout=5,
    retry_on_timeout=True,
)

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

    permission_classes = [AllowAny]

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
    permission_classes = [AllowAny]
    throttle_scope = "upload"

    def validate_file_extension(self, value):
        """Receives a file and validate it extension"""
        ext = os.path.splitext(value.name)[1]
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


image = "speedymesh_hop:latest"
network = "hop_domain"
docker_project_name = os.getenv("DOCKER_PROJECT_NAME", "speedymesh")
minio_access_key = os.getenv("MINIO_ACCESS_KEY")
minio_secret_key = os.getenv("MINIO_SECRET_KEY")
minio_host = os.getenv("MINIO_HOST")
environment = {
    "HOP_KEYCLOAK_SELF_SIGNED_SSL": os.getenv("HOP_KEYCLOAK_SELF_SIGNED_SSL"),
    "HOP_KEYCLOAK_CLIENT_ID": os.getenv("HOP_KEYCLOAK_CLIENT_ID"),
    "HOP_KEYCLOAK_CLIENT_SECRET": os.getenv("HOP_KEYCLOAK_CLIENT_SECRET"),
    "HOP_KEYCLOAK_REALM": os.getenv("HOP_KEYCLOAK_REALM"),
    "HOP_KEYCLOAK_SERVER_URL": os.getenv("HOP_KEYCLOAK_SERVER_URL"),
    "HOP_KEYCLOAK_SSL_REQUIRED": os.getenv("HOP_KEYCLOAK_SSL_REQUIRED"),
    "HOP_KEYCLOAK_CONFIDENTIAL_PORT": os.getenv("HOP_KEYCLOAK_CONFIDENTIAL_PORT"),
    "HOP_KEYCLOAK_DISABLE_SSL_VERIFICATION": os.getenv("HOP_KEYCLOAK_DISABLE_SSL_VERIFICATION"),
    "MINIO_ACCESS_KEY": minio_access_key,
    "MINIO_SECRET_KEY": minio_secret_key,
    "MINIO_HOST": minio_host,
    "USER_ID": "default",
}


def assign_random_instance_name(instance_name="hop"):
    return f"{instance_name}{uuid.uuid4().int % 10**16:016d}"


def get_assigned_instance(identifier=""):
    total_instances = len(user_instances) + len(available_instances)
    with instances_lock:
        if identifier == "":
            assigned_hop_id = assign_random_instance_name()
            if total_instances < nb_instances:
                available_instances.append(assigned_hop_id)
                return assigned_hop_id
            raise Exception("No available instances.")

        if identifier in user_instances:
            return user_instances[identifier]
        else:
            if len(available_instances) > 0:  # if there are available instances
                assigned_hop_id = available_instances.pop()
                user_instances[identifier] = assigned_hop_id

                hop_client = docker.from_env()
                hop_container = hop_client.containers.get(assigned_hop_id)

                hop_container.exec_run("mkdir -p /usr/local/tomcat/webapps/ROOT/audit/default")
                hop_container.exec_run(
                    f"curl -o /usr/local/tomcat/webapps/ROOT/audit/default/data-orch.list ftp://{minio_access_key}:{minio_secret_key}@{minio_host}/pipelines/opened-pipelines/{identifier}/data-orch.list"
                )

                return assigned_hop_id
            elif total_instances < nb_instances:
                assigned_hop_id = assign_random_instance_name()
                user_instances[identifier] = assigned_hop_id
                return assigned_hop_id
            else:
                waiting_queue.append(identifier)
                print(f"User {identifier} has been added to the waiting queue.")
                print(f"Waiting queue: {waiting_queue}")

                raise Exception("No available instances. You have been added to the queue.")


def notify_user_waiting(user_id):
    channel_layer = get_channel_layer()
    async_to_sync(channel_layer.group_send)(f"hop_queue_{user_id}", {"type": "hop_message", "message": "AVAILABLE"})


def start_hop_container(user_id="", assigned_hop_id=""):
    new_environment = environment.copy()
    new_environment["USER_ID"] = user_id

    start_docker_container(
        assigned_hop_id,
        image,
        new_environment,
        labels={"com.docker.compose.project": docker_project_name, "com.docker.compose.service": assigned_hop_id},
        network=docker_project_name + "_default",
    )

    # if(user_id != ''):
    #   container_threads[user_id] = threading.Thread(target=stop_container_after_delay, args=(assigned_hop_id, 600)) # 10 minutes to launch the stop function
    #   container_threads[user_id].start()


def trigger_start_hop_next_user(notify=False):
    if not waiting_queue:
        return None, None

    next_user_id = waiting_queue.popleft()
    try:
        assigned_hop_id = get_assigned_instance(next_user_id)
    except Exception:
        return None, None

    start_hop_container(next_user_id, assigned_hop_id)
    if notify:
        notify_user_waiting(next_user_id)
    return next_user_id, assigned_hop_id


def stop_container_after_delay(container_identifier, delay):
    time.sleep(delay)
    user_id = next(key for key, value in user_instances.items() if value == container_identifier)

    with instances_lock:
        if len(user_instances) >= nb_instances:
            if container_identifier in user_instances.values():
                del user_instances[user_id]
                if user_id in container_threads:
                    del container_threads[user_id]

                stop_docker_container(container_identifier)

                trigger_start_hop_next_user(notify=True)
        # In case we want to add additional time for users to interact with the instance
        # else:
        #   container_threads[user_id].stop()
        #   container_threads[user_id] = threading.Thread(target=stop_container_after_delay, args=(assigned_hop_id, 600))
        #   container_threads[user_id].start()


def find_container_by_hop_label(client, hop_instance_string):
    """Return the container labelled with this hop_instance string, or None."""
    for container in client.containers.list(all=True, filters={"label": "hop_instance"}):
        if container.labels.get("hop_instance") == hop_instance_string:
            return container
    return None


def provision_hop_instance(username, user_id):
    """Start (or create) the per-user Hop container.

    This is the provisioning work the login endpoint used to do inline
    (moved here for SPEED-648 so it can also run lazily on first Playground
    use). Behaviour is unchanged: capacity is guarded by NB_HOP_INSTANCES,
    a full house puts the user on the redis waiting queue, and a fresh
    container gets its one-time setup (FTP jar, project config, external
    files sync from MinIO).

    Returns None on success, or a JsonResponse the caller should return.
    """
    nb_instances = int(os.getenv("NB_HOP_INSTANCES", "2"))
    base_image_of_hop_instance = "speedykom/speedy-hop-custom:2.0"
    redis_queue_name = "hop_waiting_queue"

    minio_access_key = os.getenv("MINIO_ACCESS_KEY")
    minio_secret_key = os.getenv("MINIO_SECRET_KEY")
    minio_host = os.getenv("MINIO_HOST")
    if not all([minio_access_key, minio_secret_key, minio_host]):
        logger.error("Missing MinIO environment variables")
        return JsonResponse({"result": "Missing MinIO credentials"}, status=500)

    client = docker.from_env()

    # ensure the network exists
    try:
        client.networks.get("backup_network")
    except docker.errors.APIError:
        client.networks.create("backup_network", driver="bridge")

    hop_instance_string = f"hop_instance_of_{username}"
    try:
        # ---- allocation critical section --------------------------------
        # serialize scan -> capacity check -> port choice -> create/start
        # across ALL users: without this, two concurrent starts both see the
        # same free port and one dies on a docker name clash instead of
        # being queued. the slow one-time setup runs outside the lock.
        allocator_acquired = False
        for _ in range(60):  # wait up to ~30s for the allocator
            if redis_client_for_hop.set("hop_alloc_lock", username, nx=True, ex=60):
                allocator_acquired = True
                break
            time.sleep(0.5)
        if not allocator_acquired:
            return JsonResponse(
                {"status": "error", "message": "Workspace allocator is busy. Please retry shortly."},
                status=503,
            )

        container = None
        is_new_container = False
        try:
            hop_instance_used_ports = set()
            number_of_running_hop_instances = 0
            existing_container = None
            assigned_port = None

            all_containers = client.containers.list(all=True, filters={"label": "hop_instance"})

            for cont in all_containers:
                cont_labels = cont.labels

                # reserve ports from every container (running or stopped) so a stopped
                # hop{port} container doesn't get its name reused and trigger a 409 on create
                if "assigned_port" in cont_labels:
                    hop_instance_used_ports.add(cont_labels["assigned_port"])

                if cont.status == "running":
                    number_of_running_hop_instances += 1

                if cont_labels.get("hop_instance") == hop_instance_string:
                    existing_container = cont

            MAX_RUNNING_INSTANCES = nb_instances
            current_queue = redis_client_for_hop.lrange(redis_queue_name, 0, -1)

            # capacity rule: only an ALREADY RUNNING container of this user is
            # exempt. a stopped container still needs a free running slot, and
            # a user who is already queued waits for the queue consumer —
            # starting them here would jump the line and exceed capacity.
            already_running = existing_container is not None and existing_container.status == "running"
            if not already_running:
                if hop_instance_string in current_queue:
                    return JsonResponse(
                        {
                            "status": "error",
                            "message": "No Hop instance slot is currently available. You are in the waiting queue.",
                        },
                        status=503,
                    )
                if number_of_running_hop_instances >= MAX_RUNNING_INSTANCES:
                    redis_client_for_hop.lpush(redis_queue_name, hop_instance_string)
                    return JsonResponse(
                        {
                            "status": "error",
                            "message": "No Hop instance slot is currently available. You are in the waiting queue.",
                        },
                        status=503,
                    )

            for i in range(MAX_RUNNING_INSTANCES + 1):
                potential_port = str(61000 + i)
                if potential_port not in hop_instance_used_ports:
                    assigned_port = potential_port
                    break

            if existing_container:
                container = existing_container
                if container.status != "running":
                    container.start()
                else:
                    print(f"container {container.name} is already running")
            else:
                # container doesn't exist => create a new one
                print(f"Creating new container with hop_instance: {hop_instance_string}")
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
                container_name = f"hop{assigned_port}"
                try:
                    stale = client.containers.get(container_name)
                    return JsonResponse(
                        {
                            "status": "error",
                            "message": f"Container name {container_name} is already in use (id={stale.id[:12]}, status={stale.status}) but is not tracked by a hop_instance label. Remove it manually and retry.",
                        },
                        status=409,
                    )
                except docker.errors.NotFound:
                    pass

                container = client.containers.run(
                    base_image_of_hop_instance,
                    tty=True,
                    name=container_name,
                    detach=True,
                    user="0",
                    mem_limit="3.8g",
                    network="speedymesh_default",
                    environment={
                        "USER_ID": user_id,
                        "MINIO_ACCESS_KEY": minio_access_key,
                        "MINIO_SECRET_KEY": minio_secret_key,
                        "MINIO_HOST": minio_host,
                        "HOP_OPTIONS": "-Xms1g -Xmx3g -XX:MaxMetaspaceSize=200m -XX:+UseG1GC",
                    },
                    ports=None,
                    labels={
                        "hop_instance": hop_instance_string,
                        "assigned_port": assigned_port,
                        "username": username,
                        "user_id": user_id,
                    },
                )
        finally:
            redis_client_for_hop.delete("hop_alloc_lock")

        # one-time setup for freshly created containers — runs OUTSIDE the
        # allocator lock: it is slow (network downloads) and the container
        # already reserves its name and port at this point
        if is_new_container:
            download_commonsNetJar_cmd = "wget -O /usr/local/tomcat/webapps/ROOT/WEB-INF/lib/commons-net-3.8.0.jar https://repo1.maven.org/maven2/commons-net/commons-net/3.8.0/commons-net-3.8.0.jar"
            download_result = container.exec_run(download_commonsNetJar_cmd)

            if download_result.exit_code != 0:
                print(f"failed to  download FTP jar: {download_result.output.decode()}")
            else:
                print("minio FTP package jar downloaded successfully")

            project_root = "/usr/local/tomcat/webapps/ROOT/config/projects"
            project_path = f"{project_root}/default"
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
                f"bash -c 'cat > /usr/local/tomcat/webapps/ROOT/config/hop-projects.json << \"EOF\"\n{hop_projects_content}\nEOF'"
            )
            container.exec_run("mkdir -p /usr/local/tomcat/webapps/ROOT/audit/default")
            external_files_path = f"{project_path}/external_files"
            container.exec_run(f"mkdir -p {external_files_path}")

            ftp_download_cmd = f'cd {external_files_path} && wget -r -nd "ftp://{minio_access_key}:{minio_secret_key}@{minio_host}/pipelines/external_files/{user_id}/"'
            download_result = container.exec_run(f"bash -c '{ftp_download_cmd}'")
            if download_result.exit_code != 0:
                print(f"failed to download external files from FTP: {download_result.output.decode()}")
            else:
                print("external files downloaded successfully from FTP")

            container.restart()

    except Exception as e:
        logger.exception("Hop instance setup failed for user %s", username)
        return JsonResponse(
            {"status": "error", "message": str(e), "error_type": type(e).__name__},
            status=500,
        )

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


def _ws_state_key(username):
    return f"hop_ws_state_{username}"


def _ws_lock_key(username):
    return f"hop_ws_lock_{username}"


def read_workspace_state(username):
    """The transient state stored by the async starter, or None."""
    raw = redis_client_for_hop.get(_ws_state_key(username))
    if not raw:
        return None
    try:
        return json.loads(raw)
    except (TypeError, ValueError):
        return None


def write_workspace_state(username, state, message=""):
    payload = {"state": state, "since": int(time.time()), "message": message}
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
    hop_instance_string = f"hop_instance_of_{username}"
    try:
        items = redis_client_for_hop.lrange("hop_waiting_queue", 0, -1)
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
            try:
                message = json.loads(error.content).get("message", "provisioning failed")
            except (TypeError, ValueError):
                message = "provisioning failed"
            # a 503 only means "queued" when the user is ACTUALLY on the waiting
            # queue. provision also returns 503 without queuing (no free port,
            # allocator busy) — treat those as an error so the status endpoint
            # shows the retry screen instead of a poll loop that never resolves.
            if error.status_code == 503 and get_queue_position(username) is not None:
                clear_workspace_state(username)  # queued state is derived live
            else:
                write_workspace_state(username, "error", message)
        else:
            # success: "running" is derived from docker + probe, no state needed
            clear_workspace_state(username)
    except Exception as e:
        logger.exception("workspace start failed for %s", username)
        write_workspace_state(username, "error", str(e))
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

    throttle_scope = "hop"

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
            hop_instance_string = f"hop_instance_of_{username}"
            lazy_mode = os.getenv("HOP_PROVISIONING", "login").lower() == "lazy"

            client = docker.from_env()
            user_container = find_container_by_hop_label(client, hop_instance_string)

            ws_state = read_workspace_state(username)
            queue_position = get_queue_position(username)

            # an explicit retry recovers a stuck workspace: clear an error
            # state, and also release a stale start lock + starting state so a
            # fresh start can be kicked off (covers a worker that died mid-start
            # and left the lock to expire only on its TTL).
            if request.query_params.get("retry") == "1" and ws_state and ws_state.get("state") in ("error", "starting"):
                clear_workspace_state(username)
                redis_client_for_hop.delete(_ws_lock_key(username))
                ws_state = None

            container_info = None
            state = "none"
            message = ""
            since = ws_state.get("since") if ws_state else None

            if (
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
                clear_workspace_state(username)
            elif ws_state and ws_state.get("state") == "error":
                state = "error"
                message = ws_state.get("message", "")
            elif ws_state and ws_state.get("state") == "starting":
                state = "starting"
            elif queue_position:
                state = "queued"
            elif user_container is not None and user_container.status == "running":
                # container up but Tomcat still booting
                state = "starting"
            # else: state stays "none" (no container, or a stopped one)

            # SPEED-648/654: in lazy mode a workspace that does not exist (or
            # is stopped) is started in the background on first Playground use
            if lazy_mode and state == "none":
                start_workspace_async(username, user_id)
                state = "starting"
                since = int(time.time())

            return Response(
                {
                    "status": "success",
                    "user": username,
                    "container": container_info,
                    "hop_web_ui_url": f"/hop/{container_info['port'] - 61000}/" if container_info else None,
                    "workspace": {
                        "state": state,
                        "queue_position": queue_position,
                        "since": since,
                        "message": message,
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


class HopInstancesCheckout(APIView):
    """
    all the logic behind the organized queue, polling, and hop instance lifetime is represented in this view
    """

    @swagger_auto_schema(
        operation_summary="Poll HOP instance queue and start next container",
        operation_description="Checks the Redis queue and starts the next HOP container instance if capacity is available.",
        tags=["HOP"],
        responses={200: "Polling activated or queue empty", 500: "Error"},
    )
    def get(self, request):
        nb_instances = int(os.getenv("NB_HOP_INSTANCES", "2"))
        base_image_of_hop_instance = "speedykom/speedy-hop-custom:2.0"

        redis_queue_name = "hop_waiting_queue"

        try:
            all_items = redis_client_for_hop.lrange(redis_queue_name, 0, -1)
            all_items = [item.decode("utf-8") if isinstance(item, bytes) else item for item in all_items]
        except Exception as e:
            print(f"redis connection error: {e}")
            return JsonResponse({"status": "error", "message": "redis connection failed"}, status=500)

        print("all items in queue:", all_items)

        client = docker.from_env()

        # ensure the network exists for both (hop instances and minio ftp server)
        try:
            client.networks.get("backup_network")
        except docker.errors.APIError:
            client.networks.create("backup_network", driver="bridge")

        # capacity check, queue claim, port selection and container create/start
        # must be serialized with login/lazy provisioning (provision_hop_instance),
        # otherwise two allocators pick the same free port or exceed
        # NB_HOP_INSTANCES, and a popped queue item can be lost on failure. Share
        # the same global allocator lock. This is a background poll, so if another
        # allocation currently holds the lock we skip this tick and retry on the
        # next one instead of blocking.
        if not redis_client_for_hop.set("hop_alloc_lock", "checkout", nx=True, ex=60):
            return Response({"status": "allocator busy, will retry"}, status=200)

        # count running containers for capacity, but reserve ports from ALL
        # containers (a stopped hop{port} still owns its name/port) — one all=True scan.
        containers = client.containers.list(all=True, filters={"label": "hop_instance"})
        number_of_running_hop_instances = sum(1 for c in containers if c.status == "running")
        MAX_RUNNING_INSTANCES = nb_instances
        queued_item = None
        try:
            if number_of_running_hop_instances < MAX_RUNNING_INSTANCES:
                # example of queued item: hop_instance_of_dhia
                queued_item = redis_client_for_hop.rpop(redis_queue_name)
                print(f"popped apache hop instance: {queued_item}")

                if not queued_item:
                    return Response({"status": "no hop instance available in queue"}, status=200)

                if isinstance(queued_item, bytes):
                    queued_item = queued_item.decode("utf-8")

                # Find existing container by hop_instance label instead of name
                existing_container = None
                all_containers = client.containers.list(all=True, filters={"label": "hop_instance"})
                for container in all_containers:
                    if container.labels.get("hop_instance") == queued_item:
                        existing_container = container
                        break

                if existing_container:
                    container = existing_container
                    if container.status != "running":
                        container.start()
                        print(f"container restarted with hop_instance: {queued_item}")
                    else:
                        print(f"container already running with hop_instance: {queued_item}")
                else:
                    assigned_port = None
                    hop_instance_used_ports = set()

                    # reserve ports from all containers (running or stopped) so a
                    # stopped hop{port} name/port is never reused mid-allocation
                    containers_with_ports = client.containers.list(all=True, filters={"label": "hop_instance"})
                    for container in containers_with_ports:
                        assigned_port_label = container.labels.get("assigned_port")
                        if assigned_port_label:
                            hop_instance_used_ports.add(assigned_port_label)

                    # Find an available port
                    for i in range(MAX_RUNNING_INSTANCES + 1):
                        potential_port = str(61000 + i)
                        if potential_port not in hop_instance_used_ports:
                            assigned_port = potential_port
                            break

                    # no free port (every slot reserved by a stopped container):
                    # never create hop0/port 0. put the claimed item back and report
                    # a retriable capacity condition (503, like provision_hop_instance),
                    # not a 500. the finally below still releases the allocator lock.
                    if assigned_port is None:
                        redis_client_for_hop.rpush(redis_queue_name, queued_item)
                        return JsonResponse(
                            {"status": "error", "message": "No free Hop port available. Requeued; retry shortly."},
                            status=503,
                        )

                    if queued_item:
                        username = _strip_hop_instance_prefix(queued_item)
                        # get the user id from the username (where the user is outside the Speedymesh system "logged out user")
                        user_id = get_user_id_by_username(username)

                        minio_access_key = os.getenv("MINIO_ACCESS_KEY")
                        minio_secret_key = os.getenv("MINIO_SECRET_KEY")
                        minio_host = os.getenv("MINIO_HOST")

                        container = client.containers.run(
                            base_image_of_hop_instance,
                            tty=True,
                            name=f"hop{assigned_port}",  # Use port-based naming for container name
                            detach=True,
                            ports={"8080/tcp": ("127.0.0.1", int(assigned_port))},
                            user="0",
                            mem_limit="3.8g",
                            network="backup_network",
                            environment={
                                "USER_ID": user_id,
                                "MINIO_ACCESS_KEY": minio_access_key,
                                "MINIO_SECRET_KEY": minio_secret_key,
                                "MINIO_HOST": minio_host,
                                "HOP_OPTIONS": "-Xms1g -Xmx3g -XX:MaxMetaspaceSize=200m -XX:+UseG1GC",
                            },
                            labels={
                                "hop_instance": queued_item,
                                "assigned_port": assigned_port,
                                "username": username,
                                "user_id": user_id,
                            },
                        )

                        download_commonsNetJar_cmd = "wget -O /usr/local/tomcat/webapps/ROOT/WEB-INF/lib/commons-net-3.8.0.jar https://repo1.maven.org/maven2/commons-net/commons-net/3.8.0/commons-net-3.8.0.jar"
                        download_result = container.exec_run(download_commonsNetJar_cmd)
                        if download_result.exit_code != 0:
                            print(f"failed to minio FTP jar: {download_result.output.decode()}")
                        else:
                            print("minio FTP package jar downloaded successfully")

                        project_path = "/usr/local/tomcat/webapps/ROOT/config/projects/default"
                        container.exec_run(f"mkdir -p {project_path}")

                        # create the global projects file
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
                            f"bash -c 'cat > /usr/local/tomcat/webapps/ROOT/config/hop-projects.json << \"EOF\"\n{hop_projects_content}\nEOF'"
                        )

                        # create the audit directory as well
                        container.exec_run("mkdir -p /usr/local/tomcat/webapps/ROOT/audit/default")

                        external_files_path = f"{project_path}/external_files"
                        container.exec_run(f"mkdir -p {external_files_path}")

                        # download files from minio FTP to external_files directory
                        ftp_download_cmd = f'cd {external_files_path} && wget -r -nd "ftp://{minio_access_key}:{minio_secret_key}@{minio_host}/pipelines/external_files/{user_id}/"'
                        download_result = container.exec_run(f"bash -c '{ftp_download_cmd}'")
                        if download_result.exit_code != 0:
                            print(f"failed to download external files from FTP: {download_result.output.decode()}")
                        else:
                            print("external files downloaded successfully from FTP")
                        container.restart()

                        print(f"container started with name: {container.name}, hop_instance: {queued_item}")
        except Exception as e:
            # restore the claimed queue item so the user isn't silently dropped;
            # a container already created under this hop_instance label is picked up
            # (idempotently) by the next checkout tick.
            if queued_item:
                try:
                    redis_client_for_hop.rpush(redis_queue_name, queued_item)
                except Exception:
                    pass
            return JsonResponse({"status": "error", "message": str(e)}, status=500)
        finally:
            redis_client_for_hop.delete("hop_alloc_lock")

        return Response({"status": "hop instances checkout polling is activated"}, status=200)

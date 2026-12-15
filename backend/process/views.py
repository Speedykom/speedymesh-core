import logging
import os
from datetime import datetime
from datetime import timezone as dt_timezone
from typing import Optional, Tuple, Union

from django.utils import timezone
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.viewsets import ViewSet

from core.permissions import IsKeycloakAuthenticated, IsNotOrganizationAdmin
from data_product.models import DataProduct
from process import audit, validation
from process.models import ProcessIdReservation
from utils.airflow import (
    DAG_RUN_ORDER_NEWEST_FIRST,
    AirflowError,
    dag_next_run,
    dag_run_sort_key,
    dag_schedule_summary,
    get_airflow_client,
    is_hop_pipeline_task,
    task_log_text,
)
from utils.decorators import object_access_required
from utils.keycloak_auth import (
    DataProductScope,
    get_current_user,
    get_current_user_profile,
    get_keycloak_admin,
    user_has_dp_permission,
)
from utils.pipeline_names import strip_hpl_suffix

logger = logging.getLogger(__name__)


def may_access_dag(request, dag_id=None, *args, **kwargs):
    """Authorise the caller against the addressed DAG.

    The process list already filters by owner, which made these endpoints look
    isolated. They are not: every sibling endpoint takes the DAG id straight
    from the route and hands it to a privileged Airflow client, so any caller
    holding the scope could drive another user's pipeline, read its logs or
    cancel its runs.

    Ownership is Airflow's own ``owners`` field compared against the caller's
    canonical username, the same rule the list applies, so the two cannot
    disagree about who owns a pipeline.
    """
    if not validation.is_safe_dag_id(dag_id):
        # Nothing with a slash, "?", "#" or a dot segment is put into an Airflow URL (SPEED-1996).
        return False

    user_name = _caller_username(request)
    if not user_name:
        return False

    owners = _dag_owners(dag_id)
    return owners is not None and user_name in owners


def may_read_dag_dataset(request, dag_id=None, *args, **kwargs):
    """Authorise a read of the Superset dataset the addressed DAG linked.

    Ownership alone is the wrong rule for this one read. The dataset is what a
    data product's ``consume`` scope grants: Superset already gives every
    consumer the product's ``{name}_consumer`` role on it, and the product page
    shows the charts tab to consumers and asks this endpoint for the link. With
    the owner-only guard, a consumer who is not the pipeline owner was refused
    on every load, and silently, since a 403 raises no toast (SPEED-1081).

    So the owner is still allowed, and so is a caller holding ``consume`` on
    the data product the DAG builds. A product's process chain is created under
    the product's name, which is unique, so the name is the link between them.
    Only this endpoint uses the rule: every other DAG endpoint, the write ones
    above all, stays on ``may_access_dag``.
    """
    if not validation.is_safe_dag_id(dag_id):
        return False

    if may_access_dag(request, dag_id, *args, **kwargs) is True:
        return True

    return _holds_scope_on_backing_product(request, dag_id, DataProductScope.CONSUME)


# SPEED-1966. Only the DAG owner (the creator of the chain) could read a
# product's schedule and runs, so every other reader of the product page saw a
# daily product as "Executed once" and the Execution tab failed. The reads now
# follow the product's own scopes, in two tiers. The writes (run, pause,
# cancel, pipeline update), the task list and the task logs stay on
# ``may_access_dag``: Hop logs can carry data rows.
#
# Keycloak grants ``own`` together with view, edit and consume (``dp_own``),
# and a team member's edit comes with view and consume (``dp_team``), so the
# scopes below cover every role that sees the page.
SCHEDULE_READ_SCOPES = (DataProductScope.VIEW, DataProductScope.CONSUME, DataProductScope.OWN)
RUN_READ_SCOPES = (DataProductScope.CONSUME, DataProductScope.OWN)


def may_read_dag_schedule(request, dag_id=None, *args, **kwargs):
    """Authorise a read of the addressed DAG's schedule, next run and paused state.

    This is freshness metadata, like the product's last update, and someone
    deciding whether to request access needs it. So anyone who can see the
    product may read it: ``view`` (a public product, or the owning team's
    members), ``consume`` (an approved consumer of a private product, who
    holds no ``view``) or ``own``. Used by ``ProcessView.retrieve`` only.
    """
    return _may_read_dag(request, dag_id, SCHEDULE_READ_SCOPES)


def may_read_dag_runs(request, dag_id=None, *args, **kwargs):
    """Authorise a read of the addressed DAG's run history and run step states.

    Consumers rely on the product refreshing, and a run's state, times and
    step states carry no data rows, so ``consume`` and ``own`` holders may
    read them. ``view`` alone, which a requester holds on a public product,
    does not: the schedule tells them how fresh it is.
    """
    return _may_read_dag(request, dag_id, RUN_READ_SCOPES)


def _may_read_dag(request, dag_id, scopes) -> bool:
    """Whether the caller owns the DAG or holds any of ``scopes`` on its product."""
    if not dag_id:
        return False

    owners = _dag_owners(dag_id)
    # Deny a DAG Airflow does not know yet, so the page owner gets the setup state (SPEED-1946).
    if owners is None:
        return False

    user_name = _caller_username(request)
    if user_name and user_name in owners:
        return True

    return _holds_any_scope_on_backing_product(request, dag_id, scopes)


def _dag_owners(dag_id) -> Optional[list]:
    """The DAG's owners in Airflow, or None when the DAG is unknown or Airflow cannot answer."""
    airflow_response = get_airflow_client().get(f"/dags/{dag_id}")
    if not airflow_response.ok:
        return None
    return airflow_response.json().get("owners") or []


def _holds_scope_on_backing_product(request, dag_id, scope: DataProductScope) -> bool:
    """Whether the caller holds ``scope`` on the data product ``dag_id`` builds."""
    return _holds_any_scope_on_backing_product(request, dag_id, (scope,))


def _holds_any_scope_on_backing_product(request, dag_id, scopes) -> bool:
    """Whether the caller holds any of ``scopes`` on the data product ``dag_id`` builds.

    A product's process chain is created under the product's name, which is
    unique. A DAG that backs no product grants nothing. Each scope is asked
    for on its own and only a literal True counts, so a Keycloak failure on
    any of them denies through ``object_access_required``.
    """
    data_product = DataProduct.objects.filter(name=dag_id).first()
    if data_product is None:
        return False
    return any(user_has_dp_permission(request, str(data_product.id), scope) is True for scope in scopes)


def _caller_username(request) -> Optional[str]:
    """The caller's canonical username, or None when it cannot be established."""
    current_user = get_current_user(request)
    if not current_user:
        return None
    profile = get_current_user_profile(current_user["id"])
    return profile.get("username") if profile else None


SupersetUrl = os.getenv("SUPERSET_PUBLIC_URL")

SUPERSET_LINK_TASK_ID = "link_dataset_to_superset"
SUPERSET_DATASET_ID_XCOM = "superset_dataset_id"
SUPERSET_DATASET_URL_XCOM = "superset_dataset_url"


def _pipeline_file(name) -> Optional[str]:
    """Return the .hpl file name for a pipeline, or None when the name is not one.

    Callers send the pipeline with or without the suffix; the stored config
    carries exactly one.
    """
    if not isinstance(name, str):
        return None
    stem = strip_hpl_suffix(name)
    return f"{stem}.hpl" if validation.PIPELINE_NAME_PATTERN.match(stem) else None


def _dag_not_yet_started(dag_id) -> Tuple[Optional[bool], Optional[str]]:
    """Whether ``dag_id``'s scheduled start date is still in the future.

    Triggering a run before a DAG's start_date does not fail: Airflow creates
    it with zero task instances and closes it as "success" in milliseconds,
    so this has to be checked up front instead of trusted from the trigger
    response.

    Returns ``(None, message)`` when the answer cannot be established (the
    lookup failed, or start_date is missing/unparseable) so the caller fails
    closed rather than silently letting an unverifiable run through.
    """
    try:
        airflow_response = get_airflow_client().get(f"/dags/{dag_id}/details")
    except AirflowError:
        logger.exception("could not reach Airflow to check %s's start date", dag_id)
        return None, "Could not verify the process chain's start date"

    if not airflow_response.ok:
        logger.error(
            "fetching details for %s failed: %s %s", dag_id, airflow_response.status_code, airflow_response.text
        )
        return None, "Could not verify the process chain's start date"

    raw_start_date = airflow_response.json().get("start_date")
    if not isinstance(raw_start_date, str):
        logger.error("%s's Airflow details have no start_date", dag_id)
        return None, "Could not verify the process chain's start date"

    try:
        start_date = datetime.fromisoformat(raw_start_date.replace("Z", "+00:00"))
    except ValueError:
        logger.error("%s's start_date %r is not a parseable ISO date", dag_id, raw_start_date)
        return None, "Could not verify the process chain's start date"

    if start_date.tzinfo is None:
        start_date = start_date.replace(tzinfo=dt_timezone.utc)

    if datetime.now(dt_timezone.utc) < start_date:
        return True, f"This process chain cannot run before its scheduled start date of {start_date.date().isoformat()}"

    return False, None


class DagDTO:
    def __init__(
        self,
        owner,
        description,
        user_id,
        dag_id,
        dag_display_name,
        date,
        schedule_interval,
        pipeline_name,
        owner_email=None,
    ):
        self.owner = owner
        self.description = description
        self.user_id = user_id
        self.dag_id = dag_id
        self.dag_display_name = dag_display_name
        self.date = date
        self.schedule_interval = schedule_interval
        self.pipeline_name = pipeline_name
        self.owner_email = owner_email


class Dag:
    """
    Process-chain DTO serialised straight to the frontend.
    """

    def __init__(
        self,
        name,
        dag_id,
        dag_display_name,
        data_source_name,
        start_date,
        schedule,
        status,
        description,
        last_parsed_time,
        next_dagrun,
        dataset_success,
        dataset_id,
        dataset_url,
    ):
        self.name = name
        self.dag_id = dag_id
        self.dag_display_name = dag_display_name
        self.data_source_name = data_source_name
        self.start_date = (start_date,)
        self.schedule = schedule
        self.status = status
        self.description = description
        self.last_parsed_time = last_parsed_time
        self.next_dagrun = next_dagrun
        self.dataset_success = dataset_success
        self.dataset_id = dataset_id
        self.dataset_url = dataset_url


class DagRun:
    def __init__(self, dag_id, dag_run_id, state):
        self.dag_id = dag_id
        self.dag_run_id = dag_run_id
        self.state = state


class ProcessTaskView(ViewSet):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {
        "GET": "process:read",
    }

    @swagger_auto_schema(
        operation_summary="Get pipeline tasks for a process",
        operation_description="Returns the Hop pipeline operator task ID associated with the given Airflow DAG.",
        tags=["Processes"],
        responses={
            200: openapi.Schema(
                type=openapi.TYPE_OBJECT, properties={"pipeline": openapi.Schema(type=openapi.TYPE_STRING)}
            ),
            404: "The DAG has no Hop pipeline task",
            500: "Failed",
        },
    )
    @object_access_required(may_access_dag)
    def retrieve_tasks(self, request, dag_id=None):
        """Get process pipeline"""
        airflow_response = get_airflow_client().get(f"/dags/{dag_id}/tasks")

        if airflow_response.ok:
            airflow_json = airflow_response.json()["tasks"]
            for task in airflow_json:
                if is_hop_pipeline_task(task):
                    return Response(
                        {"pipeline": task["task_id"]},
                        status=status.HTTP_200_OK,
                    )
            return Response({"status": "not found"}, status=status.HTTP_404_NOT_FOUND)
        else:
            return Response({"status": "failed"}, status=airflow_response.status_code)


class ProcessView(ViewSet):
    """
    This view handles Dag logic
        - list:
            Method: GET
            *** This method returns the list of dags ***
        - create:
            Method: POST
            *** This method creates a dag from user input ***
        - retrieve:
            Method: GET
            *** This method returns details of a specific dag ***
    """

    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {
        "GET": "process:read",
        "POST": "process:add",
        "PUT": "process:run",
        "DELETE": "process:delete",
    }

    @swagger_auto_schema(
        operation_summary="List process chains",
        operation_description="Returns all Airflow DAGs owned by the current user, enriched with latest run status and dataset info. Supports optional `query` and `taskId` filters.",
        tags=["Processes"],
        manual_parameters=[
            openapi.Parameter(
                "query", openapi.IN_QUERY, type=openapi.TYPE_STRING, description="Filter by DAG ID pattern"
            ),
            openapi.Parameter(
                "taskId",
                openapi.IN_QUERY,
                type=openapi.TYPE_STRING,
                description="Only return DAGs that include this task",
            ),
        ],
        responses={
            200: openapi.Response(description="List of DAGs"),
            500: "Internal server error",
        },
    )
    def list(self, request):
        """List process chains"""
        try:
            # Get request params
            query = request.GET.get("query")
            taskId = request.GET.get("taskId")

            # Get username
            current_user = get_current_user(request)
            current_user_profile = get_current_user_profile(current_user["id"])
            user_name = current_user_profile["username"]

            # Define processes array to store Airflow response
            processes = []

            if query:
                # Filter by query
                # Get the list of process chains defined in Airflow over REST API
                airflow_dags_response = get_airflow_client().get("/dags", params={"dag_id_pattern": query})
            else:
                airflow_dags_response = get_airflow_client().get("/dags")

            if airflow_dags_response.ok:
                airflow_json = airflow_dags_response.json()["dags"]
                for dag in airflow_json:
                    # Only returns the dags which owners flag is the same as the username
                    if user_name in dag["owners"]:
                        if taskId:
                            # Filter by Task
                            airflow_dag_tasks_response, dag_has_task = self._dag_has_task(dag, taskId)
                            if airflow_dag_tasks_response.ok:
                                if not dag_has_task:
                                    # Only return dags having the specified task
                                    continue
                            else:
                                return Response(
                                    {"status": "failed", "message": "Internal Server Error"},
                                    status=airflow_dag_tasks_response.status_code,
                                )

                        # Get the latest dagRun status
                        latest_dag_run_status = self._get_latest_dag_run_status(dag["dag_id"])

                        augmentedDag = self._augment_dag(dag)
                        augmentedDag["latest_dag_run_status"] = latest_dag_run_status
                        processes.append(augmentedDag)
                return Response({"dags": processes}, status=status.HTTP_200_OK)
            else:
                return Response(
                    {"status": "failed", "message": "Internal Server Error"},
                    status=airflow_dags_response.status_code,
                )
        except Exception:
            return Response(
                {"status": "failed", "message": "Internal Server Error"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @swagger_auto_schema(
        operation_summary="Create a process chain",
        operation_description="Creates a new Airflow DAG from user input via the Airflow factory API.",
        tags=["Processes"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            properties={
                "dag_id": openapi.Schema(type=openapi.TYPE_STRING),
                "pipeline": openapi.Schema(type=openapi.TYPE_STRING),
                "description": openapi.Schema(type=openapi.TYPE_STRING),
                "schedule_interval": openapi.Schema(type=openapi.TYPE_STRING),
            },
        ),
        responses={
            201: "Process chain created",
            500: "Internal server error",
        },
    )
    def create(self, request):
        """Create a process chain"""
        try:
            # Validated once here, at the API boundary, against the same rules
            # dag_factory/schema.py applies -- a malformed field then fails with
            # a clean 400 instead of an opaque error forwarded from the factory
            # call below (SPEED-638).
            try:
                fields = validation.validate_create_payload(request.data)
            except validation.ProcessValidationError as e:
                return Response({"status": "failed", "message": str(e)}, status=status.HTTP_400_BAD_REQUEST)

            # DagDTO holds the config the factory stores for the DAG builder
            current_user = get_current_user(request)
            owner_id = current_user["id"]
            keycloak_admin = get_keycloak_admin()
            try:
                # Get owner details
                owner_info = keycloak_admin.get_user(owner_id)
                owner_name = owner_info.get("username")
                if owner_name is None:
                    return Response({"error": "Owner username not found in Keycloak"}, status=status.HTTP_404_NOT_FOUND)
                # Threaded through to Superset so the owner can be provisioned
                # as a Superset user (and made the dataset's owner) at link
                # time instead of falling back to the admin user (SPEED-651).
                owner_email = owner_info.get("email")
            except Exception as e:
                return Response(
                    {"error": f"Failed to fetch user details from Keycloak: {str(e)}"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

            new_dag_config = DagDTO(
                owner=owner_name,
                owner_email=owner_email,
                description=fields["description"],
                user_id=owner_id,
                dag_display_name=fields["name"],
                dag_id=fields["dag_id"],
                pipeline_name=fields["pipeline"],
                schedule_interval=fields["schedule_interval"],
                date=fields["date"],
            )
            pipeline_file = _pipeline_file(new_dag_config.pipeline_name)
            if pipeline_file is None:
                return Response(
                    {"status": "failed", "message": "Pipeline name contains unpermitted characters"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Checks if the process chain already exists or not
            airflow_response = get_airflow_client().get(f"/dags/{new_dag_config.dag_id}")

            if airflow_response.ok:
                return Response(
                    {"message": "process chain already created"},
                    status=status.HTTP_409_CONFLICT,
                )

            dag_conf = {
                "owner": new_dag_config.owner,
                "owner_email": new_dag_config.owner_email,
                "description": new_dag_config.description,
                "user_id": new_dag_config.user_id,
                "dag_id": new_dag_config.dag_id,
                "display_name": new_dag_config.dag_display_name,
                "start_date": new_dag_config.date.date().isoformat(),
                "schedule": new_dag_config.schedule_interval,
                "pipeline_file": pipeline_file,
            }

            airflow_response = get_airflow_client().factory_create(dag_conf)

            if airflow_response.ok:
                return Response({"status": "success"}, status=status.HTTP_201_CREATED)
            else:
                logger.error(f"Airflow factory failed: {airflow_response.status_code} {airflow_response.text}")
                return Response(
                    {"status": "failed", "message": "Internal Server Error"},
                    status=airflow_response.status_code,
                )
        except Exception:
            logger.exception("Failed to create process")
            return Response(
                {"status": "failed", "message": "Internal Server Error"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    # Dag Pipeline

    @swagger_auto_schema(
        operation_summary="Get process chain details",
        operation_description="Returns details of a specific Airflow DAG.",
        tags=["Processes"],
        responses={
            200: openapi.Response(description="DAG details"),
            500: "Failed",
        },
    )
    @object_access_required(may_read_dag_schedule)
    def retrieve(self, request, dag_id=None):
        """
        Get a dag.
        """
        airflow_response = get_airflow_client().get(f"/dags/{dag_id}")
        if not airflow_response.ok:
            return Response({"status": "failed"}, status=airflow_response.status_code)

        dag = airflow_response.json()
        owners = dag.get("owners") or []
        return Response(
            {
                "dag_id": dag.get("dag_id"),
                "dag_display_name": dag.get("dag_display_name"),
                "description": dag.get("description"),
                # `status` is "enabled", i.e. the inverse of Airflow's is_paused.
                # The list endpoint puts is_paused itself in `status`; read
                # `is_paused` below instead of either.
                "status": not dag.get("is_paused", True),
                "is_paused": dag.get("is_paused", True),
                "schedule": dag_schedule_summary(dag),
                "next_dagrun": dag_next_run(dag),
                "last_parsed_time": dag.get("last_parsed_time"),
                # The DAG owners' usernames are not returned: anyone who can
                # see the product reads this endpoint now (SPEED-1966), and no
                # screen needs them. `can_operate` says what the page needs:
                # whether the caller may run, pause, cancel and read logs,
                # i.e. passes ``may_access_dag``.
                "can_operate": _caller_username(request) in owners,
            },
            status=status.HTTP_200_OK,
        )

    @swagger_auto_schema(
        operation_summary="Update process chain pipeline",
        operation_description="Updates the pipeline associated with a process chain DAG via the Airflow factory API.",
        tags=["Processes"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["new_pipeline"],
            properties={
                "new_pipeline": openapi.Schema(type=openapi.TYPE_STRING),
            },
        ),
        responses={
            201: "Updated successfully",
            500: "Failed",
        },
    )
    @object_access_required(may_access_dag)
    def update(self, request, dag_id=None):
        """update process chain pipeline"""
        pipeline_file = _pipeline_file(request.data.get("new_pipeline"))
        if pipeline_file is None:
            return Response(
                {"status": "failed", "message": "Pipeline name contains unpermitted characters"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        airflow_response = get_airflow_client().factory_update_pipeline(dag_id, pipeline_file)

        if airflow_response.ok:
            return Response({"status": "success"}, status=status.HTTP_201_CREATED)
        else:
            return Response({"status": "failed"}, status=airflow_response.status_code)

    @swagger_auto_schema(
        operation_summary="Enable or disable a process chain",
        operation_description="Toggles the paused state of the specified Airflow DAG.",
        tags=["Processes"],
        responses={
            200: "Status toggled",
            500: "Failed",
        },
    )
    @object_access_required(may_access_dag)
    def partial_update(self, request, dag_id=None):
        """
        Endpoint to enable, disable process chain
        """
        client = get_airflow_client()
        airflow_response = client.get(f"/dags/{dag_id}")
        if not airflow_response.ok:
            return Response({"status": "failed"}, status=airflow_response.status_code)
        is_paused = airflow_response.json()["is_paused"]

        # An explicit ``paused`` makes a retried request harmless; without it the call keeps its old toggle.
        requested = request.data.get("paused") if isinstance(request.data, dict) else None
        if requested is not None and not isinstance(requested, bool):
            return Response({"status": "failed", "message": "paused must be true or false"}, status=400)
        target = requested if requested is not None else not is_paused

        airflow_response = client.patch(f"/dags/{dag_id}", json={"is_paused": target})

        if airflow_response.ok:
            current = get_current_user(request) or {}
            if not target:
                # A person switching on a process an assistant created is the human activation its
                # tools wait for (RFC 0016).
                ProcessIdReservation.objects.filter(dag_id=dag_id, human_activated_at__isnull=True).update(
                    human_activated_at=timezone.now()
                )
            audit.record(request, audit.PAUSED if target else audit.UNPAUSED, dag_id, str(current.get("id", "")))
            return Response({"status": "success", "paused": target})
        else:
            return Response({"status": "failed"}, status=airflow_response.status_code)

    def _augment_dag(self, dag):
        airflow_start_date_response = get_airflow_client().get(f"/dags/{dag['dag_id']}/details")
        dataset_info_success, dataset_info = self._get_dataset_info_internal(dag["dag_id"])
        augmentedDag = Dag(
            dag["dag_id"],
            dag["dag_id"],
            dag["dag_id"],
            dag["dag_display_name"],
            airflow_start_date_response.json()["start_date"],
            dag_schedule_summary(dag),
            dag["is_paused"],
            dag["description"],
            dag["last_parsed_time"],
            dag_next_run(dag),
            dataset_info_success,
            dataset_info[0] if dataset_info is not None else None,
            dataset_info[1] if dataset_info is not None else None,
        ).__dict__

        return augmentedDag

    def _dag_has_task(self, dag, taskId):
        result = False
        airflow_dag_tasks_response = get_airflow_client().get(f"/dags/{dag['dag_id']}/tasks")
        if airflow_dag_tasks_response.ok:
            airflow_json = airflow_dag_tasks_response.json()["tasks"]
            for task in airflow_json:
                if is_hop_pipeline_task(task) and (task["task_id"] == f"{taskId}.hpl"):
                    result = True
        return airflow_dag_tasks_response, result

    def _get_dataset_info_internal(self, dag_id) -> Tuple[bool, Union[Tuple[int, str], None]]:
        """Locate the Superset dataset the latest successful run linked.

        The boolean reports whether the lookup could be carried out, not
        whether a dataset was found. ``(True, None)`` is "Airflow answered and
        this product has no dataset"; ``(False, None)`` is "Airflow could not
        be reached, so nothing can be said". Only the second is a server error.

        The two used to share a return value, so a DAG that succeeded without
        ever running ``link_dataset_to_superset`` -- a skipped task, or an xcom
        that has since expired -- was reported as a 500 and raised the support
        toast on the data product page (SPEED-1082).
        """
        client = get_airflow_client()

        try:
            get_runs_response = client.get(f"/dags/{dag_id}/dagRuns")
        except AirflowError:
            logger.exception("Could not reach Airflow for the runs of %s", dag_id)
            return [False, None]

        if not get_runs_response.ok:
            return [False, None]
        successful_runs = sorted(
            [dag for dag in get_runs_response.json()["dag_runs"] if dag["state"] == "success"],
            key=lambda r: r["end_date"],
            reverse=True,
        )

        if len(successful_runs) == 0:
            return [True, None]
        last_run_id = successful_runs[0]["dag_run_id"]

        values = {}
        for key in (SUPERSET_DATASET_ID_XCOM, SUPERSET_DATASET_URL_XCOM):
            xcom_route = f"/dags/{dag_id}/dagRuns/{last_run_id}/taskInstances/{SUPERSET_LINK_TASK_ID}/xcomEntries/{key}"
            try:
                xcom_response = client.get(xcom_route)
            except AirflowError:
                logger.exception("Could not reach Airflow for the %s xcom of %s", key, dag_id)
                return [False, None]

            if xcom_response.status_code == status.HTTP_404_NOT_FOUND:
                logger.info(
                    "Run %s of %s linked no Superset dataset: %s is absent",
                    last_run_id,
                    dag_id,
                    key,
                )
                return [True, None]

            if not xcom_response.ok:
                logger.warning(
                    "Airflow answered %s for the %s xcom of %s",
                    xcom_response.status_code,
                    key,
                    dag_id,
                )
                return [False, None]

            # A 200 whose body is not JSON (an HTML error page from a proxy in
            # front of Airflow is the usual one) would otherwise raise straight
            # out of the view. Every other Airflow answer here is handled, so
            # this one is too: it means Airflow could not be read, not that the
            # product has no dataset.
            try:
                payload = xcom_response.json()
            except ValueError:
                logger.warning("Airflow returned a non-JSON body for the %s xcom of %s", key, dag_id)
                return [False, None]
            if not isinstance(payload, dict):
                logger.warning("Airflow returned an unexpected body for the %s xcom of %s", key, dag_id)
                return [False, None]

            values[key] = payload.get("value")

        try:
            dataset_id = int(values[SUPERSET_DATASET_ID_XCOM])
        except (TypeError, ValueError):
            # Airflow answered, but with something that is not a dataset id.
            # That is a broken upstream, not an unlinked product.
            logger.warning("Airflow returned an unusable %s for %s", SUPERSET_DATASET_ID_XCOM, dag_id)
            return [False, None]

        dataset_url = values[SUPERSET_DATASET_URL_XCOM]

        return [True, [dataset_id, f"{SupersetUrl}{dataset_url}"]]

    @swagger_auto_schema(
        operation_summary="Get dataset info for a process chain",
        operation_description="Returns the Superset dataset ID and URL produced by the latest successful DAG run.",
        tags=["Processes"],
        responses={
            200: openapi.Schema(
                type=openapi.TYPE_OBJECT,
                properties={
                    "status": openapi.Schema(type=openapi.TYPE_STRING),
                    "dataset": openapi.Schema(type=openapi.TYPE_OBJECT),
                },
            ),
            500: "Failed",
        },
    )
    @object_access_required(may_read_dag_dataset)
    def get_dataset_info(self, request, dag_id) -> Response:
        success, dataset = self._get_dataset_info_internal(dag_id)
        if not success:
            return Response({"status": "failed"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        return Response(
            {"status": "success", "dataset": None if dataset is None else {"id": dataset[0], "url": dataset[1]}},
            status=status.HTTP_200_OK,
        )

    def _get_latest_dag_run_status(self, dag_id):
        airflow_response = get_airflow_client().get(f"/dags/{dag_id}/dagRuns")

        if not airflow_response.ok:
            return None

        dag_runs = airflow_response.json().get("dag_runs", [])
        if not dag_runs:
            return None

        dag_runs = sorted(dag_runs, key=dag_run_sort_key, reverse=True)
        return dag_runs[0].get("state") if dag_runs else None


RUNS_PAGE_MAX = 25
RUN_STATES = ("queued", "running", "success", "failed")
ACTIVE_RUN_STATES = ("queued", "running")


def _bad_run_id(dag_run_id):
    if validation.is_safe_run_id(dag_run_id):
        return None
    return Response({"status": "failed", "message": "The run id is not valid"}, status=status.HTTP_400_BAD_REQUEST)


class ProcessRunView(ViewSet):
    """
    This view handles Dag-Runs logic
        - list:
            Method: GET
            *** This method returns the list of dag-runs of a specific dag ***
        - create:
            Method: POST
            *** This method creates a dag-run: run the dag ***
    """

    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {
        "GET": "process:read",
        "POST": "process:run",
        "PATCH": "process:run",
    }

    @swagger_auto_schema(
        operation_summary="List DAG runs for a process chain",
        operation_description="Returns the last 5 DAG runs for the specified process chain.",
        tags=["Processes"],
        responses={
            200: openapi.Response(description="List of DAG runs"),
            500: "Failed",
        },
    )
    @object_access_required(may_read_dag_runs)
    def list(self, request, dag_id=None):
        """Listing the dag-runs of a specific dag"""
        dag_runs = []
        try:
            limit = int(request.query_params.get("limit", 5))
            offset = int(request.query_params.get("offset", 0))
        except ValueError:
            return Response({"status": "failed", "message": "limit and offset must be numbers"}, status=400)
        # A page is at most RUNS_PAGE_MAX runs and offsets are not negative (SPEED-1996).
        limit = max(1, min(limit, RUNS_PAGE_MAX))
        offset = max(0, offset)
        state_filter = request.query_params.get("state")
        if state_filter and state_filter not in RUN_STATES:
            return Response({"status": "failed", "message": "unknown state"}, status=400)

        params = {
            "limit": limit,
            "offset": offset,
            "order_by": DAG_RUN_ORDER_NEWEST_FIRST,
        }
        if state_filter:
            params["state"] = state_filter

        airflow_response = get_airflow_client().get(f"/dags/{dag_id}/dagRuns", params=params)

        if not airflow_response.ok:
            return Response({"dag_runs": [], "total_entries": 0}, status=status.HTTP_200_OK)

        airflow_data = airflow_response.json()
        for dag_run in airflow_data.get("dag_runs", []):
            dag_runs.append(
                {
                    "dag_id": dag_run["dag_id"],
                    "dag_run_id": dag_run["dag_run_id"],
                    "state": dag_run["state"],
                    "start_date": dag_run.get("start_date"),
                    "end_date": dag_run.get("end_date"),
                    "run_type": dag_run.get("run_type", "manual"),
                }
            )
        return Response(
            {
                "dag_runs": dag_runs,
                "total_entries": airflow_data.get("total_entries", len(dag_runs)),
            },
            status=status.HTTP_200_OK,
        )

    @swagger_auto_schema(
        operation_summary="Trigger a process chain DAG run",
        operation_description="Creates a new DAG run (triggers execution) for the specified process chain.",
        tags=["Processes"],
        responses={
            201: "DAG run triggered",
            400: "The DAG has not reached its scheduled start date yet",
            500: "Failed",
        },
    )
    @object_access_required(may_access_dag)
    def create(self, request, dag_id=None):
        """Endpoint to create a dag-run: run the dag"""
        # A manual trigger leaves the run's logical date to Airflow, which
        # defaults it to "now". If that is before the DAG's start_date,
        # Airflow creates the run with zero task instances and closes it as
        # "success" in milliseconds instead of erroring -- so that has to be
        # caught here, before the trigger is sent, rather than trusted from
        # Airflow's response after the fact.
        not_yet_started, message = _dag_not_yet_started(dag_id)
        if not_yet_started is None:
            return Response(
                {"status": "failed", "message": message},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        if not_yet_started:
            return Response(
                {"status": "failed", "message": message},
                status=status.HTTP_400_BAD_REQUEST,
            )

        client = get_airflow_client()
        # A run already queued or running is refused with its id, so a second click (or a retried
        # request) cannot start an overlapping run (SPEED-1996).
        active_response = client.get(f"/dags/{dag_id}/dagRuns", params={"state": list(ACTIVE_RUN_STATES), "limit": 1})
        if active_response.ok:
            active = [r for r in active_response.json().get("dag_runs", []) if r.get("state") in ACTIVE_RUN_STATES]
            if active:
                return Response(
                    {
                        "status": "failed",
                        "message": "A run of this process chain is already in progress",
                        "dag_run_id": active[0].get("dag_run_id"),
                        "state": active[0].get("state"),
                    },
                    status=status.HTTP_409_CONFLICT,
                )
        else:
            return Response({"status": "failed"}, status=status.HTTP_502_BAD_GATEWAY)

        airflow_response = client.post(f"/dags/{dag_id}/dagRuns", json={"logical_date": None})

        if airflow_response.ok:
            run = airflow_response.json() if airflow_response.content else {}
            current = get_current_user(request) or {}
            audit.record(
                request,
                audit.RUN_TRIGGERED,
                dag_id,
                str(current.get("id", "")),
                dag_run_id=run.get("dag_run_id"),
                state=run.get("state"),
            )
            return Response(
                {"status": "success", "dag_run_id": run.get("dag_run_id"), "state": run.get("state")},
                status=status.HTTP_201_CREATED,
            )
        else:
            return Response({"status": "failed"}, status=airflow_response.status_code)

    @swagger_auto_schema(
        operation_summary="Cancel a queued DAG run",
        operation_description="Marks a queued DAG run as failed, effectively cancelling it before it starts.",
        tags=["Processes"],
        responses={
            200: "Cancelled",
            400: "Run is not in a cancellable state",
            500: "Failed",
        },
    )
    @object_access_required(may_access_dag)
    def cancel(self, request, dag_id=None, dag_run_id=None):
        """Cancel a queued or running dag run by marking it as failed in Airflow"""
        if (bad := _bad_run_id(dag_run_id)) is not None:
            return bad
        client = get_airflow_client()
        current = client.get(f"/dags/{dag_id}/dagRuns/{dag_run_id}")
        if not current.ok:
            return Response({"status": "failed"}, status=current.status_code)
        run_state = current.json().get("state")
        if run_state not in ACTIVE_RUN_STATES:
            return Response(
                {"status": "failed", "message": "Only a queued or running run can be cancelled"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        airflow_response = client.patch(f"/dags/{dag_id}/dagRuns/{dag_run_id}", json={"state": "failed"})
        if airflow_response.ok:
            user = get_current_user(request) or {}
            audit.record(
                request, audit.RUN_CANCELLED, dag_id, str(user.get("id", "")), dag_run_id=dag_run_id, was=run_state
            )
            return Response({"status": "success"}, status=status.HTTP_200_OK)
        else:
            return Response({"status": "failed"}, status=airflow_response.status_code)

    @swagger_auto_schema(
        operation_summary="Get task instances for a DAG run",
        operation_description="Returns all task instances and their states for a specific DAG run.",
        tags=["Processes"],
        responses={
            200: openapi.Response(description="List of task instances"),
            500: "Failed",
        },
    )
    @object_access_required(may_read_dag_runs)
    def retrieve(self, request, dag_id=None, dag_run_id=None):
        if (bad := _bad_run_id(dag_run_id)) is not None:
            return bad
        airflow_response = get_airflow_client().get(f"/dags/{dag_id}/dagRuns/{dag_run_id}/taskInstances")

        if airflow_response.ok:
            airflow_json = airflow_response.json().get("task_instances", [])
            tasks = []
            # At most RUNS_PAGE_MAX * 2 tasks: an assistant reads this, and the answer is bounded.
            for task in airflow_json[: RUNS_PAGE_MAX * 2]:
                tasks.append(
                    {
                        "task_id": task.get("task_id"),
                        "state": task.get("state"),
                        "start_date": task.get("start_date"),
                    }
                )

            return Response({"tasks": tasks}, status=status.HTTP_200_OK)
        else:
            return Response({"status": "failed"}, status=airflow_response.status_code)

    @swagger_auto_schema(
        operation_summary="Get task log for a process chain run",
        operation_description="Returns the log output of a specific task within a DAG run.",
        tags=["Processes"],
        responses={
            200: openapi.Schema(type=openapi.TYPE_OBJECT, properties={"log": openapi.Schema(type=openapi.TYPE_STRING)}),
            500: "Failed",
        },
    )
    @object_access_required(may_access_dag)
    def get_task_log(self, request, dag_id=None, task_id=None, dag_run_id=None):
        """Fetch the log of a specific task in a process chain"""
        if (bad := _bad_run_id(dag_run_id)) is not None:
            return bad
        if not validation.is_safe_task_id(task_id):
            return Response({"status": "failed", "message": "The task id is not valid"}, status=400)
        try:
            airflow_response = get_airflow_client().get_task_log(dag_id, dag_run_id, task_id)

            if airflow_response.ok:
                return Response(
                    {"log": task_log_text(airflow_response)},
                    status=status.HTTP_200_OK,
                )
            else:
                return Response(
                    {"status": "failed", "message": "Failed to fetch task log"}, status=airflow_response.status_code
                )
        except Exception as e:
            return Response({"status": "failed", "message": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

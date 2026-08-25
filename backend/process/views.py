import logging
import os
import re
from datetime import datetime
from typing import Tuple, Union

import requests
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.viewsets import ViewSet

from utils.decorators import object_access_required
from utils.keycloak_auth import get_current_user, get_current_user_profile, get_keycloak_admin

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
    if not dag_id:
        return False

    current_user = get_current_user(request)
    if not current_user:
        return False
    profile = get_current_user_profile(current_user["id"])
    user_name = profile.get("username") if profile else None
    if not user_name:
        return False

    airflow_response = requests.get(
        f"{AirflowInstance.url}/dags/{dag_id}",
        auth=(AirflowInstance.username, AirflowInstance.password),
    )
    if not airflow_response.ok:
        # Unknown DAG, or Airflow cannot answer. Either way the decision
        # cannot be established, so it is a denial and not a pass through.
        return False

    return user_name in (airflow_response.json().get("owners") or [])


class AirflowInstance:
    url = os.getenv("AIRFLOW_API")
    username = os.getenv("AIRFLOW_USER")
    password = os.getenv("AIRFLOW_PASSWORD")


SupersetUrl = os.getenv("SUPERSET_PUBLIC_URL")


class DagDTO:
    factory_id = "FACTORY"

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
    ):
        self.owner = owner
        self.description = description
        self.user_id = user_id
        self.dag_id = dag_id
        self.dag_display_name = dag_display_name
        self.date = date
        self.schedule_interval = schedule_interval
        self.pipeline_name = pipeline_name


class Dag:
    def __init__(
        self,
        name,
        dag_id,
        dag_display_name,
        data_source_name,
        start_date,
        schedule_interval,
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
        self.schedule_interval = schedule_interval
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
            500: "Failed",
        },
    )
    @object_access_required(may_access_dag)
    def retrieve_tasks(self, request, dag_id=None):
        """Get process pipeline"""
        route = f"{AirflowInstance.url}/dags/{dag_id}/tasks"
        airflow_response = requests.get(
            route,
            auth=(AirflowInstance.username, AirflowInstance.password),
        )

        if airflow_response.ok:
            airflow_json = airflow_response.json()["tasks"]
            for task in airflow_json:
                if task["operator_name"] == "HopPipelineOperator":
                    return Response(
                        {"pipeline": task["task_id"]},
                        status=status.HTTP_200_OK,
                    )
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

    keycloak_scopes = {
        "GET": "process:read",
        "POST": "process:add",
        "PUT": "process:run",
        "DELETE": "process:delete",
    }

    def __init__(self):
        self.permitted_characters_regex = re.compile(r'^[^\s!@#$%^&*()+=[\]{}\\|;:\'",<>/?]*$')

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
                airflow_dags_response = requests.get(
                    f"{AirflowInstance.url}/dags",
                    auth=(AirflowInstance.username, AirflowInstance.password),
                    params={"dag_id_pattern": query},
                )
            else:
                airflow_dags_response = requests.get(
                    f"{AirflowInstance.url}/dags",
                    auth=(AirflowInstance.username, AirflowInstance.password),
                )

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
            # Create DagDTO object
            # Object contains config that will be passed to the dag factory to create new dag from templates
            current_user = get_current_user(request)
            owner_id = current_user["id"]
            keycloak_admin = get_keycloak_admin()
            try:
                # Get owner details
                owner_info = keycloak_admin.get_user(owner_id)
                owner_name = owner_info.get("username")
                if owner_name is None:
                    return Response({"error": "Owner username not found in Keycloak"}, status=status.HTTP_404_NOT_FOUND)
            except Exception as e:
                return Response(
                    {"error": f"Failed to fetch user details from Keycloak: {str(e)}"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )
            # Ensure schedule_interval is properly formatted
            schedule_interval = request.data.get("schedule_interval")
            if not schedule_interval or schedule_interval.lower() == "none":
                schedule_interval = None

            new_dag_config = DagDTO(
                owner=owner_name,
                description=request.data["description"],
                user_id=owner_id,
                dag_display_name=request.data["name"],
                dag_id=request.data["id"],
                pipeline_name=request.data["pipeline"],
                schedule_interval=schedule_interval,
                date=datetime.fromisoformat(request.data["date"]),
            )
            if not self.permitted_characters_regex.search(new_dag_config.dag_id):
                return Response(
                    {"status": "failed", "message": "DAG ID contains unpermitted characters"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if not self.permitted_characters_regex.search(new_dag_config.pipeline_name):
                return Response(
                    {"status": "failed", "message": "Pipeline name contains unpermitted characters"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Checks if the process chain already exists or not
            route = f"{AirflowInstance.url}/dags/{new_dag_config.dag_id}"

            airflow_response = requests.get(route, auth=(AirflowInstance.username, AirflowInstance.password))

            if airflow_response.ok:
                return Response(
                    {"message": "process chain already created"},
                    status=status.HTTP_409_CONFLICT,
                )

            # Run factory by passing config to create a process chain
            airflow_internal_url = AirflowInstance.url.removesuffix("/api/v1")
            pipeline_name_id = new_dag_config.pipeline_name.encode("idna").decode()

            # Get use_existing_pipeline from request, default to False if not provided
            use_existing_pipeline = request.data.get("use_existing_pipeline", False)

            # Prepare DAG configuration
            dag_conf = {
                "owner": f"{new_dag_config.owner}",
                "description": f"{new_dag_config.description}",
                "user_id": f"{new_dag_config.user_id}",
                "dag_id": f"{new_dag_config.dag_id}",
                "dag_display_name": f"{new_dag_config.dag_display_name}",
                "date": f"{new_dag_config.date.year}, {new_dag_config.date.month}, {new_dag_config.date.day}",
                "schedule_interval": f"{new_dag_config.schedule_interval}",
                "pipeline_display_name": f"{new_dag_config.pipeline_name}.hpl",  # task display name
                "pipeline_name": f"{pipeline_name_id}.hpl",  # represents task id
                "use_existing_pipeline": str(use_existing_pipeline).lower(),
            }

            airflow_response = requests.post(
                f"{airflow_internal_url}/factory",
                auth=(AirflowInstance.username, AirflowInstance.password),
                json={"dag_conf": dag_conf},
            )

            if airflow_response.ok:
                return Response({"status": "success"}, status=status.HTTP_201_CREATED)
            else:
                logger.error(f"Airflow API failed: {airflow_response.status_code} {airflow_response.text}")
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
    @object_access_required(may_access_dag)
    def retrieve(self, request, dag_id=None):
        """Get a dag"""
        route = f"{AirflowInstance.url}/dags/{dag_id}"
        airflow_response = requests.get(
            route,
            auth=(AirflowInstance.username, AirflowInstance.password),
        )
        if airflow_response.ok:
            airflow_json = airflow_response.json()
            airflow_json["latest_dag_run_status"] = self._get_latest_dag_run_status(dag_id)
            return Response(
                airflow_json,
                status=status.HTTP_200_OK,
            )
        else:
            return Response({"status": "failed"}, status=airflow_response.status_code)

    @swagger_auto_schema(
        operation_summary="Update process chain pipeline",
        operation_description="Updates the pipeline associated with a process chain DAG via the Airflow factory API.",
        tags=["Processes"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["old_pipeline", "new_pipeline"],
            properties={
                "old_pipeline": openapi.Schema(type=openapi.TYPE_STRING),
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
        old_pipeline = request.data["old_pipeline"]
        new_pipeline = request.data["new_pipeline"]

        airflow_internal_url = AirflowInstance.url.removesuffix("/api/v1")
        airflow_response = requests.put(
            f"{airflow_internal_url}/factory",
            auth=(AirflowInstance.username, AirflowInstance.password),
            json={
                "old_pipeline": f"{old_pipeline}",
                "new_pipeline": f"{new_pipeline}",
                "dag": f"{dag_id}",
            },
        )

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
        route = f"{AirflowInstance.url}/dags/{dag_id}"

        airflow_response = requests.get(route, auth=(AirflowInstance.username, AirflowInstance.password))
        is_paused = airflow_response.json()["is_paused"]

        airflow_response = requests.patch(
            route,
            auth=(AirflowInstance.username, AirflowInstance.password),
            json={"is_paused": not is_paused},
        )

        if airflow_response.ok:
            return Response({"status": "success"})
        else:
            return Response({"status": "failed"}, status=airflow_response.status_code)

    def _augment_dag(self, dag):
        airflow_start_date_response = requests.get(
            f"{AirflowInstance.url}/dags/{dag['dag_id']}/details",
            auth=(AirflowInstance.username, AirflowInstance.password),
        )
        dataset_info_success, dataset_info = self._get_dataset_info_internal(dag["dag_id"])
        augmentedDag = Dag(
            dag["dag_id"],
            dag["dag_id"],
            dag["dag_id"],
            dag["dag_display_name"],
            airflow_start_date_response.json()["start_date"],
            dag["schedule_interval"],
            dag["is_paused"],
            dag["description"],
            dag["last_parsed_time"],
            dag["next_dagrun"],
            dataset_info_success,
            dataset_info[0] if dataset_info is not None else None,
            dataset_info[1] if dataset_info is not None else None,
        ).__dict__

        return augmentedDag

    def _dag_has_task(self, dag, taskId):
        result = False
        route = f"{AirflowInstance.url}/dags/{dag['dag_id']}/tasks"
        airflow_dag_tasks_response = requests.get(
            route,
            auth=(AirflowInstance.username, AirflowInstance.password),
        )
        if airflow_dag_tasks_response.ok:
            airflow_json = airflow_dag_tasks_response.json()["tasks"]
            for task in airflow_json:
                if (task["operator_name"] == "HopPipelineOperator") and (task["task_id"] == f"{taskId}.hpl"):
                    result = True
        return airflow_dag_tasks_response, result

    def _get_dataset_info_internal(self, dag_id) -> Tuple[bool, Union[Tuple[int, str], None]]:
        route = f"{AirflowInstance.url}/dags/{dag_id}/dagRuns"

        get_runs_response = requests.get(route, auth=(AirflowInstance.username, AirflowInstance.password))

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
        get_dataset_id_route = f"{AirflowInstance.url}/dags/{dag_id}/dagRuns/{last_run_id}/taskInstances/link_dataset_to_superset/xcomEntries/superset_dataset_id"
        get_dataset_id_response = requests.get(
            get_dataset_id_route, auth=(AirflowInstance.username, AirflowInstance.password)
        )
        get_dataset_url_route = f"{AirflowInstance.url}/dags/{dag_id}/dagRuns/{last_run_id}/taskInstances/link_dataset_to_superset/xcomEntries/superset_dataset_url"
        get_dataset_url_response = requests.get(
            get_dataset_url_route, auth=(AirflowInstance.username, AirflowInstance.password)
        )

        if not (get_dataset_id_response.ok and get_dataset_url_response.ok):
            return [False, None]

        dataset_id = int(get_dataset_id_response.json()["value"])
        dataset_url = get_dataset_url_response.json()["value"]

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
    @object_access_required(may_access_dag)
    def get_dataset_info(self, request, dag_id) -> Response:
        success, dataset = self._get_dataset_info_internal(dag_id)
        if not success:
            return Response({"status": "failed"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        return Response(
            {"status": "success", "dataset": None if dataset is None else {"id": dataset[0], "url": dataset[1]}},
            status=status.HTTP_200_OK,
        )

    def _get_latest_dag_run_status(self, dag_id):
        route = f"{AirflowInstance.url}/dags/{dag_id}/dagRuns"
        airflow_response = requests.get(
            route,
            auth=(AirflowInstance.username, AirflowInstance.password),
        )

        if not airflow_response.ok:
            return None

        dag_runs = airflow_response.json().get("dag_runs", [])
        if not dag_runs:
            return None

        # Sort dagRuns by execution date
        dag_runs = sorted(dag_runs, key=lambda x: x["execution_date"], reverse=True)
        return dag_runs[0].get("state") if dag_runs else None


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
    @object_access_required(may_access_dag)
    def list(self, request, dag_id=None):
        """Listing the dag-runs of a specific dag"""
        dag_runs = []
        limit = int(request.query_params.get("limit", 5))
        offset = int(request.query_params.get("offset", 0))
        state_filter = request.query_params.get("state")

        params = {"limit": limit, "offset": offset, "order_by": "-execution_date"}
        if state_filter:
            params["state"] = state_filter

        route = f"{AirflowInstance.url}/dags/{dag_id}/dagRuns"
        airflow_response = requests.get(
            route,
            auth=(AirflowInstance.username, AirflowInstance.password),
            params=params,
        )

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
            500: "Failed",
        },
    )
    @object_access_required(may_access_dag)
    def create(self, request, dag_id=None):
        """Endpoint to create a dag-run: run the dag"""
        route = f"{AirflowInstance.url}/dags/{dag_id}/dagRuns"
        airflow_response = requests.post(
            route,
            auth=(AirflowInstance.username, AirflowInstance.password),
            json={},
        )

        if airflow_response.ok:
            return Response({"status": "success"}, status=status.HTTP_201_CREATED)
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
        """Cancel a queued dag run by marking it as failed in Airflow"""
        route = f"{AirflowInstance.url}/dags/{dag_id}/dagRuns/{dag_run_id}"
        airflow_response = requests.patch(
            route,
            auth=(AirflowInstance.username, AirflowInstance.password),
            json={"state": "failed"},
        )
        if airflow_response.ok:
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
    @object_access_required(may_access_dag)
    def retrieve(self, request, dag_id=None, dag_run_id=None):
        route = f"{AirflowInstance.url}/dags/{dag_id}/dagRuns/{dag_run_id}/taskInstances"
        airflow_response = requests.get(
            route,
            auth=(AirflowInstance.username, AirflowInstance.password),
        )

        if airflow_response.ok:
            airflow_json = airflow_response.json()["task_instances"]
            tasks = []
            for task in airflow_json:
                tasks.append(
                    {
                        "task_id": task["task_id"],
                        "state": task["state"],
                        "start_date": task["start_date"],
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
        try:
            route = f"{AirflowInstance.url}/dags/{dag_id}/dagRuns/{dag_run_id}/taskInstances/{task_id}/logs/1"
            airflow_response = requests.get(
                route,
                auth=(AirflowInstance.username, AirflowInstance.password),
            )

            if airflow_response.ok:
                return Response({"log": airflow_response.text}, status=status.HTTP_200_OK)
            else:
                return Response(
                    {"status": "failed", "message": "Failed to fetch task log"}, status=airflow_response.status_code
                )
        except Exception as e:
            return Response({"status": "failed", "message": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

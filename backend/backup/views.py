import logging
import os
import re
import uuid
from typing import List

import requests
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework import status
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.viewsets import ViewSet

from core.permissions import IsKeycloakAuthenticated
from core.request_id import get_request_id
from utils.airflow import (
    dag_next_run,
    dag_run_sort_key,
    dag_schedule_summary,
    get_backup_airflow_client,
    task_log_text,
)
from utils.audit_logger import audit_logger
from utils.keycloak_auth import get_current_user

# Base URL for the backup files API (running in the separate backups container)
# Defaults to the docker-compose service name reachable on the default network
BACKUP_FILES_API_BASE = os.getenv("BACKUP_FILES_API", "http://backup-api:5000")

logger = logging.getLogger(__name__)

BACKUP_AUDIT_NAMESPACE = uuid.uuid5(uuid.NAMESPACE_URL, "speedymesh:backup-audit")


def _backup_audit_resource_id(dag_id: str) -> uuid.UUID:
    return uuid.uuid5(BACKUP_AUDIT_NAMESPACE, f"dag:{dag_id}")


def _request_id(request) -> str:
    return getattr(request, "request_id", None) or get_request_id()


class IsBackupSuperAdmin(BasePermission):
    def has_permission(self, request, view):
        try:
            current_user = get_current_user(request)
            roles = current_user.get("roles") if isinstance(current_user, dict) else None
            allowed = isinstance(roles, (list, tuple, set)) and "super_admin" in roles
            if not allowed:
                logger.warning("Backup access denied; super_admin role required.")
            return allowed
        except Exception as exc:
            # The class name only: the message can carry a token or user data.
            logger.warning("Backup permission check failed with %s; access denied.", type(exc).__name__)
            return False


class Dag:
    def __init__(
        self,
        name,
        dag_id,
        dag_display_name,
        start_date,
        schedule,
        status,
        description,
        last_parsed_time,
        next_dagrun,
    ):
        self.name = name
        self.dag_id = dag_id
        self.dag_display_name = dag_display_name
        self.start_date = (start_date,)
        self.schedule = schedule
        self.status = status
        self.description = description
        self.last_parsed_time = last_parsed_time
        self.next_dagrun = next_dagrun


class DagRun:
    def __init__(self, dag_id, dag_run_id, state):
        self.dag_id = dag_id
        self.dag_run_id = dag_run_id
        self.state = state


class BackupView(ViewSet):
    """
    This view handles Dag logic
        - list:
            Method: GET
            *** This method returns the list of dags ***
        - retrieve:
            Method: GET
            *** This method returns details of a specific dag ***
    """

    keycloak_scopes = {
        "GET": "user:read",
        "PUT": "user:add",
    }
    permission_classes = [IsKeycloakAuthenticated, IsBackupSuperAdmin]

    @swagger_auto_schema(
        operation_summary="List backup DAGs",
        operation_description="Returns all backup DAGs from Airflow. Only accessible to super_admins.",
        tags=["Backups"],
        responses={
            200: openapi.Response(description="List of backup DAGs"),
            403: openapi.Response(description="Forbidden"),
            500: openapi.Response(description="Internal server error"),
        },
    )
    def list(self, request):
        """List all backup DAGs (only accessible to super_admins)"""
        try:
            # Validate Airflow base URL configuration
            airflow = get_backup_airflow_client()
            if not airflow.is_configured:
                return Response(
                    {
                        "status": "failed",
                        "message": "AIRFLOW_BACKUP_API is not configured with a valid URL (e.g., http://backup-webserver:8080/api/v1).",
                    },
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

            query = request.GET.get("query")
            taskId = request.GET.get("taskId")

            backups = []
            params = {"dag_id_pattern": query} if query else {}

            airflow_dags_response = airflow.get("/dags", params=params)

            if airflow_dags_response.ok:
                airflow_json = airflow_dags_response.json().get("dags", [])
                for dag in airflow_json:
                    if taskId:
                        airflow_dag_tasks_response, dag_has_task = self._dag_has_task(dag, taskId)
                        if airflow_dag_tasks_response.ok and not dag_has_task:
                            continue

                    latest_dag_run_status = self._get_latest_dag_run_status(dag["dag_id"])
                    augmentedDag = self._augment_dag(dag)
                    if augmentedDag is None:
                        continue
                    augmentedDag["latest_dag_run_status"] = latest_dag_run_status
                    backups.append(augmentedDag)

                return Response({"dags": backups}, status=status.HTTP_200_OK)
            else:
                return Response(
                    {"status": "failed", "message": "Internal Server Error"}, status=airflow_dags_response.status_code
                )

        except Exception as e:
            return Response({"status": "failed", "message": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @swagger_auto_schema(
        operation_summary="Enable or disable a backup DAG",
        operation_description="Toggles the paused state of a backup DAG in Airflow.",
        tags=["Backups"],
        responses={
            200: openapi.Response(description="Status toggled successfully"),
            400: openapi.Response(description="Failed to toggle status"),
        },
    )
    def partial_update(self, request, dag_id=None):
        """
        Endpoint to enable, disable backup
        """
        airflow = get_backup_airflow_client()
        airflow_response = airflow.get(f"/dags/{dag_id}")
        if not airflow_response.ok:
            return Response({"status": "failed"}, status=airflow_response.status_code)
        try:
            is_paused = airflow_response.json()["is_paused"]
        except (KeyError, TypeError, ValueError):
            return Response({"status": "failed"}, status=status.HTTP_502_BAD_GATEWAY)

        new_is_paused = not is_paused
        airflow_response = airflow.patch(f"/dags/{dag_id}", json={"is_paused": new_is_paused})

        if not airflow_response.ok:
            return Response({"status": "failed"}, status=airflow_response.status_code)

        if new_is_paused:
            audit_logger.log_event(
                event_type="BACKUP_PAUSED",
                resource_type="backup",
                resource_id=_backup_audit_resource_id(dag_id),
                request=request,
                metadata={"dag_id": dag_id, "is_paused": True, "request_id": _request_id(request)},
            )
        else:
            audit_logger.log_event(
                event_type="BACKUP_RESUMED",
                resource_type="backup",
                resource_id=_backup_audit_resource_id(dag_id),
                request=request,
                metadata={"dag_id": dag_id, "is_paused": False, "request_id": _request_id(request)},
            )
        return Response({"status": "success"})

    def _augment_dag(self, dag):
        # Get the start date from Airflow details endpoint
        try:
            airflow_start_date_response = get_backup_airflow_client().get(f"/dags/{dag['dag_id']}/details")

            # Check if the response is valid
            if not airflow_start_date_response.ok:
                return None

            start_date = airflow_start_date_response.json().get("start_date", None)
            schedule = dag_schedule_summary(dag) or "@once"
            status = not dag.get("is_paused", True)
            active = dag.get("is_active", True)
            next_dagrun = dag_next_run(dag)

            augmentedDag = {
                "name": dag.get("dag_id", ""),
                "dag_id": dag.get("dag_id", ""),
                "dag_display_name": dag.get("dag_display_name", dag.get("dag_id", "")),
                "start_date": [start_date] if start_date else [None],
                "schedule": schedule,
                "status": status,
                "active": active,
                "description": dag.get("description", ""),
                "last_parsed_time": dag.get("last_parsed_time", ""),
                "next_dagrun": next_dagrun,
            }

            return augmentedDag

        except Exception:
            return None

    def _get_latest_dag_run_status(self, dag_id):
        try:
            airflow_response = get_backup_airflow_client().get(f"/dags/{dag_id}/dagRuns")

            if not airflow_response.ok:
                return None

            dag_runs = airflow_response.json().get("dag_runs", [])
            if not dag_runs:
                return None

            # Sort dagRuns newest first (see utils.airflow.dag_run_sort_key —
            # tolerates both the v1 execution_date and the v2 run_after fields).
            dag_runs = sorted(dag_runs, key=dag_run_sort_key, reverse=True)
            return dag_runs[0].get("state") if dag_runs else None
        except Exception:
            return None


class BackupRunView(ViewSet):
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
        "GET": "user:read",
        "POST": "user:add",
    }
    permission_classes = [IsKeycloakAuthenticated, IsBackupSuperAdmin]

    @swagger_auto_schema(
        operation_summary="List backup DAG runs",
        operation_description="Returns the last 5 DAG runs for a given backup DAG.",
        tags=["Backups"],
        responses={
            200: openapi.Response(description="List of DAG runs"),
            400: openapi.Response(description="Failed to retrieve DAG runs"),
        },
    )
    def list(self, request, dag_id=None):
        """Listing the dag-runs of a specific dag"""
        dag_runs = []

        airflow_response = get_backup_airflow_client().get(
            f"/dags/{dag_id}/dagRuns",
            params={"limit": 5, "order_by": "-execution_date"},
        )

        airflow_json = airflow_response.json()["dag_runs"]
        if airflow_response.ok:
            for dag_run in airflow_json:
                dag_runs.append(
                    DagRun(
                        dag_id=dag_run["dag_id"],
                        dag_run_id=dag_run["dag_run_id"],
                        state=dag_run["state"],
                    ).__dict__
                )
            return Response({"dag_runs": dag_runs}, status=status.HTTP_200_OK)
        else:
            return Response({"status": "failed"}, status=airflow_response.status_code)

    @swagger_auto_schema(
        operation_summary="Trigger a backup or restore DAG run",
        operation_description="Creates a new DAG run (triggers the backup or restore). Only super_admins can trigger restores. Accepts an optional `backup_date` (YYYY-MM-DD) for restore DAGs.",
        tags=["Backups"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            properties={
                "backup_date": openapi.Schema(
                    type=openapi.TYPE_STRING,
                    description="Date of the backup to restore (YYYY-MM-DD). Only valid for restore DAGs.",
                ),
            },
        ),
        responses={
            201: openapi.Response(description="DAG run triggered successfully"),
            400: openapi.Response(description="Invalid request"),
            403: openapi.Response(description="Forbidden"),
        },
    )
    def create(self, request, dag_id=None):
        """Endpoint to create a dag-run: run the dag.
        Accepts optional backup_date in the request body to restore a specific backup.
        Only super_admins are allowed to trigger restores.
        """
        try:
            body = request.data or {}
            backup_date = body.get("backup_date")  # expected format YYYY-MM-DD per filename convention

            payload = {"conf": {}}
            if backup_date:
                # Backup selection should only be allowed for RESTORE DAGs
                if not dag_id or not str(dag_id).startswith("restore_"):
                    return Response(
                        {
                            "status": "failed",
                            "message": "backup_date is only supported for restoration DAGs (dag_id must start with 'restore_').",
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                # Validate format
                if not re.match(r"^\d{4}-\d{2}-\d{2}$", backup_date):
                    return Response(
                        {"status": "failed", "message": "Invalid backup_date format. Expected YYYY-MM-DD"},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                # Validate file existence in known backup directory (best-effort)
                service = BackupFilesView.SERVICE_DIR_MAP.get(dag_id)  # type: ignore[attr-defined]
                if service:
                    base_dir = os.getenv(service["env"], service["default"])  # type: ignore[index]
                    # Only validate if directory is accessible from this service
                    if base_dir and os.path.isdir(base_dir):
                        pattern = re.compile(service["pattern"])  # type: ignore[index]
                        expected_candidates = [name for name in os.listdir(base_dir) if pattern.match(name)]
                        date_exists = any(item for item in expected_candidates if backup_date in item)
                        if not date_exists:
                            return Response(
                                {"status": "failed", "message": f"Backup for date {backup_date} not found."},
                                status=status.HTTP_400_BAD_REQUEST,
                            )
                payload["conf"]["backup_date"] = backup_date

            airflow_response = get_backup_airflow_client().post(f"/dags/{dag_id}/dagRuns", json=payload)

            if airflow_response.ok:
                # Log audit event (optional requirement)
                try:
                    audit_logger.log_event(
                        event_type="SYSTEM_RESTORE_TRIGGERED",
                        resource_type="backup",
                        resource_id=uuid.uuid4(),
                        request=request,
                        metadata={"dag_id": dag_id, "backup_date": backup_date},
                    )
                except Exception:
                    pass
                return Response({"status": "success"}, status=status.HTTP_201_CREATED)
            else:
                msg = None
                try:
                    msg = airflow_response.json()
                except Exception:
                    msg = airflow_response.text
                return Response({"status": "failed", "message": msg}, status=airflow_response.status_code)
        except Exception as e:
            return Response({"status": "failed", "message": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @swagger_auto_schema(
        operation_summary="Get task instances for a backup DAG run",
        operation_description="Returns all task instances and their states for a specific backup DAG run.",
        tags=["Backups"],
        responses={
            200: openapi.Response(description="List of task instances"),
            400: openapi.Response(description="Failed to retrieve task instances"),
        },
    )
    def retrieve(self, request, dag_id=None, dag_run_id=None):
        airflow_response = get_backup_airflow_client().get(f"/dags/{dag_id}/dagRuns/{dag_run_id}/taskInstances")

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
        operation_summary="Get task log for a backup DAG run",
        operation_description="Returns the log output of a specific task within a backup DAG run.",
        tags=["Backups"],
        responses={
            200: openapi.Response(description="Task log text"),
            400: openapi.Response(description="Failed to fetch task log"),
        },
    )
    def get_task_log(self, request, dag_id=None, task_id=None, dag_run_id=None):
        """Fetch the log of a specific task in a backup"""
        try:
            airflow_response = get_backup_airflow_client().get_task_log(dag_id, dag_run_id, task_id)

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


class BackupFilesView(APIView):
    """
    List available backup files for a given service DAG (super_admin only).
    Returns a list of items with filename, date (YYYY-MM-DD), and absolute_path if available.
    """

    keycloak_scopes = {
        "GET": "user:read",
    }
    permission_classes = [IsKeycloakAuthenticated, IsBackupSuperAdmin]

    # Map dag_id (service) to environment variables and default directories inside the repo for dev
    SERVICE_DIR_MAP = {
        "restore_airflow_db": {
            "env": "AIRFLOW_BACKUP_DIR",
            "default": os.path.normpath(
                os.path.join(
                    os.path.dirname(os.path.dirname(os.path.dirname(__file__))),
                    "..",
                    "backups",
                    "airflow_db",
                    "backup_airflow",
                )
            ),
            "pattern": r"backup_(\d{4}-\d{2}-\d{2})_airflow_db\.tar\.gz",
        },
        "restore_keycloak_db": {
            "env": "KEYCLOAK_BACKUP_DIR",
            "default": os.path.normpath(
                os.path.join(
                    os.path.dirname(os.path.dirname(os.path.dirname(__file__))),
                    "..",
                    "backups",
                    "keycloak_db",
                    "backup_keycloak",
                )
            ),
            "pattern": r"backup_(\d{4}-\d{2}-\d{2})_keycloak-pg\.tar\.gz",
        },
        "restore_backend_db": {
            "env": "BACKEND_BACKUP_DIR",
            "default": os.path.normpath(
                os.path.join(
                    os.path.dirname(os.path.dirname(os.path.dirname(__file__))),
                    "..",
                    "backups",
                    "backend_db",
                    "backup_backend",
                )
            ),
            "pattern": r"backup_(\d{4}-\d{2}-\d{2})_backend_db\.tar\.gz",
        },
        "restore_minio_db": {
            "env": "MINIO_BACKUP_DIR",
            "default": os.path.normpath(
                os.path.join(
                    os.path.dirname(os.path.dirname(os.path.dirname(__file__))),
                    "..",
                    "backups",
                    "minio_db",
                    "backup_minio",
                )
            ),
            "pattern": r"backup_(\d{4}-\d{2}-\d{2})_minio_db\.tar\.gz",
        },
        "restore_superset_db": {
            "env": "SUPERSET_BACKUP_DIR",
            "default": os.path.normpath(
                os.path.join(
                    os.path.dirname(os.path.dirname(os.path.dirname(__file__))),
                    "..",
                    "backups",
                    "superset_db",
                    "backup_superset",
                )
            ),
            "pattern": r"backup_(\d{4}-\d{2}-\d{2})_superset_db\.tar\.gz",
        },
        "restore_clickhouse_db": {
            "env": "CLICKHOUSE_BACKUP_DIR",
            "default": os.path.normpath(
                os.path.join(
                    os.path.dirname(os.path.dirname(os.path.dirname(__file__))),
                    "..",
                    "backups",
                    "clickhouse_db",
                    "backup_clickhouse",
                )
            ),
            "pattern": r"backup_(\d{4}-\d{2}-\d{2})_clickhouse_db\.tar\.gz",
        },
    }

    @swagger_auto_schema(
        operation_summary="List available backup files for all services",
        operation_description="Return all available .tar.gz backup files for all supported services in a single response. This endpoint queries the backup-api container; if unavailable, it falls back to a local filesystem scan (if mounted).",
        tags=["Backups"],
        responses={
            200: openapi.Schema(
                type=openapi.TYPE_OBJECT,
                properties={
                    "files_by_service": openapi.Schema(
                        type=openapi.TYPE_OBJECT,
                        additional_properties=openapi.Schema(
                            type=openapi.TYPE_ARRAY,
                            items=openapi.Schema(
                                type=openapi.TYPE_OBJECT,
                                properties={
                                    "filename": openapi.Schema(type=openapi.TYPE_STRING, description="Backup filename"),
                                    "date": openapi.Schema(
                                        type=openapi.TYPE_STRING,
                                        description="Date extracted from filename in YYYY-MM-DD",
                                    ),
                                    "path": openapi.Schema(
                                        type=openapi.TYPE_STRING, description="Absolute path on the backups container"
                                    ),
                                },
                            ),
                        ),
                        description="Mapping of service key to its list of backup files (sorted by date desc)",
                    )
                },
            ),
            403: openapi.Response(description="Forbidden"),
            500: openapi.Response(description="Internal error"),
        },
        security=[{"Bearer": []}],
    )
    def get(self, request):
        try:
            # Prefer calling the backup-api aggregate endpoint
            try:
                api_resp = requests.get(f"{BACKUP_FILES_API_BASE}/files", timeout=6)
                if api_resp.ok:
                    data = api_resp.json() or {}
                    files_by_service = data.get("files_by_service", {})
                    # Best-effort ensure each list is sorted by date desc
                    try:
                        for v in files_by_service.values():
                            if isinstance(v, list):
                                v.sort(key=lambda x: x.get("date", ""), reverse=True)
                    except Exception:
                        pass
                    return Response({"files_by_service": files_by_service}, status=status.HTTP_200_OK)
            except Exception:
                pass

            # Fallback: Local filesystem scan for all services (if backups are mounted into backend)
            files_by_service: dict = {}
            for svc_key, cfg in self.SERVICE_DIR_MAP.items():
                base_dir = os.getenv(cfg["env"], cfg["default"])  # type: ignore[index]
                pattern = re.compile(cfg["pattern"])  # type: ignore[index]
                items: List[dict] = []
                try:
                    if base_dir and os.path.isdir(base_dir):
                        for name in os.listdir(base_dir):
                            if not name.endswith(".tar.gz"):
                                continue
                            m = pattern.match(name)
                            if not m:
                                continue
                            date_str = m.group(1)
                            full_path = os.path.join(base_dir, name)
                            items.append(
                                {
                                    "filename": name,
                                    "date": date_str,
                                    "path": full_path,
                                }
                            )
                        items.sort(key=lambda x: x["date"], reverse=True)
                except Exception:
                    items = []
                files_by_service[svc_key] = items

            return Response({"files_by_service": files_by_service}, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({"status": "failed", "message": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

from datetime import datetime, date
import requests
import os
import re
import logging
from rest_framework.viewsets import ViewSet
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from typing import Tuple, Union
from utils.keycloak_auth import get_current_user, get_keycloak_admin


class AirflowInstance:
    url = os.getenv("AIRFLOW_BACKUP_API")
    username = os.getenv("AIRFLOW_BACKUP_USER")
    password = os.getenv("AIRFLOW_BACKUP_PASSWORD")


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
        dataset_url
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
    def list(self, request):
            """List all backup DAGs (only accessible to super_admins)"""
            try:
                current_user = get_current_user(request)
                if "super_admin" not in current_user["roles"]:
                    return Response(
                        {"status": "failed", "message": "Forbidden"},
                        status=status.HTTP_403_FORBIDDEN
                    )

                query = request.GET.get("query")
                taskId = request.GET.get("taskId")

                backups = []
                url = f"{AirflowInstance.url}/dags"
                params = {"dag_id_pattern": query} if query else {}

                airflow_dags_response = requests.get(url, auth=(AirflowInstance.username, AirflowInstance.password), params=params)

                if airflow_dags_response.ok:
                    airflow_json = airflow_dags_response.json()["dags"]
                    for dag in airflow_json:
                        if taskId:
                            airflow_dag_tasks_response, dag_has_task = self._dag_has_task(dag, taskId)
                            if airflow_dag_tasks_response.ok and not dag_has_task:
                                continue

                        latest_dag_run_status = self._get_latest_dag_run_status(dag["dag_id"])
                        augmentedDag = self._augment_dag(dag)
                        augmentedDag["latest_dag_run_status"] = latest_dag_run_status
                        backups.append(augmentedDag)

                    return Response({"dags": backups}, status=status.HTTP_200_OK)
                else:
                    return Response({"status": "failed", "message": "Internal Server Error"}, status=airflow_dags_response.status_code)

            except Exception as e:
                return Response({"status": "failed", "message": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    def retrieve(self, request, dag_id=None):
            """Get a DAG (only for super_admins)"""
            current_user = get_current_user(request)
            if "super_admin" not in current_user["roles"]:
                return Response(
                    {"status": "failed", "message": "Forbidden"},
                    status=status.HTTP_403_FORBIDDEN
                )

            route = f"{AirflowInstance.url}/dags/{dag_id}"
            airflow_response = requests.get(route, auth=(AirflowInstance.username, AirflowInstance.password))

            if airflow_response.ok:
                return Response(airflow_response.json(), status=status.HTTP_200_OK)
            else:
                return Response({"status": "failed"}, status=airflow_response.status_code)

    def partial_update(self, request, dag_id=None):
            """Enable/disable a DAG (only for super_admins)"""
            current_user = get_current_user(request)

            if "super_admin" not in current_user["roles"]:
                return Response(
                    {"status": "failed", "message": "Forbidden"},
                    status=status.HTTP_403_FORBIDDEN
                )

            route = f"{AirflowInstance.url}/dags/{dag_id}"
            airflow_response = requests.get(route, auth=(AirflowInstance.username, AirflowInstance.password))

            if airflow_response.ok:
                is_paused = airflow_response.json().get("is_paused", True)
                update_response = requests.patch(route, auth=(AirflowInstance.username, AirflowInstance.password), json={"is_paused": not is_paused})

                if update_response.ok:
                    return Response({"status": "success"})
            return Response({"status": "failed"}, status=update_response.status_code)


    def _augment_dag(self, dag):
        airflow_start_date_response = requests.get(
                            f"{AirflowInstance.url}/dags/{dag['dag_id']}/details",
                            auth=(AirflowInstance.username, AirflowInstance.password),
                        )
        dataset_info_success, dataset_info = self._get_dataset_info_internal(dag['dag_id'])
        augmentedDag= Dag(
                                dag["dag_id"],
                                dag["dag_id"],
                                dag["dag_id"],
                                dag["dag_display_name"],
                                airflow_start_date_response.json()["start_date"],
                                dag["schedule_interval"]["value"],
                                dag["is_paused"],
                                dag["description"],
                                dag["last_parsed_time"],
                                dag["next_dagrun"],
                                dataset_info_success,
                                dataset_info[0] if dataset_info != None else None,
                                dataset_info[1] if dataset_info != None else None
                            ).__dict__

        return augmentedDag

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
        dag_runs = sorted(dag_runs, key=lambda x: x['execution_date'], reverse=True)
        return dag_runs[0].get('state') if dag_runs else None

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
    def list(self, request, dag_id=None):
        """Listing the dag-runs of a specific dag"""
        dag_runs = []

        route = f"{AirflowInstance.url}/dags/{dag_id}/dagRuns"
        airflow_response = requests.get(
            route,
            auth=(AirflowInstance.username, AirflowInstance.password),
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

    def retrieve(self, request, dag_id=None, dag_run_id=None):
        route = (
            f"{AirflowInstance.url}/dags/{dag_id}/dagRuns/{dag_run_id}/taskInstances"
        )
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

    def get_task_log(self, request, dag_id=None, task_id=None, dag_run_id=None):
        """Fetch the log of a specific task in a backup"""
        try:
            route = f"{AirflowInstance.url}/dags/{dag_id}/dagRuns/{dag_run_id}/taskInstances/{task_id}/logs/1"
            airflow_response = requests.get(
                route,
                auth=(AirflowInstance.username, AirflowInstance.password),
            )

            if airflow_response.ok:
                return Response({"log": airflow_response.text}, status=status.HTTP_200_OK)
            else:
                return Response({"status": "failed", "message": "Failed to fetch task log"}, status=airflow_response.status_code)
        except Exception as e:
            return Response({"status": "failed", "message": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


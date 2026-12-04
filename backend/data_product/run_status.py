"""The last run of the process that builds one data product (SPEED-1996, RFC 0016).

Replaces ``batch_dag_status`` for assistants: it answers for one product the caller may
use (consume or own it, or own its process), never for a name taken from the request,
and gives the state and the time of the last run only: no run id, no task, no log.
The link between a product and its process is the name (``process.views.may_read_dag_dataset``).
"""

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from core.permissions import IsKeycloakAuthenticated, IsNotOrganizationAdmin
from process import validation
from process.views import may_access_dag
from utils.airflow import DAG_RUN_ORDER_NEWEST_FIRST, AirflowError, get_airflow_client
from utils.keycloak_auth import DataProductScope, user_has_dp_permission

from .models import DataProduct


def _envelope(request, http_status, code, message, retryable=False):
    return Response(
        {"code": code, "message": message, "request_id": getattr(request, "request_id", None), "retryable": retryable},
        status=http_status,
    )


class DataProductRunStatusView(APIView):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {"GET": "data-product:read"}

    def get(self, request, pk=None):
        product = DataProduct.objects.filter(id=pk).first()
        # One answer for "no such product" and "not yours", so ids cannot be probed.
        if product is None or not self._may_see(request, product):
            return _envelope(request, 403, "FORBIDDEN", "You may not see the runs of this product.")
        dag_id = product.name
        if not validation.is_safe_dag_id(dag_id):
            return Response({"product_id": str(product.id), "process_found": False, "state": None})
        client = get_airflow_client()
        try:
            dag = client.get(f"/dags/{dag_id}")
            if dag.status_code == 404:
                return Response({"product_id": str(product.id), "process_found": False, "state": None})
            if not dag.ok:
                return _envelope(
                    request, 502, "CORE_UNAVAILABLE", "The scheduler could not answer, please retry.", True
                )
            runs = client.get(f"/dags/{dag_id}/dagRuns", params={"order_by": DAG_RUN_ORDER_NEWEST_FIRST, "limit": 1})
        except AirflowError:
            return _envelope(request, 502, "CORE_UNAVAILABLE", "The scheduler could not answer, please retry.", True)
        if not runs.ok:
            return _envelope(request, 502, "CORE_UNAVAILABLE", "The scheduler could not answer, please retry.", True)
        latest = (runs.json().get("dag_runs") or [None])[0]
        return Response(
            {
                "product_id": str(product.id),
                "process_found": True,
                "paused": bool(dag.json().get("is_paused")),
                "state": latest.get("state") if latest else None,
                "last_run_at": (latest.get("end_date") or latest.get("start_date")) if latest else None,
            },
            status=status.HTTP_200_OK,
        )

    @staticmethod
    def _may_see(request, product) -> bool:
        try:
            if user_has_dp_permission(request, str(product.id), DataProductScope.CONSUME):
                return True
            if user_has_dp_permission(request, str(product.id), DataProductScope.OWN):
                return True
        except Exception:
            return False
        return may_access_dag(request, product.name) is True

"""
API layer exposing composed DataHub lineage for data products.
"""

import logging

from django.shortcuts import get_object_or_404
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from data_product.models import DataProduct
from utils.keycloak_auth import DataProductScope, user_has_dp_permission

from .datahub_client import DataHubNotConfigured
from .lineage import LineageService

logger = logging.getLogger(__name__)

_LINEAGE_RESPONSE = openapi.Response(
    description="Composed end-to-end lineage for the data product.",
    examples={
        "application/json": {
            "data_product": {
                "id": "8f1c...",
                "name": "workingproduct1",
                "version": "1.0.0",
                "domain": None,
                "owner": {"id": "...", "name": "..."},
                "schedule_interval": "@daily",
                "tags": [],
            },
            "lineage": {
                "flow": ["airflow", "minio", "clickhouse", "backend_db", "superset"],
                "nodes": [
                    {
                        "stage": "clickhouse",
                        "layer": "analytical",
                        "platform": "clickhouse",
                        "entity_type": "dataset",
                        "urn": "urn:li:dataset:(urn:li:dataPlatform:clickhouse,default.workingproduct1,PROD)",
                        "exists_in_datahub": True,
                        "technical": {"schema": [{"name": "Cases", "type": "NumberType"}]},
                        "context": {"database": "default", "table": "workingproduct1"},
                    }
                ],
                "edges": [
                    {
                        "upstream": "airflow",
                        "downstream": "minio",
                        "relationship": "ORCHESTRATES_WRITE",
                        "datahub_confirmed": False,
                    },
                ],
                "summary": {
                    "total_stages": 5,
                    "stages_resolved_in_datahub": 3,
                    "complete": True,
                    "datahub_available": True,
                },
            },
        }
    },
)


class _BaseLineageView(APIView):
    keycloak_scopes = {"GET": "data-product:read"}

    def _respond(self, request, data_product):
        if not user_has_dp_permission(request, data_product.id, DataProductScope.VIEW):
            return Response({"message": "Unauthorized"}, status=status.HTTP_403_FORBIDDEN)
        try:
            document = LineageService().build_for_data_product(data_product)
        except DataHubNotConfigured as exc:
            logger.error("DataHub not configured: %s", exc)
            return Response(
                {"error": "DataHub GMS is not configured (DATAHUB_BASE_URL_GMS / DATAHUB_TOKEN_GMS missing)."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response(document, status=status.HTTP_200_OK)


class DataProductLineageView(_BaseLineageView):
    @swagger_auto_schema(
        operation_summary="Get end-to-end lineage for a data product (by id)",
        operation_description=(
            "Returns the complete lineage flow a data product follows across "
            "Airflow, MinIO, ClickHouse, the backend database and Superset, "
            "enriched with technical metadata consumed from DataHub GMS."
        ),
        tags=["Data Lineage"],
        responses={
            200: _LINEAGE_RESPONSE,
            404: "Data product not found",
            503: "DataHub GMS not configured",
        },
    )
    def get(self, request, data_product_id):
        data_product = get_object_or_404(DataProduct, id=data_product_id)
        return self._respond(request, data_product)


class DataProductLineageByNameView(_BaseLineageView):
    @swagger_auto_schema(
        operation_summary="Get end-to-end lineage for a data product (by name)",
        operation_description=(
            "Same as the by-id endpoint but resolves the data product by its "
            "unique name (which is also the identifier used across every "
            "downstream system)."
        ),
        tags=["Data Lineage"],
        responses={
            200: _LINEAGE_RESPONSE,
            404: "Data product not found",
            503: "DataHub GMS not configured",
        },
    )
    def get(self, request, name):
        data_product = get_object_or_404(DataProduct, name=name)
        return self._respond(request, data_product)

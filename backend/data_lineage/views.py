"""
API layer exposing composed DataHub lineage for data products.
"""

import logging
from typing import Callable, Dict, List

from django.shortcuts import get_object_or_404
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from data_contract.visibility import contract_access
from data_product.models import DataProduct
from search import superset
from utils.keycloak_auth import DataProductScope, get_user_dp_permissions, user_has_dp_permission

from .datahub_client import DataHubNotConfigured
from .graph import LineageGraphBuilder, Viewer
from .lineage import LineageService
from .sources import hide_lineage_sources

logger = logging.getLogger(__name__)

# The scope a token must hold for a consumer kind to be listed at all (search.results.SCOPE_OF).
_LIST_SCOPES = {"dashboard": "dashboard:read", "chart": "chart:read"}


def viewer_of(request) -> Viewer:
    """What the caller may see among a product's consumers.

    Charts and dashboards: the token must hold the listing scope and
    Superset must list the asset for the caller, read with the caller's own
    exchanged token exactly as the search reads it. Downstream products: the
    view scope on the product. Nothing else is shown.
    """
    granted = frozenset(getattr(request, "keycloak_scopes", None) or ())

    def listed(kind: str) -> Callable[[List[str]], Dict[str, str]]:
        if _LIST_SCOPES[kind] not in granted:
            return lambda ids: {}
        return lambda ids: superset.listed_among(kind, ids) if ids else {}

    def may_view_product(product_id: str) -> bool:
        try:
            return user_has_dp_permission(request, product_id, DataProductScope.VIEW)
        except Exception:
            # A permission lookup that fails grants nothing.
            logger.warning("View scope lookup on downstream product %s failed; it is left out", product_id)
            return False

    return Viewer(charts=listed("chart"), dashboards=listed("dashboard"), may_view_product=may_view_product)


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
            # The graph read from DataHub (source "datahub"), or the fixed stages above in the same
            # lanes (source "fixed_stages", with the reason). Charts, dashboards and downstream
            # products are only those the caller may see.
            "graph": {
                "source": "datahub",
                "fallback_reason": None,
                "lanes": ["sources", "pipeline", "storage", "product", "consumers"],
                "nodes": [
                    {
                        "id": "urn:li:chart:(superset,12)",
                        "urn": "urn:li:chart:(superset,12)",
                        "lane": "consumers",
                        "type": "chart",
                        "subtype": None,
                        "name": "Cases by week",
                        "platform": "superset",
                        "description": None,
                        "owners": [
                            {
                                "urn": "urn:li:corpuser:amina",
                                "name": "Amina Diallo",
                                "kind": "user",
                                "type": "TECHNICAL_OWNER",
                            }
                        ],
                        "team": {"urn": "urn:li:corpGroup:health-team", "name": "Health Team"},
                        "domain": {"urn": "urn:li:domain:1f2e...", "name": "Health"},
                        "tags": ["measles"],
                        "status": "ok",
                        "last_changed": "2026-10-07T08:00:00+00:00",
                        "portal_url": "/charts/12",
                    }
                ],
                "edges": [
                    {
                        "from": "urn:li:dataProduct:8f1c...",
                        "to": "urn:li:chart:(superset,12)",
                        "relationship": "CONSUMED_BY",
                    }
                ],
                "impact": {"charts": 1, "dashboards": 0, "products": 0},
            },
        }
    },
)


class _BaseLineageView(APIView):
    keycloak_scopes = {"GET": "data-product:read"}

    def _respond(self, request, data_product):
        if not user_has_dp_permission(request, data_product.id, DataProductScope.VIEW):
            return Response({"message": "Unauthorized"}, status=status.HTTP_403_FORBIDDEN)
        readable_contracts = contract_access(request)
        try:
            document = LineageService().build_for_data_product(data_product)
        except DataHubNotConfigured as exc:
            logger.error("DataHub not configured: %s", exc)
            return Response(
                {"error": "DataHub GMS is not configured (DATAHUB_BASE_URL_GMS / DATAHUB_TOKEN_GMS missing)."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        # Resolve the caller's product scopes once, up front, so every consumer of
        # the graph answers the same way and the per-node detail can be stripped
        # for a caller that cannot consume this product.
        consumer_scopes = {DataProductScope.OWN, DataProductScope.EDIT, DataProductScope.CONSUME}
        may_consume = any(
            str(permission.id).lower() == str(data_product.id).lower() and (consumer_scopes & set(permission.scopes))
            for permission in get_user_dp_permissions(request, data_product.id)
        )
        viewer = viewer_of(request)
        viewer.may_read_contract = lambda contract: str(contract.id) in readable_contracts
        viewer.may_consume = may_consume
        document["graph"] = LineageGraphBuilder(viewer=viewer).build(data_product, document)
        # After the graph, which reads the inputs' urns to know which DataHub node each one is.
        hide_lineage_sources(document, viewer)
        if not may_consume:
            self._mask_lineage_nodes(document)
        return Response(document, status=status.HTTP_200_OK)

    def _mask_lineage_nodes(self, document):
        """Strip DataHub-derived detail for a caller who can only view this product.

        Mirrors the validation view's VIEW-vs-consumable split: the topology
        (flow, edges, product data_pipeline, team, description) survives, but every
        node loses its technical.schema and the Hop step loses its parsed detail.
        """
        for node_list in (document.get("lineage", {}).get("nodes", []), document.get("graph", {}).get("nodes", [])):
            for node in node_list:
                technical = node.get("technical")
                if technical is not None:
                    technical["schema"] = []
                stage = node.get("stage")
                if isinstance(stage, str) and stage.startswith("hop_input_"):
                    context = node.get("context")
                    if isinstance(context, dict):
                        for key in ("reference", "transform", "transform_type", "upstream_data_product"):
                            context.pop(key, None)
                elif node.get("subtype") == "hop" or stage == "hop":
                    node.pop("hop", None)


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

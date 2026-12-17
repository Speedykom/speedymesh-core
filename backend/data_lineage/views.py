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
from data_product.agent_access_policy import agent_access_allowed
from data_product.models import DataProduct
from search import superset
from utils.keycloak_auth import DataProductScope, get_user_dp_permissions, user_has_dp_permission

from .datahub_client import DataHubNotConfigured
from .graph import LineageGraphBuilder, Viewer
from .lineage import CLICKHOUSE_DATABASE, LineageService
from .sources import hide_lineage_sources
from .urns import PLATFORM_SPEEDYMESH, dataset_name, dataset_platform, entity_type_from_urn, flow_id

logger = logging.getLogger(__name__)

# The scope a token must hold for a consumer kind to be listed at all (search.results.SCOPE_OF).
_LIST_SCOPES = {"dashboard": "dashboard:read", "chart": "chart:read"}


def _product_named_is_reachable(product_name: str) -> bool:
    """Whether agents may be told about the product of this name; a name no product carries is hidden.

    A table or a logical dataset can outlive a rename of its product, and then still carries the
    product's old name, so a name that matches no product is not known to be public.
    """
    try:
        product = DataProduct.objects.filter(name=product_name).first()
        return False if product is None else bool(agent_access_allowed(str(product.id)))
    except Exception:
        logger.warning("Agent access lookup on a dataset's product failed; it is left out")
        return False


def _may_see_product_table(name: str) -> bool:
    """Whether agents may be told about a ClickHouse table, named ``<database>.<table>``.

    A product's analytical table is named after the product (``urns.clickhouse_dataset_urn``),
    so it is judged like the product. A table of another database is not a product's.
    """
    database, _, table = name.partition(".")
    if database != CLICKHOUSE_DATABASE or not table:
        return True
    return _product_named_is_reachable(table)


def _may_see_logical_dataset(name: str) -> bool:
    """Whether agents may be told about an output port's logical dataset, ``<product>.<port>``
    on the speedymesh platform (``urns.logical_dataset_urn``). It is judged like its product."""
    product_name, _, port = name.rpartition(".")
    if not product_name or not port:
        return False
    return _product_named_is_reachable(product_name)


def viewer_of(request) -> Viewer:
    """What the caller may see among a product's consumers.

    Charts and dashboards: the token must hold the listing scope and
    Superset must list the asset for the caller, read with the caller's own
    exchanged token exactly as the search reads it. Downstream products: the
    view scope on the product, and for an MCP call also agent access to it
    (gate 7 of ADR 2026-10-09 judges the product the call names, not the ones
    its answer mentions). Datasets of products agents may not reach are left out of an MCP
    call's graph, wherever DataHub's own lineage reports them. Nothing else is shown.
    """
    granted = frozenset(getattr(request, "keycloak_scopes", None) or ())

    def listed(kind: str) -> Callable[[List[str]], Dict[str, str]]:
        if _LIST_SCOPES[kind] not in granted:
            return lambda ids: {}
        return lambda ids: superset.listed_among(kind, ids) if ids else {}

    def may_view_product(product_id: str) -> bool:
        try:
            if getattr(request, "mcp", None) is not None and not agent_access_allowed(product_id):
                return False
            return user_has_dp_permission(request, product_id, DataProductScope.VIEW)
        except Exception:
            # A permission lookup that fails grants nothing.
            logger.warning("View scope lookup on downstream product %s failed; it is left out", product_id)
            return False

    def may_see_dataset(urn: str) -> bool:
        # Only an MCP call is narrowed, and only a data product's own MinIO object, the copy
        # staged for a pipeline, its ClickHouse table, its logical dataset or its pipeline names a product.
        if getattr(request, "mcp", None) is None:
            return True
        if entity_type_from_urn(urn) in ("dataFlow", "dataJob"):
            # A product's pipeline and its tasks carry the product's name as their DAG id
            # (urns.airflow_flow_urn), so they are judged like the product. A DAG no product carries
            # the name of is hidden, like a table that outlived a rename.
            dag_id = flow_id(urn)
            return bool(dag_id) and _product_named_is_reachable(dag_id)
        platform = dataset_platform(urn)
        if platform == "clickhouse":
            return _may_see_product_table(dataset_name(urn))
        if platform == PLATFORM_SPEEDYMESH:
            return _may_see_logical_dataset(dataset_name(urn))
        if platform != "s3":
            return True
        # A product's own object, or the copy staged for a pipeline built on it
        # (pipelines/external_files/<user>/<product>.parquet, pipeline/views.py). Anything
        # else is not known to name a product.
        # An object or copy whose name matches no product is hidden: the product may have been
        # renamed since the object was written or the copy staged, and the old name is still
        # its name.
        parts = dataset_name(urn).split("/")
        if len(parts) == 4 and parts[0] == "data-products" and parts[3] == f"{parts[2]}.parquet":
            product_name = parts[2]
        elif (
            len(parts) == 4
            and parts[0] == "pipelines"
            and parts[1] == "external_files"
            and parts[3].endswith(".parquet")
        ):
            product_name = parts[3].removesuffix(".parquet")
        else:
            return True
        return _product_named_is_reachable(product_name)

    return Viewer(
        charts=listed("chart"),
        dashboards=listed("dashboard"),
        may_view_product=may_view_product,
        may_see_dataset=may_see_dataset,
    )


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
        viewer = viewer_of(request)
        hidden_urns = set()
        if getattr(request, "mcp", None) is not None:
            hidden_urns = self._hide_upstream_products_agents_may_not_reach(document, viewer.may_see_dataset)
            hidden_urns |= self._drop_unreachable_job_datasets(document, viewer.may_see_dataset)
            hidden_urns |= self._drop_unreachable_relationships(document, viewer.may_see_dataset, hidden_urns)
        # Resolve the caller's product scopes once, up front, so every consumer of
        # the graph answers the same way and the per-node detail can be stripped
        # for a caller that cannot consume this product.
        consumer_scopes = {DataProductScope.OWN, DataProductScope.EDIT, DataProductScope.CONSUME}
        may_consume = any(
            str(permission.id).lower() == str(data_product.id).lower() and (consumer_scopes & set(permission.scopes))
            for permission in get_user_dp_permissions(request, data_product.id)
        )
        viewer.may_read_contract = lambda contract: str(contract.id) in readable_contracts
        viewer.may_consume = may_consume
        document["graph"] = LineageGraphBuilder(viewer=viewer).build(data_product, document)
        if hidden_urns:
            self._drop_hidden_urns_from_graph(document["graph"], hidden_urns)
        # After the graph, which reads the inputs' urns to know which DataHub node each one is.
        hide_lineage_sources(document, viewer)
        if not may_consume:
            self._mask_lineage_nodes(document)
        return Response(document, status=status.HTTP_200_OK)

    @staticmethod
    def _hide_upstream_products_agents_may_not_reach(document, may_see_dataset=lambda urn: True):
        """For an MCP call, make an upstream product whose owner denied agents anonymous.

        Gate 7 judges the product the call names, not the ones the answer mentions, so the
        upstream side needs the same narrowing as the downstream one (see ``viewer_of``). A Hop
        input that is another product keeps its place in the flow but loses that product's id,
        name, owner and dataset urn, in the node, in the Hop step's input list, in the flow's
        edges and in the Hop job's DataHub inputs. A lookup that fails hides the product.
        Returns the dataset urns it hid, for ``_drop_hidden_urns_from_graph``: the graph is
        built afterwards and DataHub may report the same input on the Hop job.

        A Hop input that names no product but is a staged copy ``may_see_dataset`` hides (the
        product it was copied from has been renamed since) gets the same treatment, without
        the product.
        """
        lineage = document.get("lineage") or {}
        nodes = lineage.get("nodes") or []
        hidden_urns = set()
        hidden_inputs = set()
        for node in nodes:
            context = node.get("context")
            upstream = context.get("upstream_data_product") if isinstance(context, dict) else None
            stage = str(node.get("stage") or "")
            is_hop_input = stage.startswith("hop_input_") and stage.removeprefix("hop_input_").isdigit()
            if upstream:
                try:
                    allowed = bool(agent_access_allowed(upstream.get("id")))
                except Exception:
                    logger.warning("Agent access lookup on upstream product failed; it is left out")
                    allowed = False
                title = "Data product"
                role = "A data product this pipeline consumes. It is not available to assistants."
            elif isinstance(context, dict) and is_hop_input and node.get("urn"):
                allowed = may_see_dataset(str(node["urn"]))
                title = "Staged file"
                role = "A file this pipeline reads. It is not available to assistants."
            else:
                continue
            if allowed:
                continue
            if node.get("urn"):
                hidden_urns.add(node["urn"])
            if is_hop_input:
                hidden_inputs.add(int(stage.removeprefix("hop_input_")))
            node.update(
                title=title,
                urn=None,
                entity_type=None,
                exists_in_datahub=False,
                technical=None,
                datahub_relationships={"upstream": [], "downstream": []},
            )
            context.update(
                upstream_data_product=None,
                reference=None,
                role=role,
            )
        if not hidden_urns and not hidden_inputs:
            return hidden_urns
        hidden_stages = {f"hop_input_{index}" for index in hidden_inputs}
        for edge in lineage.get("edges") or []:
            if edge.get("upstream") in hidden_stages or edge.get("upstream_urn") in hidden_urns:
                edge["upstream_urn"] = None
            if edge.get("downstream_urn") in hidden_urns:
                edge["downstream_urn"] = None
        for node in nodes:
            hop = node.get("hop")
            if isinstance(hop, dict):
                for index, item in enumerate(hop.get("inputs") or []):
                    if index in hidden_inputs and isinstance(item, dict):
                        item["reference"] = None
            technical = node.get("technical")
            if isinstance(technical, dict) and technical.get("input_datasets"):
                technical["input_datasets"] = [urn for urn in technical["input_datasets"] if urn not in hidden_urns]
        return hidden_urns

    @staticmethod
    def _drop_unreachable_job_datasets(document, may_see_dataset):
        """Take the datasets a job reads or writes, and the viewer may not see, out of the lineage nodes.

        Covers the input and output lists DataHub fills in: a Hop or Airflow task node's own
        ``input_datasets`` and ``output_datasets`` and each of the Airflow node's
        ``jobs[]`` lists. Returns the urns it removed, for ``_drop_hidden_urns_from_graph``.
        """
        removed = set()

        def keep(urns):
            kept = []
            for urn in urns or []:
                if may_see_dataset(str(urn)):
                    kept.append(urn)
                else:
                    removed.add(urn)
            return kept

        for node in (document.get("lineage") or {}).get("nodes") or []:
            technical = node.get("technical")
            if not isinstance(technical, dict):
                continue
            for holder in [technical, *(job for job in technical.get("jobs") or [] if isinstance(job, dict))]:
                for key in ("input_datasets", "output_datasets"):
                    if holder.get(key):
                        holder[key] = keep(holder[key])
        return removed

    @staticmethod
    def _drop_unreachable_relationships(document, may_see_dataset, hidden_urns):
        """Take the datasets hidden from the answer out of every node's DataHub relationships.

        A node keeps the upstream and downstream urns DataHub reported for it
        (``datahub_relationships``), so a Hop task can still list a denied product's staged
        copy there. Removes the urns already hidden and those the viewer may not see, and
        returns the ones it removed, for ``_drop_hidden_urns_from_graph``.
        """
        removed = set()
        for node in (document.get("lineage") or {}).get("nodes") or []:
            relationships = node.get("datahub_relationships")
            if not isinstance(relationships, dict):
                continue
            for direction in ("upstream", "downstream"):
                kept = []
                for relation in relationships.get(direction) or []:
                    urn = relation.get("urn") if isinstance(relation, dict) else None
                    if urn and (urn in hidden_urns or not may_see_dataset(str(urn))):
                        removed.add(urn)
                    else:
                        kept.append(relation)
                if direction in relationships:
                    relationships[direction] = kept
        return removed

    @staticmethod
    def _drop_hidden_urns_from_graph(graph, hidden_urns):
        """Remove the datasets hidden from the lineage, and their edges, from the built graph.

        The graph reads the Hop job's inputs from DataHub itself, so a denied upstream product
        can come back there under the urn the flow no longer carries.
        """
        gone = {
            node.get("id")
            for node in graph.get("nodes") or []
            if node.get("id") in hidden_urns or node.get("urn") in hidden_urns
        }
        if not gone:
            return
        graph["nodes"] = [node for node in graph["nodes"] if node.get("id") not in gone]
        graph["edges"] = [
            edge for edge in graph.get("edges") or [] if edge.get("from") not in gone and edge.get("to") not in gone
        ]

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

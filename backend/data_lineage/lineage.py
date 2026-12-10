from __future__ import annotations

import logging
from typing import Optional

from django.conf import settings

from . import hop_pipeline, hop_source, urns
from .datahub_client import (
    DataHubAuthError,
    DataHubClient,
    DataHubError,
    DataHubUnavailable,
)

ERR_UNAVAILABLE = "datahub_unavailable"
ERR_AUTH = "datahub_auth_error"
ERR_FETCH = "fetch_failed"
_UNAVAILABLE_ERRORS = {ERR_UNAVAILABLE, ERR_AUTH}

logger = logging.getLogger(__name__)

CLICKHOUSE_DATABASE = "default"
MINIO_BUCKET = "data-products"
BACKEND_DB_NAME = "speedymesh"
BACKEND_REGISTRY_TABLE = "dataproduct_dataproduct"

STAGE_AIRFLOW = "airflow"
STAGE_HOP = "hop"
STAGE_MINIO = "minio"
STAGE_CLICKHOUSE = "clickhouse"
STAGE_BACKEND_DB = "backend_db"
STAGE_SUPERSET = "superset"

FLOW_ORDER = [STAGE_AIRFLOW, STAGE_MINIO, STAGE_CLICKHOUSE, STAGE_BACKEND_DB, STAGE_SUPERSET]

FLOW_ORDER_WITH_HOP = [
    STAGE_AIRFLOW,
    STAGE_HOP,
    STAGE_MINIO,
    STAGE_CLICKHOUSE,
    STAGE_BACKEND_DB,
    STAGE_SUPERSET,
]

HOP_INPUT_STAGE_PREFIX = "hop_input"

EDGE_META = {
    (STAGE_AIRFLOW, STAGE_MINIO): {
        "relationship": "ORCHESTRATES_WRITE",
        "description": "The Airflow DAG runs the pipeline and writes the product "
        "output as a parquet object into MinIO.",
    },
    (STAGE_AIRFLOW, STAGE_HOP): {
        "relationship": "ORCHESTRATES",
        "description": "The Airflow DAG runs the Apache Hop pipeline as one of its tasks.",
    },
    (STAGE_HOP, STAGE_MINIO): {
        "relationship": "TRANSFORMS_INTO",
        "description": "The Hop pipeline reads its inputs, applies its transforms "
        "and writes the result as the product's parquet object in MinIO.",
    },
    (STAGE_MINIO, STAGE_CLICKHOUSE): {
        "relationship": "LOADED_INTO",
        "description": "The MinIO parquet object is loaded into the ClickHouse analytical table.",
    },
    (STAGE_CLICKHOUSE, STAGE_BACKEND_DB): {
        "relationship": "REGISTERED_IN",
        "description": "The analytical dataset is registered and governed as a data "
        "product in the SpeedyMesh backend database.",
    },
    (STAGE_BACKEND_DB, STAGE_SUPERSET): {
        "relationship": "VISUALIZED_IN",
        "description": "The data product is exposed to the Superset BI layer for dashboards and charts.",
    },
}

KNOWN_RELATIONSHIP_TYPES = [
    "DownstreamOf",
    "Consumes",
    "Produces",
    "DataProcessInstanceProduces",
    "IsPartOf",
]


class LineageService:
    def __init__(self, client: Optional[DataHubClient] = None):
        self.client = client or DataHubClient()

    def build_for_data_product(self, data_product) -> dict:
        name = data_product.name
        owner_id = self._safe_owner_id(data_product)

        hop = self._hop_node(data_product, name)
        nodes = [
            self._airflow_node(name),
            *([hop] if hop else []),
            self._minio_node(name, owner_id),
            self._clickhouse_node(name),
            self._backend_db_node(data_product),
            self._superset_node(name),
        ]
        input_nodes = self._hop_input_nodes(hop, owner_id) if hop else []
        nodes.extend(input_nodes)

        flow = FLOW_ORDER_WITH_HOP if hop else FLOW_ORDER
        by_stage = {n["stage"]: n for n in nodes}
        edges = self._build_edges(by_stage, flow)
        edges.extend(self._hop_input_edges(input_nodes))

        resolved = sum(1 for n in nodes if n["exists_in_datahub"])
        node_errors = {n["error"] for n in nodes if n.get("error")}
        auth_ok = ERR_AUTH not in node_errors
        absent = sum(1 for n in nodes if not n["exists_in_datahub"] and not n.get("error"))
        datahub_available = resolved > 0 or not (node_errors & _UNAVAILABLE_ERRORS)

        return {
            "data_product": self._data_product_context(data_product),
            "lineage": {
                "flow": flow,
                "nodes": nodes,
                "edges": edges,
                "summary": {
                    "total_stages": len(nodes),
                    "stages_resolved_in_datahub": resolved,
                    "complete": True,
                    "stages_absent_from_datahub": absent,
                    "datahub_available": datahub_available,
                    "datahub_auth_ok": auth_ok,
                },
            },
        }

    def _airflow_node(self, name: str) -> dict:
        urn = urns.airflow_flow_urn(name)
        node = self._base_node(
            stage=STAGE_AIRFLOW,
            layer="orchestration",
            platform=urns.PLATFORM_AIRFLOW,
            entity_type="dataFlow",
            title=f"Airflow DAG: {name}",
            urn=urn,
            context={
                "dag_id": name,
                "orchestrator": "airflow",
                "cluster": urns.DEFAULT_AIRFLOW_CLUSTER,
                "role": "Orchestrates the product pipeline (ingest -> MinIO -> ClickHouse -> Superset).",
            },
        )
        aspects = self._fetch(node, "dataflow", urn)
        if aspects:
            info = aspects.get("dataFlowInfo", {})
            node["technical"] = {
                "entity_type": "dataFlow",
                "name": info.get("name"),
                "description": info.get("description"),
                "external_url": info.get("externalUrl"),
                "custom_properties": info.get("customProperties", {}),
                "jobs": self._airflow_jobs(urn, node),
            }
        return node

    def _airflow_jobs(self, flow_urn: str, node: Optional[dict] = None) -> list:
        job_urns = self._child_job_urns(flow_urn, node)
        jobs = []
        for job_urn in job_urns:
            try:
                aspects = self.client.get_entity("datajob", job_urn)
            except DataHubAuthError:
                if node is not None:
                    node["error"] = ERR_AUTH
                break
            except DataHubError:
                continue
            if not aspects:
                continue
            info = aspects.get("dataJobInfo", {})
            io = aspects.get("dataJobInputOutput", {})
            jobs.append(
                {
                    "urn": job_urn,
                    "job_id": aspects.get("dataJobKey", {}).get("jobId"),
                    "name": info.get("name"),
                    "type": info.get("type"),
                    "external_url": info.get("externalUrl"),
                    "input_datasets": io.get("inputDatasets") or [],
                    "output_datasets": io.get("outputDatasets") or [],
                }
            )
        return jobs

    def _child_job_urns(self, flow_urn: str, node: Optional[dict] = None) -> list:
        try:
            rels = self.client.get_relationships(flow_urn, ["IsPartOf"], direction="INCOMING")
        except DataHubAuthError:
            if node is not None:
                node["error"] = ERR_AUTH
            return []
        except DataHubError:
            return []
        out = []
        for rel in rels:
            entity = (rel or {}).get("entity") or {}
            urn = entity.get("urn")
            if urn and urn.startswith("urn:li:dataJob:"):
                out.append(urn)
        return out

    # ------------------------------------------------------------------
    # Apache Hop: the transformation step (SPEED-1054)
    #
    # The design question the story asks -- a dataJob under the existing Airflow
    # dataFlow, or a Hop platform of its own -- is answered here in favour of the
    # dataJob. The pipeline never runs on its own; it runs as an Airflow task
    # whose task_id is the pipeline file, which the DataHub Airflow plugin
    # already publishes. So the step resolves against DataHub natively, with no
    # new ingestion source and no new platform to register -- the condition
    # SPEED-1045 sets for adding a node at all.
    # ------------------------------------------------------------------

    def _hop_node(self, data_product, name: str) -> Optional[dict]:
        """The Hop step, or None when no pipeline stands behind this product."""
        located = hop_source.locate(data_product)
        if located is None:
            return None
        bucket, path, pipeline_file = located

        urn = urns.hop_job_urn(name, pipeline_file)
        node = self._base_node(
            stage=STAGE_HOP,
            layer="transformation",
            platform="hop",
            entity_type="dataJob",
            title=f"Hop pipeline: {pipeline_file}",
            urn=urn,
            context={
                "pipeline_file": pipeline_file,
                "engine": "apache-hop",
                "dag_id": name,
                "task_id": pipeline_file,
                "source_object": f"{bucket}/{path}",
                "role": "Reads the pipeline's inputs, applies its transforms and writes the product's parquet output.",
            },
        )

        document = hop_source.read(bucket, path)
        parsed = hop_pipeline.parse(document) if document else hop_pipeline.HopPipeline()
        node["context"]["pipeline_readable"] = not parsed.is_empty
        node["hop"] = hop_pipeline.summarise(parsed)

        aspects = self._fetch(node, "datajob", urn)
        if aspects:
            info = aspects.get("dataJobInfo", {})
            io = aspects.get("dataJobInputOutput", {})
            node["technical"] = {
                "entity_type": "dataJob",
                "name": info.get("name"),
                "type": info.get("type"),
                "external_url": info.get("externalUrl"),
                "custom_properties": info.get("customProperties", {}),
                "input_datasets": io.get("inputDatasets") or [],
                "output_datasets": io.get("outputDatasets") or [],
            }
            node["datahub_relationships"] = self._real_relationships(urn, node)
        return node

    def _hop_input_nodes(self, hop_node: dict, owner_id: Optional[str]) -> list:
        """One node per thing the pipeline reads.

        A pipeline that combines an uploaded spreadsheet with an existing data
        product has two of these, so the graph shows two incoming edges on the
        Hop step rather than the single one the old five-node flow implied.
        """
        nodes = []
        for index, item in enumerate((hop_node.get("hop") or {}).get("inputs") or []):
            resolved = self._resolve_hop_input(item, owner_id)
            node = self._base_node(
                stage=f"{HOP_INPUT_STAGE_PREFIX}_{index}",
                layer="source",
                platform=resolved["platform"],
                entity_type="dataset" if resolved["urn"] else None,
                title=resolved["title"],
                urn=resolved["urn"],
                context={
                    "transform": item.get("transform"),
                    "transform_type": item.get("transform_type"),
                    "kind": item.get("kind"),
                    "reference": item.get("reference"),
                    "upstream_data_product": resolved["data_product"],
                    "source_type": resolved["source_type"],
                    "downstream_stage": STAGE_HOP,
                    "role": resolved["role"],
                },
            )
            if resolved["urn"]:
                self._enrich_dataset(node, resolved["urn"])
            nodes.append(node)
        return nodes

    def _resolve_hop_input(self, item: dict, owner_id: Optional[str]) -> dict:
        """Work out what a parsed Hop input actually is.

        An input staged under external_files/ whose stem names a data product is
        that product being consumed: the backend copies the product's parquet
        there when a pipeline is built on top of it (see pipeline/views.py). That
        is the edge a data steward is looking for, so it is resolved to the
        upstream product's own MinIO object -- a URN DataHub already ingests.

        ``owner_id`` is the data product's owner, which ``hop_source.locate``
        already requires the resolved pipeline to match (see its own
        docstring), so it is also who a wizard-authored input staged under
        Hop's ownerless ``${PROJECT_HOME}/external_files/`` placeholder
        belongs to.
        """
        kind = item.get("kind")
        reference = item.get("reference")
        transform = item.get("transform") or item.get("transform_type") or "input"

        if kind == "file" and reference:
            stem = hop_source.external_file_stem(reference)
            if stem:
                upstream = self._upstream_data_product(stem)
                if upstream is not None:
                    return {
                        "platform": urns.PLATFORM_S3,
                        "urn": urns.minio_dataset_urn(upstream["owner_id"], upstream["name"]),
                        "title": f"Data product: {upstream['name']}",
                        "source_type": "data_product",
                        "data_product": upstream,
                        "role": "An existing data product consumed as an input to this pipeline.",
                    }
                object_key = hop_pipeline.external_file_key(reference, owner_id)
                return {
                    "platform": urns.PLATFORM_S3,
                    "urn": urns.pipeline_input_urn(object_key) if object_key else None,
                    "title": f"Uploaded file: {stem}",
                    "source_type": "upload",
                    "data_product": None,
                    "role": "A file uploaded for this pipeline and staged in MinIO.",
                }
            return {
                "platform": "file",
                "urn": None,
                "title": f"File input: {transform}",
                "source_type": "file",
                "data_product": None,
                "role": "A file the pipeline reads. Not a catalogued dataset.",
            }

        titles = {
            "http": ("http", f"External source: {reference or transform}"),
            "service": ("service", f"External service: {transform}"),
            "database": ("database", f"Database source: {reference or transform}"),
        }
        platform, title = titles.get(kind, ("unknown", f"Input: {transform}"))
        return {
            "platform": platform,
            "urn": None,
            "title": title,
            "source_type": kind if kind in titles else "unknown",
            "data_product": None,
            "role": "An external source the pipeline reads. Outside the catalogue.",
        }

    @staticmethod
    def _upstream_data_product(stem: str) -> Optional[dict]:
        """Resolve an external-file stem to the data product it was copied from."""
        candidate = stem.removesuffix(".parquet")
        if not candidate:
            return None
        from data_product.models import DataProduct

        try:
            product = DataProduct.objects.filter(name=candidate).first()
        except Exception:  # pragma: no cover - a DB problem is not a lineage problem
            logger.warning("Could not resolve upstream data product %s", candidate, exc_info=True)
            return None
        if product is None:
            return None
        try:
            return {"id": str(product.id), "name": product.name, "owner_id": product.owner_id}
        except Exception:
            # owner_id raises when the team has no recorded owner; without it the
            # MinIO object cannot be addressed, so this is not a usable upstream.
            return None

    @staticmethod
    def _hop_input_edges(input_nodes: list) -> list:
        edges = []
        for node in input_nodes:
            edges.append(
                {
                    "upstream": node["stage"],
                    "downstream": STAGE_HOP,
                    "upstream_urn": node.get("urn"),
                    "downstream_urn": None,
                    "relationship": "READ_BY",
                    "description": (
                        f"Read by the Hop transform '{node['context'].get('transform')}' "
                        f"({node['context'].get('transform_type')})."
                    ),
                    "origin": "hop-pipeline",
                    "datahub_confirmed": False,
                }
            )
        return edges

    def _minio_node(self, name: str, owner_id: Optional[str]) -> dict:
        urn = urns.minio_dataset_urn(owner_id or "unknown", name, bucket=MINIO_BUCKET)
        object_key = f"{MINIO_BUCKET}/{owner_id or 'unknown'}/{name}/{name}.parquet"
        node = self._base_node(
            stage=STAGE_MINIO,
            layer="object_storage",
            platform=urns.PLATFORM_S3,
            entity_type="dataset",
            title=f"MinIO object: {object_key}",
            urn=urn,
            context={
                "bucket": MINIO_BUCKET,
                "object_key": object_key,
                "format": "parquet",
                "role": "Raw product output persisted as a parquet object.",
                "owner_id_resolved": owner_id is not None,
            },
        )
        self._enrich_dataset(node, urn)
        return node

    def _clickhouse_node(self, name: str) -> dict:
        urn = urns.clickhouse_dataset_urn(name, database=CLICKHOUSE_DATABASE)
        node = self._base_node(
            stage=STAGE_CLICKHOUSE,
            layer="analytical",
            platform=urns.PLATFORM_CLICKHOUSE,
            entity_type="dataset",
            title=f"ClickHouse table: {CLICKHOUSE_DATABASE}.{name}",
            urn=urn,
            context={
                "database": CLICKHOUSE_DATABASE,
                "table": name,
                "role": "Analytical serving table queried by the BI layer.",
            },
        )
        self._enrich_dataset(node, urn)
        return node

    def _backend_db_node(self, data_product) -> dict:
        urn = urns.postgres_dataset_urn(BACKEND_REGISTRY_TABLE, schema="public", database=BACKEND_DB_NAME)
        node = self._base_node(
            stage=STAGE_BACKEND_DB,
            layer="operational",
            platform=urns.PLATFORM_POSTGRES,
            entity_type="dataset",
            title=f"Backend registry: {BACKEND_DB_NAME}.public.{BACKEND_REGISTRY_TABLE}",
            urn=urn,
            context={
                "database": BACKEND_DB_NAME,
                "schema": "public",
                "table": BACKEND_REGISTRY_TABLE,
                "data_product_id": str(data_product.id),
                "role": "SpeedyMesh backend database that registers and governs the data product definition.",
            },
        )
        self._enrich_dataset(node, urn)
        return node

    def _superset_node(self, name: str) -> dict:
        link_job_urn = urns.airflow_job_urn(name, "link_dataset_to_superset")
        node = self._base_node(
            stage=STAGE_SUPERSET,
            layer="bi",
            platform="superset",
            entity_type="chart",
            title=f"Superset dataset: {name}",
            urn=None,
            context={
                "superset_dataset_name": name,
                "chart_name_pattern": f"Data Lens - {name} - <chart_type> - <timestamp>",
                "backing_table": f"{CLICKHOUSE_DATABASE}.{name}",
                "role": "BI layer where the product is visualized (charts/dashboards).",
                "note": "Superset entities are not ingested into DataHub; the linking "
                "Airflow task is used as the technical anchor for this stage.",
            },
        )
        try:
            aspects = self.client.get_entity("datajob", link_job_urn)
        except DataHubAuthError:
            node["error"] = ERR_AUTH
            aspects = None
        except DataHubUnavailable:
            node["error"] = ERR_UNAVAILABLE
            aspects = None
        except DataHubError:
            aspects = None
        if aspects:
            info = aspects.get("dataJobInfo", {})
            node["exists_in_datahub"] = True
            node["technical"] = {
                "entity_type": "dataJob",
                "anchor_urn": link_job_urn,
                "name": info.get("name"),
                "external_url": info.get("externalUrl"),
                "custom_properties": info.get("customProperties", {}),
            }
        return node

    def _enrich_dataset(self, node: dict, urn: str) -> None:
        aspects = self._fetch(node, "dataset", urn)
        if not aspects:
            return
        props = aspects.get("datasetProperties", {})
        schema = aspects.get("schemaMetadata", {})
        status = aspects.get("status", {})
        node["technical"] = {
            "entity_type": "dataset",
            "platform": node["platform"],
            "name": props.get("name"),
            "description": props.get("description"),
            "custom_properties": props.get("customProperties", {}),
            "sub_types": aspects.get("subTypes", {}).get("typeNames", []),
            "removed": status.get("removed", False),
            "schema": self._extract_schema(schema),
        }
        node["datahub_relationships"] = self._real_relationships(urn, node)

    @staticmethod
    def _extract_schema(schema_metadata: dict) -> list:
        fields = []
        for field in (schema_metadata or {}).get("fields", []) or []:
            native = field.get("nativeDataType")
            ftype = field.get("type", {})
            type_name = None
            if isinstance(ftype, dict):
                nested = ftype.get("type")
                if isinstance(nested, dict) and nested:
                    type_name = next(iter(nested.keys())).split(".")[-1]
            fields.append(
                {
                    "name": field.get("fieldPath"),
                    "type": type_name,
                    "native_type": native,
                    "nullable": field.get("nullable", True),
                    "description": field.get("description"),
                }
            )
        return fields

    def _real_relationships(self, urn: str, node: Optional[dict] = None) -> dict:
        result = {"upstream": [], "downstream": []}
        try:
            for direction, key in (("INCOMING", "upstream"), ("OUTGOING", "downstream")):
                rels = self.client.get_relationships(urn, KNOWN_RELATIONSHIP_TYPES, direction)
                for rel in rels:
                    entity = (rel or {}).get("entity") or {}
                    result[key].append(
                        {
                            "type": rel.get("type"),
                            "urn": entity.get("urn"),
                            "entity_type": entity.get("type"),
                        }
                    )
        except DataHubAuthError:
            if node is not None:
                node["error"] = ERR_AUTH
        except DataHubError:
            pass
        return result

    def _fetch(self, node: dict, entity_type: str, urn: str) -> Optional[dict]:
        try:
            aspects = self.client.get_entity(entity_type, urn)
        except DataHubAuthError:
            node["error"] = ERR_AUTH
            return None
        except DataHubUnavailable:
            node["error"] = ERR_UNAVAILABLE
            return None
        except DataHubError as exc:
            logger.warning("DataHub fetch failed for %s: %s", urn, exc)
            node["error"] = ERR_FETCH
            return None
        if aspects:
            node["exists_in_datahub"] = True
        return aspects

    @staticmethod
    def _build_edges(by_stage: dict, flow: Optional[list] = None) -> list:
        flow = flow or FLOW_ORDER
        edges = []
        for upstream, downstream in zip(flow, flow[1:], strict=False):
            meta = EDGE_META[(upstream, downstream)]
            up_node = by_stage[upstream]
            down_node = by_stage[downstream]
            datahub_confirmed = LineageService._edge_confirmed_in_datahub(up_node, down_node)
            edges.append(
                {
                    "upstream": upstream,
                    "downstream": downstream,
                    "upstream_urn": up_node.get("urn"),
                    "downstream_urn": down_node.get("urn"),
                    "relationship": meta["relationship"],
                    "description": meta["description"],
                    "origin": "data-flow-topology",
                    "datahub_confirmed": datahub_confirmed,
                }
            )
        return edges

    @staticmethod
    def _edge_confirmed_in_datahub(up_node: dict, down_node: dict) -> bool:
        up_urn = up_node.get("urn")
        rels = (down_node.get("datahub_relationships") or {}).get("upstream") or []
        return any(r.get("urn") == up_urn for r in rels)

    @staticmethod
    def _data_product_context(dp) -> dict:
        owner = None
        try:
            owner = {"id": dp.owner_id, "name": dp.owner_name}
        except Exception:
            owner = None
        metadata = dp.metadata if isinstance(dp.metadata, dict) else {}
        try:
            tags = [t.name for t in dp.tags.all()]
        except Exception:
            tags = []
        context = {
            "id": str(dp.id),
            "name": dp.name,
            "version": dp.version,
            "kind": dp.kind,
            "domain": getattr(dp.domain, "name", None) if getattr(dp, "domain", None) else None,
            "organization": dp.organization,
            "owner": owner,
            "team": dp.team if isinstance(dp.team, dict) else {},
            "description": dp.description if isinstance(dp.description, dict) else {},
            "access_type": dp.access_type,
            "data_pipeline": dp.data_pipeline,
            "schedule_interval": metadata.get("schedule_interval"),
            "tags": tags,
            "creation_date": dp.creation_date.isoformat() if dp.creation_date else None,
            "last_update": dp.last_update.isoformat() if dp.last_update else None,
        }
        if "dataspace" in settings.ENABLED_APPS:
            from dataspace.models import DataspacePublication

            context["is_published_to_dataspace"] = DataspacePublication.objects.filter(
                data_product=dp, status=DataspacePublication.Status.APPROVED
            ).exists()
        return context

    @staticmethod
    def _safe_owner_id(dp) -> Optional[str]:
        try:
            return dp.owner_id
        except Exception:
            return None

    @staticmethod
    def _base_node(stage, layer, platform, entity_type, title, urn, context) -> dict:
        return {
            "stage": stage,
            "layer": layer,
            "platform": platform,
            "entity_type": entity_type,
            "title": title,
            "urn": urn,
            "exists_in_datahub": False,
            "technical": None,
            "context": context,
            "datahub_relationships": {"upstream": [], "downstream": []},
            "error": None,
        }

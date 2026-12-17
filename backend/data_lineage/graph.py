"""The lineage of a data product as a graph read from DataHub.

Five lanes, left to right: the sources a pipeline reads, the pipeline (the
Airflow flow and its tasks, the Hop ``.hpl`` task among them), the storage
it writes (the parquet object in MinIO, the ClickHouse table), the product
with its logical datasets per port, and the consumers built on it (Superset
charts and dashboards, other products downstream).

Everything comes from DataHub relationships and aspects, starting at the
product entity the backend emits:

* the product's ``assets`` name its logical datasets and the flow of its DAG;
* a logical dataset's ``upstreamLineage`` names the physical datasets behind it;
* the flow's tasks are the jobs that are ``IsPartOf`` it, and each job's
  ``dataJobInputOutput`` names what it reads and writes;
* consumers point at the product's datasets: a chart ``Consumes`` a dataset,
  a dashboard ``Contains`` a chart, another product's dataset is
  ``DownstreamOf`` one of ours, another product's task ``Consumes`` one.

Every node carries its owners and team from the DataHub ``ownership`` aspect.

Nothing here decides access. The caller's own visibility does: a chart or
dashboard is kept only when the caller's token may list that kind and
Superset lists it for the caller, and a downstream product only when the
caller holds the view scope on it. A consumer that cannot be checked is
dropped. A source is named only as ``sources.may_see_source`` allows (an
upstream product by its view scope, anything else by consume on this
product); otherwise it keeps its place, reduced to its kind. When DataHub is off, unreachable or does not know the product, the
graph is built from the fixed stage template instead.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Callable, Dict, Iterable, List, Optional

from django.apps import apps

from data_contract.models import DataContract
from data_product.models import ValidationResult

from . import urns
from .datahub_client import DataHubClient, DataHubError, DataHubTooMany
from .sources import (
    DATASET_SOURCE_LABEL,
    is_hop_input,
    may_see_source,
    product_of_source,
    scrub_hop_inputs,
    source_label,
    upstream_product_id,
)
from .urns import OUTPUT_PORT_NAME, dataset_name, dataset_platform, logical_dataset_urn

logger = logging.getLogger(__name__)

LANE_SOURCES = "sources"
LANE_PIPELINE = "pipeline"
LANE_STORAGE = "storage"
LANE_PRODUCT = "product"
LANE_CONSUMERS = "consumers"
LANES = [LANE_SOURCES, LANE_PIPELINE, LANE_STORAGE, LANE_PRODUCT, LANE_CONSUMERS]

SOURCE_DATAHUB = "datahub"
SOURCE_FIXED = "fixed_stages"

STATUS_OK = "ok"
STATUS_REMOVED = "removed"
STATUS_NOT_CATALOGUED = "not_catalogued"
STATUS_AWAITING_FIRST_RUN = "awaiting_first_run"
# DataHub could not be asked, so whether it knows the entity is not known either.
STATUS_UNKNOWN = "unknown"

# The product's own status in the fallback, by the reason DataHub could not draw the graph.
_FALLBACK_PRODUCT_STATUS = {
    "product_not_in_datahub": STATUS_NOT_CATALOGUED,
    "lineage_too_large": STATUS_OK,
}

LOGICAL_PLATFORM = "speedymesh"
CHART_PREFIX = "urn:li:chart:(superset,"
DASHBOARD_PREFIX = "urn:li:dashboard:(superset,"
PRODUCT_PREFIX = "urn:li:dataProduct:"
GROUP_PREFIX = "urn:li:corpGroup:"
USER_PREFIX = "urn:li:corpuser:"

# Where the portal opens a node; the DataHub UI is never linked (ADR 2026-10-06, section 2).
PORTAL_PATHS = {
    "dataProduct": "/data-products/{}",
    "dataContract": "/data-contracts/{}",
    "chart": "/charts/{}",
    "dashboard": "/dashboards/{}",
}

# The fixed stage template's stages, by lane, for the fallback.
_FIXED_LANES = {
    "airflow": LANE_PIPELINE,
    "hop": LANE_PIPELINE,
    "minio": LANE_STORAGE,
    "clickhouse": LANE_STORAGE,
    "backend_db": LANE_PRODUCT,
    "superset": LANE_CONSUMERS,
}


def product_urn(product_id) -> str:
    """The urn the backend emits a product under (``datahub.emitters.product_urn``)."""
    return f"{PRODUCT_PREFIX}{product_id}"


def superset_id(urn: str, prefix: str) -> str:
    """The Superset id in a chart or dashboard urn; empty for any other shape."""
    if not urn.startswith(prefix) or not urn.endswith(")"):
        return ""
    name = urn[len(prefix) : -1].rsplit(".", 1)[-1]
    return name if name.isdigit() else ""


def flow_dag_id(urn: str) -> str:
    """The DAG id in ``urn:li:dataFlow:(airflow,<dag id>,<cluster>)``."""
    prefix = "urn:li:dataFlow:("
    if not urn.startswith(prefix) or not urn.endswith(")"):
        return ""
    parts = urn[len(prefix) : -1].split(",")
    return parts[1].strip() if len(parts) == 3 else ""


def _iso(millis) -> Optional[str]:
    try:
        return datetime.fromtimestamp(int(millis) / 1000, tz=timezone.utc).isoformat()
    except (TypeError, ValueError, OverflowError, OSError):
        return None


def _changed_at(info: dict) -> Optional[str]:
    """The last-modified time an info aspect records, in either of DataHub's two shapes."""
    stamp = (info or {}).get("lastModified")
    if isinstance(stamp, dict) and isinstance(stamp.get("lastModified"), dict):
        stamp = stamp["lastModified"]
    if isinstance(stamp, dict):
        return _iso(stamp.get("time"))
    return None


def _flow_schedule(info: dict, data_product) -> Optional[str]:
    """The plugin's schedule when present, then the product's saved schedule."""
    custom = (info or {}).get("customProperties") or {}
    if isinstance(custom, list):
        custom = {
            str(item.get("property") or ""): item.get("value")
            for item in custom
            if isinstance(item, dict) and item.get("property")
        }
    if not isinstance(custom, dict):
        custom = {}
    metadata = data_product.metadata if isinstance(data_product.metadata, dict) else {}
    candidates = [
        (info or {}).get("schedule_interval"),
        (info or {}).get("scheduleInterval"),
        (info or {}).get("schedule"),
        (info or {}).get("cron"),
        custom.get("schedule_interval"),
        custom.get("scheduleInterval"),
        custom.get("schedule"),
        custom.get("cron"),
        metadata.get("schedule_interval"),
    ]
    return next((value.strip() for value in candidates if isinstance(value, str) and value.strip()), None)


@dataclass
class Viewer:
    """What the caller may see among the sources and consumers; everything answers nothing by default.

    ``charts`` and ``dashboards`` map Superset ids to the titles Superset
    lists for the caller; ``may_view_product`` answers for a product id;
    ``may_consume`` is whether the caller may consume the product drawn.
    """

    charts: Callable[[List[str]], Dict[str, str]] = lambda ids: {}
    dashboards: Callable[[List[str]], Dict[str, str]] = lambda ids: {}
    may_view_product: Callable[[str], bool] = lambda product_id: False
    may_read_contract: Callable[[object], bool] = lambda contract: False
    may_consume: bool = False
    # Whether the caller may be told a dataset exists: False drops it, and what is only
    # reachable through it, from the graph. Everything is visible unless a caller narrows it.
    may_see_dataset: Callable[[str], bool] = lambda urn: True


@dataclass
class _Graph:
    nodes: Dict[str, dict] = field(default_factory=dict)
    edges: List[dict] = field(default_factory=list)

    def add(self, node: dict) -> dict:
        return self.nodes.setdefault(node["id"], node)

    def link(self, upstream: str, downstream: str, relationship: str) -> None:
        if upstream == downstream or upstream not in self.nodes or downstream not in self.nodes:
            return
        edge = {"from": upstream, "to": downstream, "relationship": relationship}
        if not any(item["from"] == upstream and item["to"] == downstream for item in self.edges):
            self.edges.append(edge)

    def drop(self, node_id: str) -> None:
        self.nodes.pop(node_id, None)
        self.edges = [edge for edge in self.edges if node_id not in (edge["from"], edge["to"])]


def _node(node_id: str, lane: str, node_type: str, name: str, platform: str, urn: Optional[str] = None) -> dict:
    return {
        "id": node_id,
        "urn": urn,
        "lane": lane,
        "type": node_type,
        "subtype": None,
        "name": name,
        "platform": platform,
        "description": None,
        "owners": [],
        "team": None,
        "domain": None,
        "tags": [],
        "status": STATUS_OK if urn else STATUS_NOT_CATALOGUED,
        "last_changed": None,
        "portal_url": None,
    }


def _summary(graph: _Graph, source: str, reason: Optional[str] = None) -> dict:
    nodes = [node for lane in LANES for node in graph.nodes.values() if node["lane"] == lane]
    consumers = [node for node in nodes if node["lane"] == LANE_CONSUMERS]
    return {
        "source": source,
        "fallback_reason": reason,
        "lanes": LANES,
        "nodes": nodes,
        "edges": graph.edges,
        "impact": {
            "charts": sum(1 for node in consumers if node["type"] == "chart"),
            "dashboards": sum(1 for node in consumers if node["type"] == "dashboard"),
            "products": sum(1 for node in consumers if node["type"] == "dataProduct"),
        },
    }


class LineageGraphBuilder:
    def __init__(
        self,
        client: Optional[DataHubClient] = None,
        viewer: Optional[Viewer] = None,
        enabled: Optional[bool] = None,
    ) -> None:
        # The manifest switches DataHub per deployment (DATAHUB_ENABLED installs the app).
        # Off means configuration, not an outage: never call GMS, show the fixed stages.
        self.enabled = apps.is_installed("datahub") if enabled is None else enabled
        self.client = client or DataHubClient()
        self.viewer = viewer or Viewer()
        self._aspects: Dict[str, Optional[dict]] = {}
        self._names: Dict[str, str] = {}

    # -- entry point -------------------------------------------------------

    def build(self, data_product, fixed_document: dict) -> dict:
        """The graph from DataHub, or from the fixed stage document when DataHub cannot answer."""
        if not self.enabled or not self.client.is_configured:
            return self.fallback(data_product, fixed_document, "datahub_not_configured")
        urn = product_urn(data_product.id)
        try:
            product = self.client.get_entity("dataproduct", urn)
            if not product:
                return self.fallback(data_product, fixed_document, "product_not_in_datahub")
            return self._from_datahub(data_product, urn, product, fixed_document)
        except DataHubTooMany as exc:
            # A partial consumer list must not pass for the whole one.
            logger.warning(
                "Lineage graph of %s is past its bound and falls back to the fixed stages: %s", data_product.id, exc
            )
            return self.fallback(data_product, fixed_document, "lineage_too_large")
        except DataHubError as exc:
            logger.warning("Lineage graph of %s falls back to the fixed stages: %s", data_product.id, exc)
            return self.fallback(data_product, fixed_document, "datahub_unavailable")

    # -- DataHub -----------------------------------------------------------

    def _from_datahub(self, data_product, urn: str, product: dict, fixed_document: dict) -> dict:
        graph = _Graph()
        self._aspects[urn] = product
        properties = product.get("dataProductProperties") or {}
        product_node = graph.add(
            self._described(
                _node(
                    urn, LANE_PRODUCT, "dataProduct", properties.get("name") or data_product.name, LOGICAL_PLATFORM, urn
                ),
                product,
            )
        )
        product_node["description"] = properties.get("description") or None
        product_node["portal_url"] = PORTAL_PATHS["dataProduct"].format(data_product.id)
        product_node["last_changed"] = data_product.last_update.isoformat() if data_product.last_update else None
        product_node["ports"] = []

        assets = [str((asset or {}).get("destinationUrn") or "") for asset in properties.get("assets") or []]
        own_datasets: List[str] = []
        for asset in assets:
            if asset.startswith("urn:li:dataset:") and dataset_platform(asset) == LOGICAL_PLATFORM:
                own_datasets.append(asset)
                port = self._logical_node(asset, data_product.name)
                product_node["ports"].append({"urn": asset, "name": port["port"]})
                graph.add(port)
                graph.link(asset, product_node["id"], "PART_OF")
                for upstream in self._upstreams(asset):
                    own_datasets.append(upstream)
                    self._storage(graph, upstream, asset)
            elif asset.startswith("urn:li:dataFlow:"):
                self._pipeline(graph, asset, data_product)

        self._product_contracts(graph, data_product, product_node)
        self._hop_detail(graph, fixed_document)
        self._connect_pipeline(graph)
        self._fixed_sources(graph, fixed_document)
        self._consumers(graph, urn, own_datasets, data_product)
        self._hide_sources(graph, fixed_document, data_product)
        return _summary(graph, SOURCE_DATAHUB)

    def _aspects_of(self, entity_type: str, urn: str) -> Optional[dict]:
        if urn not in self._aspects:
            self._aspects[urn] = self.client.get_entity(entity_type, urn)
        return self._aspects[urn]

    def _upstreams(self, dataset_urn: str) -> List[str]:
        aspects = self._aspects_of("dataset", dataset_urn) or {}
        lineage = aspects.get("upstreamLineage") or {}
        found = [str(item.get("dataset")) for item in lineage.get("upstreams") or [] if item.get("dataset")]
        return [urn for urn in found if self.viewer.may_see_dataset(urn)]

    def _dataset_node(self, urn: str, lane: str) -> dict:
        aspects = self._aspects_of("dataset", urn)
        platform = dataset_platform(urn)
        node = _node(urn, lane, "dataset", dataset_name(urn), platform, urn)
        node["subtype"] = {"s3": "parquet", "clickhouse": "table"}.get(platform)
        if aspects is None:
            node["status"] = STATUS_NOT_CATALOGUED
            return node
        properties = aspects.get("datasetProperties") or {}
        node["name"] = properties.get("name") or node["name"]
        node["description"] = properties.get("description") or None
        node["last_changed"] = _changed_at(properties)
        return self._described(node, aspects)

    def _logical_node(self, urn: str, product_name: str) -> dict:
        """One output port of the product: its logical dataset on the speedymesh platform."""
        node = self._dataset_node(urn, LANE_PRODUCT)
        node["subtype"] = "logical"
        name = dataset_name(urn)
        node["port"] = name[len(product_name) + 1 :] if name.startswith(f"{product_name}.") else name
        return node

    def _storage(self, graph: _Graph, urn: str, downstream: str) -> None:
        """A physical dataset behind the product, and the physical datasets behind it in turn."""
        known = urn in graph.nodes
        graph.add(self._dataset_node(urn, LANE_STORAGE))
        graph.link(urn, downstream, "UPSTREAM_OF")
        if known:
            return
        for upstream in self._upstreams(urn):
            if dataset_platform(upstream) == LOGICAL_PLATFORM:
                continue
            self._storage(graph, upstream, urn)

    def _pipeline(self, graph: _Graph, flow_urn: str, data_product) -> None:
        flow = self._aspects_of("dataflow", flow_urn)
        info = (flow or {}).get("dataFlowInfo") or {}
        node = _node(
            flow_urn,
            LANE_PIPELINE,
            "dataFlow",
            info.get("name") or flow_dag_id(flow_urn) or data_product.name,
            urns.PLATFORM_AIRFLOW,
            flow_urn,
        )
        node["schedule"] = _flow_schedule(info, data_product)
        if flow is None:
            node["status"] = STATUS_AWAITING_FIRST_RUN
        else:
            node["description"] = info.get("description") or None
            node["last_changed"] = _changed_at(info)
            self._described(node, flow)
        graph.add(node)
        for rel in self.client.get_all_relationships(flow_urn, ["IsPartOf"], direction="INCOMING"):
            job_urn = str(((rel or {}).get("entity") or {}).get("urn") or "")
            if job_urn.startswith("urn:li:dataJob:"):
                self._job(graph, job_urn, flow_urn)

    def _job(self, graph: _Graph, job_urn: str, flow_urn: str) -> None:
        aspects = self._aspects_of("datajob", job_urn)
        job = aspects or {}
        info = job.get("dataJobInfo") or {}
        task_id = job_urn.rsplit(",", 1)[-1].rstrip(")")
        node = _node(job_urn, LANE_PIPELINE, "dataJob", info.get("name") or task_id, urns.PLATFORM_AIRFLOW, job_urn)
        if task_id.endswith(".hpl"):
            node["subtype"] = "hop"
            node["platform"] = "hop"
        node["flow_id"] = flow_urn
        node["description"] = info.get("description") or None
        node["last_changed"] = _changed_at(info)
        node["io"] = job.get("dataJobInputOutput") or {}
        if aspects is None:
            node["status"] = STATUS_NOT_CATALOGUED
        graph.add(self._described(node, job))

    def _connect_pipeline(self, graph: _Graph) -> None:
        """Inputs become sources and task outputs meet storage."""
        for job in [node for node in graph.nodes.values() if node["type"] == "dataJob"]:
            io = job.pop("io", {})
            for source in io.get("inputDatasets") or []:
                source = str(source)
                if not self.viewer.may_see_dataset(source):
                    continue
                if source not in graph.nodes:
                    graph.add(self._dataset_node(source, LANE_SOURCES))
                graph.link(source, job["id"], "READ_BY")
            for output in io.get("outputDatasets") or []:
                output = str(output)
                if not self.viewer.may_see_dataset(output):
                    continue
                if output not in graph.nodes:
                    graph.add(self._dataset_node(output, LANE_STORAGE))
                graph.link(job["id"], output, "WRITES")

    def _hop_detail(self, graph: _Graph, fixed_document: dict) -> None:
        """Carry the parsed Hop document onto its task, creating it for an unpublished flow."""
        lineage = (fixed_document or {}).get("lineage") or {}
        stages = {
            str(node.get("stage") or ""): node
            for node in lineage.get("nodes") or []
            if isinstance(node, dict) and node.get("stage")
        }
        stage = stages.get("hop") or {}
        detail = stage.get("hop")
        if (
            not isinstance(detail, dict)
            or not detail.get("transform_count")
            or not isinstance(detail.get("transforms"), list)
            or not detail["transforms"]
        ):
            return
        hop = next((node for node in graph.nodes.values() if node.get("subtype") == "hop"), None)
        if hop is not None:
            hop["hop"] = detail
            return

        flow = next(
            (
                node
                for node in graph.nodes.values()
                if node["type"] == "dataFlow" and node["status"] == STATUS_AWAITING_FIRST_RUN
            ),
            None,
        )
        context = stage.get("context") or {}
        pipeline_file = str(context.get("pipeline_file") or "").strip()
        hop_urn = str(stage.get("urn") or "")
        expected_urn = f"urn:li:dataJob:({flow['id']},{pipeline_file})" if flow is not None else ""
        if flow is None or not pipeline_file.endswith(".hpl") or hop_urn != expected_urn:
            return

        inputs: List[str] = []
        outputs: List[str] = []
        for edge in lineage.get("edges") or []:
            if not isinstance(edge, dict):
                continue
            upstream = str(edge.get("upstream") or "")
            downstream = str(edge.get("downstream") or "")
            if upstream.startswith("hop_input_") and downstream == "hop":
                source = stages.get(upstream) or {}
                if source.get("urn"):
                    inputs.append(str(source["urn"]))
            if upstream == "hop" and _FIXED_LANES.get(downstream) == LANE_STORAGE:
                output = stages.get(downstream) or {}
                if output.get("urn"):
                    outputs.append(str(output["urn"]))

        hop = _node(hop_urn, LANE_PIPELINE, "dataJob", pipeline_file, "hop", hop_urn)
        hop.update(
            subtype="hop",
            flow_id=flow["id"],
            description=context.get("role") or None,
            status=STATUS_AWAITING_FIRST_RUN,
            source="pipeline_file",
            hop=detail,
            io={"inputDatasets": inputs, "outputDatasets": outputs},
        )
        graph.add(hop)

    def _product_contracts(self, graph: _Graph, data_product, product_node: dict) -> None:
        """Add the product's output port and, when it has one, its database-backed data contract card."""
        names = [OUTPUT_PORT_NAME]
        version = data_product.data_contract_version
        contract_ids = [str(version.data_contract_id) if version else ""]

        contracts = {
            str(contract.id): contract
            for contract in DataContract.objects.filter(
                id__in=[contract_id for contract_id in contract_ids if contract_id]
            )
        }
        latest = {}
        if contracts:
            results = ValidationResult.objects.filter(
                data_product=data_product,
                data_contract_id__in=contracts,
            ).order_by("-timestamp_end")
            for result in results:
                latest.setdefault(str(result.data_contract_id), result)

        product_node.setdefault("ports", [])
        known_ports = {port.get("urn") for port in product_node["ports"]}
        for name, contract_id in zip(names, contract_ids, strict=True):
            logical = logical_dataset_urn(data_product.name, name)
            if logical not in graph.nodes:
                node = _node(
                    logical,
                    LANE_PRODUCT,
                    "dataset",
                    f"{data_product.name}.{name}",
                    LOGICAL_PLATFORM,
                    logical,
                )
                node.update(subtype="logical", port=name, status=STATUS_NOT_CATALOGUED)
                graph.add(node)
            if logical not in known_ports:
                product_node["ports"].append({"urn": logical, "name": name})
                known_ports.add(logical)
            graph.link(logical, product_node["id"], "PART_OF")

            contract = contracts.get(contract_id)
            if contract is None:
                continue
            validation = latest.get(contract_id)
            # Only the owner or a caller that may consume a same-owner product naming
            # this contract may read it. Everyone else gets the node as a neutral
            # card: it still anchors the port but carries no name, version or status.
            # A caller that cannot be checked grants nothing.
            may_read = bool(
                self.viewer
                and getattr(self.viewer, "may_read_contract", None)
                and self.viewer.may_read_contract(contract)
            )
            if may_read:
                node_id = f"urn:li:dataContract:{contract.id}-{name}"
                node = _node(node_id, LANE_PRODUCT, "dataContract", contract.name, LOGICAL_PLATFORM, node_id)
                node.update(
                    subtype="contract",
                    portal_url=PORTAL_PATHS["dataContract"].format(contract.id),
                    last_changed=contract.contractCreatedTs.isoformat() if contract.contractCreatedTs else None,
                    contract={
                        "id": str(contract.id),
                        "version": contract.version,
                        "status": contract.status,
                        "last_validation": {
                            "result": validation.result,
                            "time": validation.timestamp_end.isoformat(),
                        }
                        if validation
                        else None,
                    },
                )
            else:
                # Neutral card: anchors the port but reveals no contract metadata.
                node_id = f"urn:li:dataContract:unreadable-{data_product.id}-{name}"
                node = _node(node_id, LANE_PRODUCT, "dataContract", None, LOGICAL_PLATFORM, node_id)
                node.update(
                    subtype="contract",
                    contract=None,
                )
            graph.add(node)
            graph.link(node_id, logical, "GOVERNS")

    def _fixed_sources(self, graph: _Graph, fixed_document: dict) -> None:
        """The Hop pipeline's own inputs that DataHub does not list: an HTTP source system, an upload."""
        lineage = (fixed_document or {}).get("lineage") or {}
        hop_job = next((node for node in graph.nodes.values() if node.get("subtype") == "hop"), None)
        if hop_job is None and any(
            isinstance(stage, dict) and stage.get("stage") == "hop" for stage in lineage.get("nodes") or []
        ):
            # A fixed Hop stage without parsed detail is not enough to claim inputs.
            return
        target = hop_job or next((node for node in graph.nodes.values() if node["type"] == "dataFlow"), None)
        if target is None:
            return
        connected = {
            str(edge.get("upstream") or "")
            for edge in lineage.get("edges") or []
            if isinstance(edge, dict) and edge.get("downstream") == "hop"
        }
        for stage in lineage.get("nodes") or []:
            if not str(stage.get("stage") or "").startswith("hop_input_"):
                continue
            if str(stage.get("stage") or "") not in connected:
                continue
            node_id = stage.get("urn") or f"source:{stage['stage']}"
            if node_id not in graph.nodes:
                node = _node(
                    node_id, LANE_SOURCES, "source", stage.get("title") or node_id, stage.get("platform") or ""
                )
                node["urn"] = stage.get("urn")
                node["status"] = STATUS_OK if stage.get("exists_in_datahub") else STATUS_NOT_CATALOGUED
                node["description"] = (stage.get("context") or {}).get("role")
                graph.add(node)
            graph.link(node_id, target["id"], "READ_BY")

    def _hide_sources(self, graph: _Graph, fixed_document: dict, data_product) -> None:
        """Reduce every source the caller may not see to its kind, whichever path added it.

        DataHub's own job inputs, the Hop inputs it does not list and the fallback's
        input stages all land in the sources lane, so all of them pass here. A hidden
        node loses its name, urn, owners and DataHub detail; one whose id is its urn
        is renamed so the id does not give the urn back.
        """
        lineage = (fixed_document or {}).get("lineage") or {}
        stages = [stage for stage in lineage.get("nodes") or [] if is_hop_input(stage)]
        by_urn = {str(stage["urn"]): stage for stage in stages if stage.get("urn")}
        by_key = {str(stage["stage"]): stage for stage in stages}

        renamed: Dict[str, str] = {}
        hidden_stages: List[str] = []
        for node in [node for node in graph.nodes.values() if node["lane"] == LANE_SOURCES]:
            stage = (
                by_urn.get(str(node.get("urn") or ""))
                or by_key.get(str(node.get("subtype") or ""))
                or by_key.get(node["id"].removeprefix("source:"))
            )
            product_id = upstream_product_id(stage) if stage else product_of_source(node.get("urn"))
            if product_id == str(data_product.id) or may_see_source(self.viewer, product_id):
                continue
            if stage:
                hidden_stages.append(str(stage["stage"]))
                label = source_label(stage)
            else:
                label = source_label(None, product_id) if product_id else DATASET_SOURCE_LABEL
            node_id = node["id"]
            if not node_id.startswith(("stage:", "source:")):
                base = f"source:{stage['stage']}" if stage else "source:hidden"
                node_id, suffix = base, 1
                while node_id in graph.nodes or node_id in renamed.values():
                    suffix += 1
                    node_id = f"{base}-{suffix}"
            hidden = _node(node_id, LANE_SOURCES, node["type"], label, node.get("platform") or "")
            hidden.update(
                subtype=node.get("subtype"),
                status=node.get("status"),
                description=((stage or {}).get("context") or {}).get("role"),
            )
            graph.nodes[node["id"]] = hidden
            if node_id != node["id"]:
                renamed[node["id"]] = node_id

        for old, new in renamed.items():
            graph.nodes[new] = graph.nodes.pop(old)
        if renamed:
            graph.edges = [
                {**edge, "from": renamed.get(edge["from"], edge["from"]), "to": renamed.get(edge["to"], edge["to"])}
                for edge in graph.edges
            ]
        if hidden_stages:
            for node in graph.nodes.values():
                if node.get("subtype") == "hop":
                    scrub_hop_inputs(node.get("hop"), hidden_stages)

    # -- consumers ---------------------------------------------------------

    def _consumers(self, graph: _Graph, own_urn: str, own_datasets: Iterable[str], data_product) -> None:
        own = set(own_datasets)
        charts: Dict[str, str] = {}
        dashboards: Dict[str, str] = {}
        products: Dict[str, str] = {}
        for dataset in own:
            for rel in self.client.get_all_relationships(dataset, ["Consumes", "DownstreamOf"], direction="INCOMING"):
                urn = str(((rel or {}).get("entity") or {}).get("urn") or "")
                if superset_id(urn, CHART_PREFIX):
                    charts[urn] = dataset
                elif superset_id(urn, DASHBOARD_PREFIX):
                    dashboards[urn] = dataset
                elif urn.startswith("urn:li:dataJob:"):
                    products.update(self._product_of_job(urn, data_product.name))
                elif urn.startswith("urn:li:dataset:") and urn not in own:
                    products.update(self._product_of_dataset(urn))

        contains: Dict[str, List[str]] = {}
        for chart in charts:
            for rel in self.client.get_all_relationships(chart, ["Contains"], direction="INCOMING"):
                urn = str(((rel or {}).get("entity") or {}).get("urn") or "")
                if superset_id(urn, DASHBOARD_PREFIX):
                    contains.setdefault(urn, []).append(chart)

        visible_charts = self.viewer.charts([superset_id(urn, CHART_PREFIX) for urn in charts])
        for urn in charts:
            chart_id = superset_id(urn, CHART_PREFIX)
            if chart_id not in visible_charts:
                continue
            self._consumer(graph, "chart", "chart", urn, chart_id, visible_charts[chart_id])
            graph.link(own_urn, urn, "CONSUMED_BY")

        # A dashboard is filtered on its own scope and listing, never through its charts: a caller
        # who may list dashboards but not charts still sees the dashboards built on the product.
        candidates = set(dashboards) | set(contains)
        visible_dashboards = self.viewer.dashboards([superset_id(urn, DASHBOARD_PREFIX) for urn in candidates])
        for urn in sorted(candidates):
            dashboard_id = superset_id(urn, DASHBOARD_PREFIX)
            if dashboard_id not in visible_dashboards:
                continue
            self._consumer(graph, "dashboard", "dashboard", urn, dashboard_id, visible_dashboards[dashboard_id])
            held = [chart for chart in contains.get(urn, []) if chart in graph.nodes]
            for chart in held:
                graph.link(chart, urn, "SHOWN_ON")
            if not held:
                graph.link(own_urn, urn, "CONSUMED_BY")

        for product_id, name in products.items():
            if product_id == str(data_product.id) or not self.viewer.may_view_product(product_id):
                continue
            urn = product_urn(product_id)
            node = _node(urn, LANE_CONSUMERS, "dataProduct", name, LOGICAL_PLATFORM, urn)
            node["portal_url"] = PORTAL_PATHS["dataProduct"].format(product_id)
            aspects = self._aspects_of("dataproduct", urn)
            if aspects is None:
                node["status"] = STATUS_NOT_CATALOGUED
            graph.add(self._described(node, aspects) if aspects else node)
            graph.link(own_urn, urn, "FEEDS")

    def _consumer(self, graph: _Graph, entity_type: str, node_type: str, urn: str, asset_id: str, title: str) -> None:
        found = self._aspects_of(entity_type, urn)
        aspects = found or {}
        info = aspects.get(f"{entity_type}Info") or {}
        node = _node(urn, LANE_CONSUMERS, node_type, title or info.get("title") or urn, "superset", urn)
        if found is None:
            node["status"] = STATUS_NOT_CATALOGUED
        node["description"] = info.get("description") or None
        node["last_changed"] = _changed_at(info)
        node["portal_url"] = PORTAL_PATHS[node_type].format(asset_id)
        graph.add(self._described(node, aspects))

    def _product_of_job(self, job_urn: str, own_name: str) -> Dict[str, str]:
        """The product whose DAG this task belongs to: the DAG id is the product's name."""
        flow = job_urn[len("urn:li:dataJob:(") :].rsplit(",", 1)[0]
        dag_id = flow.split(",")[1] if flow.count(",") >= 2 else ""
        if not dag_id or dag_id == own_name:
            return {}
        from data_product.models import DataProduct

        product = DataProduct.objects.filter(name=dag_id).only("id", "name").first()
        return {str(product.id): product.name} if product else {}

    def _product_of_dataset(self, dataset_urn: str) -> Dict[str, str]:
        """The product a downstream logical dataset belongs to, through DataHub's product membership."""
        if dataset_platform(dataset_urn) != LOGICAL_PLATFORM:
            return {}
        found = {}
        for rel in self.client.get_all_relationships(dataset_urn, ["DataProductContains"], direction="INCOMING"):
            urn = str(((rel or {}).get("entity") or {}).get("urn") or "")
            if urn.startswith(PRODUCT_PREFIX):
                aspects = self._aspects_of("dataproduct", urn) or {}
                name = (aspects.get("dataProductProperties") or {}).get("name") or dataset_name(dataset_urn)
                found[urn[len(PRODUCT_PREFIX) :]] = name
        return found

    # -- ownership, domain, tags -------------------------------------------

    def _described(self, node: dict, aspects: Optional[dict]) -> dict:
        aspects = aspects or {}
        if (aspects.get("status") or {}).get("removed"):
            node["status"] = STATUS_REMOVED
        for entry in (aspects.get("ownership") or {}).get("owners") or []:
            owner = str(entry.get("owner") or "")
            if not owner:
                continue
            kind = "group" if owner.startswith(GROUP_PREFIX) else "user"
            person = {"urn": owner, "name": self._display_name(owner), "kind": kind, "type": entry.get("type")}
            node["owners"].append(person)
            if kind == "group" and node["team"] is None:
                node["team"] = {"urn": owner, "name": person["name"]}
        domains = (aspects.get("domains") or {}).get("domains") or []
        if domains:
            node["domain"] = {"urn": domains[0], "name": self._display_name(domains[0])}
        node["tags"] = [
            str(tag.get("tag") or "").removeprefix("urn:li:tag:")
            for tag in (aspects.get("globalTags") or {}).get("tags") or []
            if tag.get("tag")
        ]
        return node

    def _display_name(self, urn: str) -> str:
        """A person's, group's or domain's display name; the name in the urn when DataHub has none."""
        if urn in self._names:
            return self._names[urn]
        fallback = urn.rsplit(":", 1)[-1]
        name = fallback
        try:
            if urn.startswith(USER_PREFIX):
                aspects = self.client.get_entity("corpuser", urn) or {}
                info = aspects.get("corpUserEditableInfo") or {}
                basic = aspects.get("corpUserInfo") or {}
                name = info.get("displayName") or basic.get("displayName") or basic.get("fullName") or fallback
            elif urn.startswith(GROUP_PREFIX):
                aspects = self.client.get_entity("corpgroup", urn) or {}
                name = (aspects.get("corpGroupInfo") or {}).get("displayName") or fallback
            elif urn.startswith("urn:li:domain:"):
                aspects = self.client.get_entity("domain", urn) or {}
                name = (aspects.get("domainProperties") or {}).get("name") or fallback
        except DataHubError:
            name = fallback
        self._names[urn] = name
        return name

    # -- fallback ----------------------------------------------------------

    def fallback(self, data_product, fixed_document: dict, reason: str) -> dict:
        """Today's fixed stages, laid out in the same lanes; the product node carries its owner and team."""
        graph = _Graph()
        lineage = (fixed_document or {}).get("lineage") or {}
        context = (fixed_document or {}).get("data_product") or {}
        product = product_urn(data_product.id)

        def node_id(key: Optional[str]) -> str:
            # The registry stage stands for the product itself, under the product's urn.
            return product if key == "backend_db" else f"stage:{key}"

        for stage in lineage.get("nodes") or []:
            key = str(stage.get("stage") or "")
            lane = LANE_SOURCES if key.startswith("hop_input_") else _FIXED_LANES.get(key)
            if lane is None:
                continue
            # A generic stage, whatever the template calls it: the fixed Superset stage is an anchor,
            # not a chart the caller was shown by Superset, so it must never pass for one or count.
            node = _node(node_id(key), lane, "stage", stage.get("title") or key, stage.get("platform") or "")
            node["urn"] = stage.get("urn")
            node["subtype"] = key
            node["status"] = STATUS_OK if stage.get("exists_in_datahub") else STATUS_NOT_CATALOGUED
            node["description"] = (stage.get("context") or {}).get("role")
            if key == "airflow":
                node["schedule"] = _flow_schedule({}, data_product)
            if key == "hop":
                node["flow_id"] = node_id("airflow")
                detail = stage.get("hop")
                if isinstance(detail, dict) and detail.get("transform_count"):
                    node["hop"] = detail
            if key == "backend_db":
                node.update(self._fixed_product(data_product, context))
                node.update(urn=product, subtype=None, status=_FALLBACK_PRODUCT_STATUS.get(reason, STATUS_UNKNOWN))
            graph.add(node)
        for edge in lineage.get("edges") or []:
            upstream = node_id(edge.get("upstream"))
            downstream = node_id(edge.get("downstream"))
            if (
                upstream in graph.nodes
                and downstream in graph.nodes
                and graph.nodes[upstream]["lane"] == LANE_PIPELINE
                and graph.nodes[downstream]["lane"] == LANE_PIPELINE
            ):
                continue
            if upstream == node_id("clickhouse") and downstream == product:
                continue
            graph.link(upstream, downstream, edge.get("relationship") or "")

        product_node = graph.nodes.get(product)
        if product_node is not None:
            self._product_contracts(graph, data_product, product_node)
            clickhouse = node_id("clickhouse")
            for node in graph.nodes.values():
                if node.get("subtype") == "logical":
                    graph.link(clickhouse, node["id"], "UPSTREAM_OF")
        self._hide_sources(graph, fixed_document, data_product)
        return _summary(graph, SOURCE_FIXED, reason)

    @staticmethod
    def _fixed_product(data_product, context: dict) -> dict:
        owner = context.get("owner") or {}
        team = context.get("team") or {}
        team_name = team.get("name") if isinstance(team, dict) else None
        return {
            "type": "dataProduct",
            "name": data_product.name,
            "platform": LOGICAL_PLATFORM,
            "owners": [{"urn": None, "name": owner.get("name"), "kind": "user", "type": "TECHNICAL_OWNER"}]
            if owner.get("name")
            else [],
            "team": {"urn": None, "name": team_name} if team_name else None,
            "domain": {"urn": None, "name": context["domain"]} if context.get("domain") else None,
            "tags": list(context.get("tags") or []),
            "last_changed": context.get("last_update"),
            "portal_url": PORTAL_PATHS["dataProduct"].format(data_product.id),
        }

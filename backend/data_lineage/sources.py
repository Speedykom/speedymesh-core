"""Which of a product's upstream inputs the caller may see by name.

A Hop pipeline's inputs name other things: another team's data product,
an uploaded file, an HTTP host, a database connection. Viewing a product
does not grant any of those names:

* an input that is another data product is named only to a caller who
  holds the view scope on that product, as a downstream product is;
* any other input is named only to a caller who may consume this product.

A hidden input keeps its place in the graph and its kind ("Data product",
"External source"), so the shape of the lineage stays readable, but loses
its title, urn, DataHub detail and the reference the pipeline reads it by.
"""

from typing import Iterable, Optional

from . import urns

HOP_INPUT_PREFIX = "hop_input_"
DATASET_URN_PREFIX = "urn:li:dataset:"

# What a hidden input is shown as, by the kind ``LineageService`` resolved it to.
SOURCE_TYPE_LABELS = {
    "data_product": "Data product",
    "upload": "Uploaded file",
    "file": "File input",
    "http": "External source",
    "service": "External service",
    "database": "Database source",
}
UNKNOWN_SOURCE_LABEL = "Input"
DATASET_SOURCE_LABEL = "Dataset"
HIDDEN_EDGE_DESCRIPTION = "Read by the Hop pipeline."


def is_hop_input(stage: Optional[dict]) -> bool:
    return isinstance(stage, dict) and str(stage.get("stage") or "").startswith(HOP_INPUT_PREFIX)


def upstream_product_id(stage: Optional[dict]) -> Optional[str]:
    """The id of the data product a Hop input reads, when it reads one."""
    upstream = ((stage or {}).get("context") or {}).get("upstream_data_product")
    if isinstance(upstream, dict) and upstream.get("id"):
        return str(upstream["id"])
    return None


def source_label(stage: Optional[dict], product_id: Optional[str] = None) -> str:
    """The kind of an input, all a caller who may not see it is told."""
    if product_id or upstream_product_id(stage):
        return SOURCE_TYPE_LABELS["data_product"]
    source_type = ((stage or {}).get("context") or {}).get("source_type")
    return SOURCE_TYPE_LABELS.get(source_type, UNKNOWN_SOURCE_LABEL)


def may_see_source(viewer, product_id: Optional[str]) -> bool:
    """Another product by its own view scope, anything else by consume on this one. Unsure means no."""
    if product_id:
        try:
            return bool(viewer.may_view_product(product_id))
        except Exception:
            return False
    return bool(getattr(viewer, "may_consume", False))


def product_of_source(urn: Optional[str]) -> Optional[str]:
    """The product whose parquet a dataset urn is.

    Either the product's own object, ``data-products/<owner>/<name>/<name>.parquet``,
    or the copy a pipeline built on it reads, ``pipelines/external_files/<user>/<name>.parquet``.
    """
    urn = str(urn or "")
    if urns.dataset_platform(urn) != urns.PLATFORM_S3:
        return None
    parts = urns.dataset_name(urn).split("/")
    if len(parts) != 4:
        return None
    if parts[0] == "data-products" and parts[3] == f"{parts[2]}.parquet":
        name = parts[2]
    elif parts[:2] == ["pipelines", "external_files"] and parts[3].endswith(".parquet"):
        name = parts[3].removesuffix(".parquet")
    else:
        return None
    if not name:
        return None
    from data_product.models import DataProduct

    product = DataProduct.objects.filter(name=name).only("id").first()
    return str(product.id) if product else None


def hop_input_index(stage_key: str) -> Optional[int]:
    """``hop_input_<n>`` is the n-th entry of the Hop detail's ``inputs``."""
    suffix = str(stage_key or "").removeprefix(HOP_INPUT_PREFIX)
    return int(suffix) if suffix.isdigit() and str(stage_key).startswith(HOP_INPUT_PREFIX) else None


def scrub_hop_inputs(detail, stage_keys: Iterable[str]) -> None:
    """Drop the reference (file path, URL, connection) of each hidden input from the parsed Hop detail."""
    inputs = detail.get("inputs") if isinstance(detail, dict) else None
    if not isinstance(inputs, list):
        return
    for key in stage_keys:
        index = hop_input_index(key)
        if index is not None and 0 <= index < len(inputs) and isinstance(inputs[index], dict):
            inputs[index]["reference"] = None


def _job_input_urns(nodes: list) -> list:
    """The dataset urns DataHub says the Hop and Airflow jobs read."""
    found = []
    for node in nodes:
        if not isinstance(node, dict) or node.get("stage") not in ("hop", "airflow"):
            continue
        technical = node.get("technical")
        if isinstance(technical, dict):
            for holder in [technical, *(technical.get("jobs") or [])]:
                if isinstance(holder, dict):
                    found.extend(str(urn) for urn in holder.get("input_datasets") or [] if isinstance(urn, str))
        if node.get("stage") == "hop":
            upstream = (node.get("datahub_relationships") or {}).get("upstream") or []
            found.extend(str(entry.get("urn") or "") for entry in upstream if isinstance(entry, dict))
    return [urn for urn in found if urn.startswith(DATASET_URN_PREFIX)]


def _hidden_job_inputs(nodes: list, viewer, own_product_id: str, stage_urns: set) -> set:
    """The job inputs with no Hop input node of their own that the caller may not see."""
    hidden = set()
    for urn in set(_job_input_urns(nodes)) - stage_urns:
        product_id = product_of_source(urn)
        if product_id and product_id == own_product_id:
            continue
        if not may_see_source(viewer, product_id):
            hidden.add(urn)
    return hidden


def _drop_input_datasets(technical, hidden_urns: set) -> None:
    """Remove the hidden urns from a node's ``input_datasets`` and its jobs' ``input_datasets``."""
    if not isinstance(technical, dict):
        return
    for holder in [technical, *(technical.get("jobs") or [])]:
        if isinstance(holder, dict) and isinstance(holder.get("input_datasets"), list):
            holder["input_datasets"] = [urn for urn in holder["input_datasets"] if str(urn) not in hidden_urns]


def hide_lineage_sources(document: dict, viewer) -> None:
    """Reduce each input the caller may not see, in the raw lineage nodes, edges and job detail, to its kind."""
    lineage = (document or {}).get("lineage") or {}
    nodes = lineage.get("nodes") or []
    own_product_id = str(((document or {}).get("data_product") or {}).get("id") or "")
    hidden_stages = set()
    hidden_urns = set()
    stage_urns = set()
    for node in nodes:
        if not is_hop_input(node):
            continue
        if node.get("urn"):
            stage_urns.add(str(node["urn"]))
        if may_see_source(viewer, upstream_product_id(node)):
            continue
        hidden_stages.add(node["stage"])
        if node.get("urn"):
            hidden_urns.add(str(node["urn"]))
        node["title"] = source_label(node)
        node["urn"] = None
        node["technical"] = None
        node["datahub_relationships"] = {"upstream": [], "downstream": []}
        context = node.get("context")
        if isinstance(context, dict):
            for key in ("reference", "upstream_data_product"):
                context.pop(key, None)
    hidden_urns |= _hidden_job_inputs(nodes, viewer, own_product_id, stage_urns)
    if not hidden_stages and not hidden_urns:
        return

    for node in nodes:
        if not isinstance(node, dict):
            continue
        relationships = node.get("datahub_relationships")
        if isinstance(relationships, dict):
            for direction, entries in relationships.items():
                if isinstance(entries, list):
                    relationships[direction] = [
                        entry
                        for entry in entries
                        if not (isinstance(entry, dict) and str(entry.get("urn") or "") in hidden_urns)
                    ]
        _drop_input_datasets(node.get("technical"), hidden_urns)
        if node.get("stage") == "hop":
            scrub_hop_inputs(node.get("hop"), hidden_stages)

    for edge in lineage.get("edges") or []:
        if not isinstance(edge, dict):
            continue
        if edge.get("upstream") in hidden_stages:
            edge["upstream_urn"] = None
            if not getattr(viewer, "may_consume", False):
                # The description names the Hop transform, pipeline detail a viewer does not get.
                edge["description"] = HIDDEN_EDGE_DESCRIPTION

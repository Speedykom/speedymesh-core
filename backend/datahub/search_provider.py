"""The DataHub search provider: ``searchAcrossEntities``, mapped back to SpeedyMesh ids.

Registered by ``DatahubConfig.ready()``, so it exists only with the module
on; the search endpoint asks it first and answers from the ORM provider
when it cannot answer. The index is never the authority: a hit is a type
and an id, the endpoint loads the row and decides what the caller sees.
Private and team-only products are in the index on purpose.

A dataProduct urn carries the product uuid; a logical dataset urn carries
the product name and the port, and resolves to the product; a Superset
dashboard or chart urn carries the Superset id; a corpuser urn carries the
username. An Airflow dataFlow urn carries the DAG id, which is the name of
the product the DAG builds; the pipeline is the one the product names
(``data_pipeline``) under the product's owner, the rule the lineage view
uses (``hop_source.locate``), and a dataJob of that DAG, the ``.hpl`` Hop
task among them, maps to the same pipeline with the task name as its
match. A DAG no product is named after maps to nothing. Anything else
cannot be mapped and is dropped.

The index knows only the pipelines Airflow runs, so ``pipeline`` is a
partial type: the endpoint asks the ORM provider for pipelines as well.
A domain, tag or owner filter leaves no pipeline in the index query, as
in the ORM provider, which applies the owner filter to pipelines itself.
Contracts have no entity of their own in the index, so they always come
from the ORM provider.
"""

import logging
import uuid
from collections import defaultdict
from typing import Dict, List, Optional, Set, Tuple, Union

from django.core.exceptions import ValidationError

from core.search_providers import Batch, Candidate, SearchProviderUnavailable
from data_contract.visibility import contract_owners, product_owner_id, same_owner
from data_lineage.datahub_client import DataHubError
from data_lineage.hop_source import pipeline_stem
from data_product.models import DataProduct
from pipeline.models import Pipeline
from utils.usernames import is_reserved_username

from .datasets import PLATFORM_URN, is_logical_dataset_urn, logical_dataset_urn, port_names
from .emitters import domain_urn, tag_urn
from .gms import GmsWriter
from .identity_sync import user_urn

logger = logging.getLogger(__name__)

ENTITY_TYPES: Dict[str, Tuple[str, ...]] = {
    "data_product": ("DATA_PRODUCT", "DATASET"),
    "dashboard": ("DASHBOARD",),
    "chart": ("CHART",),
    "pipeline": ("DATA_FLOW", "DATA_JOB"),
    "user": ("CORP_USER",),
}
# Types the index holds only in part; the endpoint asks the fallback for them too.
PARTIAL_TYPES = frozenset({"pipeline"})
PIPELINE_ENTITIES = frozenset(ENTITY_TYPES["pipeline"])
# DataHub's matched field names in the endpoint's vocabulary, per entity kind and discovery fields first. The
# same DataHub field means different things on different kinds: a logical dataset's name is product.port, a
# detail, never the product's name. A field not listed for its kind cannot be classified and gives no hint.
FIELDS: Dict[str, Dict[str, str]] = {
    "data_product": {
        "name": "name",
        "tags": "tag",
        "domains": "domain",
        "owners": "owner",
        "description": "description",
    },
    "dataset": {
        "name": "port",
        "qualifiedName": "port",
        "description": "description",
        "fieldPaths": "schema_field",
        "fieldDescriptions": "schema_field",
        "editedFieldDescriptions": "schema_field",
    },
    "dashboard": {"name": "name", "title": "name", "description": "description"},
    "chart": {"name": "name", "title": "name", "description": "description"},
    # The flow's name is the DAG id, a job's name the task id: details of the pipeline, its owner's to see.
    "flow": {"name": "flow", "id": "flow", "description": "description"},
    "job": {"name": "task", "id": "task", "description": "description"},
    "user": {"displayName": "name", "fullName": "name", "username": "name", "name": "name"},
}
PRODUCT_PREFIX = "urn:li:dataProduct:"
USER_PREFIX = "urn:li:corpuser:"
DASHBOARD_PREFIX = "urn:li:dashboard:(superset,"
CHART_PREFIX = "urn:li:chart:(superset,"
DATASET_PREFIX = f"urn:li:dataset:({PLATFORM_URN},"
FLOW_PREFIX = "urn:li:dataFlow:(airflow,"
JOB_PREFIX = f"urn:li:dataJob:({FLOW_PREFIX}"

QUERY = """query search($input: SearchAcrossEntitiesInput!) {
  searchAcrossEntities(input: $input) {
    searchResults {
      entity {
        urn
        ... on Dashboard { properties { name } }
        ... on Chart { properties { name } }
        ... on CorpUser { info { displayName } }
      }
      matchedFields { name value }
    }
  }
}"""


def search_input(query: str, filters: dict, start: int, count: int) -> dict:
    """The ``SearchAcrossEntitiesInput``: types mapped, one AND group of filters, a stable urn sort."""
    types = [entity for name in filters.get("types") or ENTITY_TYPES for entity in ENTITY_TYPES.get(name, ())]
    if filters.get("domain") or filters.get("tags") or filters.get("owner"):
        types = [entity for entity in types if entity not in PIPELINE_ENTITIES]
    criteria = []
    if filters.get("domain"):
        criteria.append({"field": "domains", "values": [domain_urn(filters["domain"])], "condition": "EQUAL"})
    for tag in filters.get("tags") or []:
        criteria.append({"field": "tags", "values": [tag_urn(tag)], "condition": "EQUAL"})
    if filters.get("owner"):
        criteria.append({"field": "owners", "values": [user_urn(filters["owner"])], "condition": "EQUAL"})
    spec = {
        "types": types,
        "query": query,
        "start": start,
        "count": count,
        "sortInput": {"sortCriteria": [{"field": "urn", "sortOrder": "ASCENDING"}]},
    }
    if criteria:
        spec["orFilters"] = [{"and": criteria}]
    return spec


def _results(data: object) -> List[object]:
    """The raw entries of one page, readable or not: their number is what the index read."""
    page = data.get("searchAcrossEntities") if isinstance(data, dict) else None
    hits = page.get("searchResults") if isinstance(page, dict) else None
    if not isinstance(hits, list):
        raise SearchProviderUnavailable("GMS answered the search with a page the provider cannot read")
    return hits


def _match(fields: object, kind: str) -> dict:
    """The matched field in the endpoint's vocabulary for this kind, a discovery field before a detail; {} if none."""
    vocabulary = FIELDS[kind]
    matched: Dict[str, str] = {}
    for field in fields if isinstance(fields, list) else []:
        if isinstance(field, dict) and field.get("name") in vocabulary and field.get("value") is not None:
            matched.setdefault(field["name"], str(field["value"]))
    for name, ours in vocabulary.items():
        if name in matched:
            return {"field": ours, "value": matched[name]}
    return {}


def _superset_id(urn: str, prefix: str) -> str:
    """The Superset id in a dashboard or chart urn, empty for any other shape."""
    if not urn.startswith(prefix) or not urn.endswith(")"):
        return ""
    # With a platform instance the name is <instance>.<id>; the recipe sets none.
    name = urn[len(prefix) : -1].rsplit(".", 1)[-1]
    return name if name.isdigit() else ""


def _dataset_name(urn: str) -> str:
    parts = urn[len(DATASET_PREFIX) : -1].split(",")
    return parts[0] if len(parts) == 2 and urn.endswith(")") else ""


def _heads(name: str) -> List[str]:
    """The product names a dataset name can start with, longest first: a.b.c gives a.b, then a."""
    heads = []
    head = name
    while "." in head:
        head = head.rsplit(".", 1)[0]
        heads.append(head)
    return heads


def _canonical_uuid(value: str) -> str:
    try:
        return str(uuid.UUID(value))
    except ValueError:
        return ""


def _dataset_products(dataset_urns: List[str]) -> Tuple[Dict[str, str], Set[str]]:
    """Logical dataset urn to the product that generates it, exactly as the emitter names its ports.

    Every product whose name could start a hit's dataset name is loaded, and
    the urns it generates from its own output ports (``port_names``, the
    emitter's rule) are compared with the hits' urns; nothing is guessed from
    a prefix. Product ``a`` with port ``b.c`` and product ``a.b`` with port
    ``c`` would both generate ``a.b.c``: such an urn names no single product
    and maps to none.

    Also the mapped urns whose port names a contract that is not the product's
    owner's: the emitter gives those no schema (``logical_dataset_entries``), so
    a column the index still holds for one is stale and not the product's to
    match on.
    """
    wanted = set(dataset_urns)
    heads = {head for urn in wanted for head in _heads(_dataset_name(urn))}
    if not heads:
        return {}, set()
    generators: Dict[str, Set[str]] = defaultdict(set)
    # Mapped urn to (product owner, the port's contract id).
    bindings: Dict[str, Tuple[Optional[str], str]] = {}
    for product in DataProduct.objects.filter(name__in=heads).only("id", "name", "output_ports", "team"):
        ports = product.output_ports if isinstance(product.output_ports, list) else []
        for port, name in zip(ports, port_names(ports), strict=True):
            urn = logical_dataset_urn(product.name, name)
            generators[urn].add(str(product.id))
            if urn in wanted:
                contract_id = str(port.get("dataContractId") or "").strip() if isinstance(port, dict) else ""
                bindings[urn] = (product_owner_id(product), _canonical_uuid(contract_id))
    products = {urn: next(iter(ids)) for urn, ids in generators.items() if urn in wanted and len(ids) == 1}
    owners = contract_owners({bindings[urn][1] for urn in products if bindings[urn][1]})
    foreign = {
        urn for urn in products if bindings[urn][1] and not same_owner(owners.get(bindings[urn][1]), bindings[urn][0])
    }
    return products, foreign


def _dag_of(urn: str) -> Optional[Tuple[str, str, str]]:
    """(kind, DAG id, task id) of an Airflow flow or job urn; None for any other shape."""
    if urn.startswith(JOB_PREFIX) and urn.endswith(")"):
        flow, _, task = urn[len(JOB_PREFIX) : -1].partition("),")
        dag, _, _ = flow.rpartition(",")
        return ("job", dag, task) if dag and task else None
    if urn.startswith(FLOW_PREFIX) and urn.endswith(")"):
        dag, _, _ = urn[len(FLOW_PREFIX) : -1].rpartition(",")
        return ("flow", dag, "") if dag else None
    return None


def _owner_of(product: DataProduct) -> str:
    try:
        return str(uuid.UUID(product.owner_id))
    except (ValidationError, ValueError):
        return ""


def _dag_pipelines(dag_ids: Set[str]) -> Dict[str, str]:
    """DAG id to the id of the pipeline it runs: the product's pipeline file under the product's owner."""
    keys: Dict[str, Tuple[str, str]] = {}
    for product in DataProduct.objects.filter(name__in=dag_ids).only("name", "data_pipeline", "team"):
        stem, owner = pipeline_stem(product.data_pipeline), _owner_of(product)
        if stem and owner:
            keys[product.name] = (stem, owner)
    if not keys:
        return {}
    rows = Pipeline.objects.filter(
        name__in={stem for stem, _ in keys.values()}, owner_id__in={owner for _, owner in keys.values()}
    ).values_list("name", "owner_id", "id")
    # Names are unique per owner, so a (name, owner) pair is one pipeline at most.
    ids = {(name, str(owner_id)): str(pipeline_id) for name, owner_id, pipeline_id in rows}
    return {dag: ids[key] for dag, key in keys.items() if key in ids}


def _title(entity: dict, *path: str) -> str:
    value = entity
    for key in path:
        value = value.get(key) if isinstance(value, dict) else None
    return str(value or "")


def candidates_of(hits: List[object]) -> List[Candidate]:
    """The hits as candidates, in the index's order; a hit that maps to nothing is dropped."""
    entries: List[Union[Candidate, Tuple[str, dict], Tuple[str, str, dict]]] = []
    for hit in hits:
        if not isinstance(hit, dict):
            continue
        entity = hit.get("entity") if isinstance(hit.get("entity"), dict) else {}
        urn = str(entity.get("urn") or "")
        fields = hit.get("matchedFields")
        if urn.startswith(PRODUCT_PREFIX) and len(urn) > len(PRODUCT_PREFIX):
            entries.append(Candidate("data_product", urn[len(PRODUCT_PREFIX) :], _match(fields, "data_product")))
        elif is_logical_dataset_urn(urn) and _dataset_name(urn):
            entries.append((urn, _match(fields, "dataset")))
        elif _superset_id(urn, DASHBOARD_PREFIX):
            title = _title(entity, "properties", "name")
            match = _match(fields, "dashboard")
            entries.append(Candidate("dashboard", _superset_id(urn, DASHBOARD_PREFIX), match, title=title))
        elif _superset_id(urn, CHART_PREFIX):
            title = _title(entity, "properties", "name")
            entries.append(Candidate("chart", _superset_id(urn, CHART_PREFIX), _match(fields, "chart"), title=title))
        elif dag_parts := _dag_of(urn):
            entries.append(("dag", dag_parts[1], _match(fields, dag_parts[0])))
        elif urn.startswith(USER_PREFIX) and len(urn) > len(USER_PREFIX):
            title = _title(entity, "info", "displayName")
            entries.append(Candidate("user", urn[len(USER_PREFIX) :], _match(fields, "user"), title=title))
        else:
            logger.debug("a search hit of kind %s cannot be mapped to a SpeedyMesh entity and is dropped", _kind(urn))
    dataset_urns = [entry[0] for entry in entries if isinstance(entry, tuple) and len(entry) == 2]
    product_ids, foreign = _dataset_products(dataset_urns) if dataset_urns else ({}, set())
    dag_ids = {entry[1] for entry in entries if isinstance(entry, tuple) and len(entry) == 3}
    pipeline_ids = _dag_pipelines(dag_ids) if dag_ids else {}
    candidates = []
    for entry in entries:
        if isinstance(entry, Candidate):
            candidates.append(entry)
        elif len(entry) == 3:
            if entry[1] in pipeline_ids:
                candidates.append(Candidate("pipeline", pipeline_ids[entry[1]], entry[2]))
            else:
                logger.debug("an Airflow hit names no SpeedyMesh pipeline and is dropped")
        elif entry[0] in product_ids and entry[0] in foreign and entry[1].get("field") == "schema_field":
            logger.info("a column hit on %s is not from a contract of the product's owner and is dropped", entry[0])
        elif entry[0] in product_ids:
            candidates.append(Candidate("data_product", product_ids[entry[0]], entry[1]))
        else:
            logger.debug("a logical dataset hit names no single product and is dropped")
    return candidates


def _kind(urn: str) -> str:
    parts = urn.split(":", 3)
    return parts[2] if len(parts) > 2 else "unknown"


class DataHubProvider:
    name = "datahub"
    types = frozenset(ENTITY_TYPES)
    partial = PARTIAL_TYPES

    def search(self, query: str, filters: dict, start: int, count: int) -> Batch:
        if filters.get("owner") and is_reserved_username(str(filters["owner"])):
            # Nothing is owned by DataHub's root actor in the platform's sense.
            return Batch([], scanned=0)
        spec = search_input(query, filters, start, count)
        if not spec["types"]:
            # An empty type list would search every entity type.
            return Batch([], scanned=0)
        writer = GmsWriter()
        if not writer.is_configured:
            raise SearchProviderUnavailable("GMS is not configured")
        try:
            data = writer.graphql(QUERY, {"input": spec})
        except DataHubError as exc:
            # The type alone: a GMS error text can echo the response body.
            raise SearchProviderUnavailable(type(exc).__name__) from exc
        hits = _results(data)
        return Batch(candidates_of(hits), scanned=len(hits))

"""The DataHub search provider: ``searchAcrossEntities``, mapped back to SpeedyMesh ids.

Registered by ``DatahubConfig.ready()``, so it exists only with the module
on; the search endpoint asks it first and answers from the ORM provider
when it cannot answer. The index is never the authority: a hit is a type
and an id, the endpoint loads the row and decides what the caller sees.
Private and team-only products are in the index on purpose.

A dataProduct urn carries the product uuid; a logical dataset urn carries
the product name and the port, and resolves to the product; a Superset
dashboard or chart urn carries the Superset id; a corpuser urn carries the
username. Anything else cannot be mapped and is dropped. Pipelines and
contracts have no entity of their own in the index yet, so this provider
does not list those types and the endpoint keeps asking the ORM provider
for them.
"""

import logging
from collections import defaultdict
from typing import Dict, List, Set, Tuple, Union

from core.search_providers import Batch, Candidate, SearchProviderUnavailable
from data_lineage.datahub_client import DataHubError
from data_product.models import DataProduct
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
    "user": ("CORP_USER",),
}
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
    },
    "dashboard": {"name": "name", "title": "name", "description": "description"},
    "chart": {"name": "name", "title": "name", "description": "description"},
    "user": {"displayName": "name", "fullName": "name", "username": "name", "name": "name"},
}
PRODUCT_PREFIX = "urn:li:dataProduct:"
USER_PREFIX = "urn:li:corpuser:"
DASHBOARD_PREFIX = "urn:li:dashboard:(superset,"
CHART_PREFIX = "urn:li:chart:(superset,"
DATASET_PREFIX = f"urn:li:dataset:({PLATFORM_URN},"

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


def _dataset_products(dataset_urns: List[str]) -> Dict[str, str]:
    """Logical dataset urn to the product that generates it, exactly as the emitter names its ports.

    Every product whose name could start a hit's dataset name is loaded, and
    the urns it generates from its own output ports (``port_names``, the
    emitter's rule) are compared with the hits' urns; nothing is guessed from
    a prefix. Product ``a`` with port ``b.c`` and product ``a.b`` with port
    ``c`` would both generate ``a.b.c``: such an urn names no single product
    and maps to none.
    """
    wanted = set(dataset_urns)
    heads = {head for urn in wanted for head in _heads(_dataset_name(urn))}
    if not heads:
        return {}
    generators: Dict[str, Set[str]] = defaultdict(set)
    for product_id, name, ports in DataProduct.objects.filter(name__in=heads).values_list("id", "name", "output_ports"):
        for port in port_names(ports if isinstance(ports, list) else []):
            generators[logical_dataset_urn(name, port)].add(str(product_id))
    return {urn: next(iter(ids)) for urn, ids in generators.items() if urn in wanted and len(ids) == 1}


def _title(entity: dict, *path: str) -> str:
    value = entity
    for key in path:
        value = value.get(key) if isinstance(value, dict) else None
    return str(value or "")


def candidates_of(hits: List[object]) -> List[Candidate]:
    """The hits as candidates, in the index's order; a hit that maps to nothing is dropped."""
    entries: List[Union[Candidate, Tuple[str, dict]]] = []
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
        elif urn.startswith(USER_PREFIX) and len(urn) > len(USER_PREFIX):
            title = _title(entity, "info", "displayName")
            entries.append(Candidate("user", urn[len(USER_PREFIX) :], _match(fields, "user"), title=title))
        else:
            logger.debug("a search hit of kind %s cannot be mapped to a SpeedyMesh entity and is dropped", _kind(urn))
    dataset_urns = [entry[0] for entry in entries if isinstance(entry, tuple)]
    product_ids = _dataset_products(dataset_urns) if dataset_urns else {}
    candidates = []
    for entry in entries:
        if isinstance(entry, Candidate):
            candidates.append(entry)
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

    def search(self, query: str, filters: dict, start: int, count: int) -> Batch:
        writer = GmsWriter()
        if not writer.is_configured:
            raise SearchProviderUnavailable("GMS is not configured")
        if filters.get("owner") and is_reserved_username(str(filters["owner"])):
            # Nothing is owned by DataHub's root actor in the platform's sense.
            return Batch([], scanned=0)
        try:
            data = writer.graphql(QUERY, {"input": search_input(query, filters, start, count)})
        except DataHubError as exc:
            # The type alone: a GMS error text can echo the response body.
            raise SearchProviderUnavailable(type(exc).__name__) from exc
        hits = _results(data)
        return Batch(candidates_of(hits), scanned=len(hits))

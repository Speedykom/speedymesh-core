"""The search provider every deployment has.

Case-insensitive substring matches over the backend's own tables, the realm's
users through Keycloak and, with the Superset module on, Superset's
dashboards and charts, the way the lists search today. Organization and team
candidates come from the caller-specific directory context built once by the
endpoint; the result builder checks the same context again. Candidates come
in a fixed order, by type then by name, so the batches the endpoint pulls are
stable across calls. A private product of another team is still a candidate,
and the endpoint drops it.

A domain or tag filter leaves only products, the one type that carries them;
an owner filter leaves products, pipelines and contracts.
"""

import logging
from typing import Dict, List

from django.core.exceptions import ValidationError
from django.db.models import Q
from keycloak.exceptions import KeycloakError

from core.search_providers import CANDIDATE_BOUND, TYPES, Candidate
from data_contract.models import DataContract
from data_contract.visibility import contract_owners, product_owner_id, same_owner
from data_product.models import DataProduct
from pipeline.models import Pipeline
from utils.keycloak_auth import get_keycloak_admin

from . import superset

logger = logging.getLogger(__name__)

# Candidates one source returns at most: one past the bound, so the endpoint can prove "more" without DataHub.
LIMIT = CANDIDATE_BOUND + 1
# How much of a matched text travels with the hit.
EXCERPT = 120


def excerpt(text: str, query: str) -> str:
    """The part of a text around its first match, at most EXCERPT characters."""
    text = str(text or "")
    at = text.lower().find(query.lower())
    if at < 0 or len(text) <= EXCERPT:
        return text[:EXCERPT]
    start = max(0, at - EXCERPT // 3)
    return text[start : start + EXCERPT]


def field_names(schema) -> List[str]:
    """The property names of an ODCS schema (one object or a list of objects)."""
    objects = schema if isinstance(schema, list) else [schema]
    names = []
    for obj in objects:
        properties = obj.get("properties") if isinstance(obj, dict) else None
        for prop in properties if isinstance(properties, list) else []:
            name = str(prop.get("name") or "").strip() if isinstance(prop, dict) else ""
            if name:
                names.append(name)
    return names


def contract_field_matches(query: str) -> Dict[str, str]:
    """Contract id to the first schema field name containing the query."""
    needle = query.lower()
    matches = {}
    for contract_id, schema in DataContract.objects.values_list("id", "schema"):
        for name in field_names(schema):
            if needle in name.lower():
                matches[str(contract_id)] = name
                break
    return matches


def _description(product: DataProduct) -> dict:
    description = product.description
    if isinstance(description, dict):
        return description
    return {"purpose": str(description or "")}


def _product_match(
    product: DataProduct, query: str, contract_fields: Dict[str, str], contract_owners: Dict[str, str]
) -> dict:
    needle = query.lower()
    if needle in product.name.lower():
        return {"field": "name", "value": product.name}
    description = _description(product)
    purpose = str(description.get("purpose") or "")
    if needle in purpose.lower():
        return {"field": "purpose", "value": excerpt(purpose, query)}
    for tag in product.tags.all():
        if needle in tag.name.lower():
            return {"field": "tag", "value": tag.name}
    if product.domain is not None and needle in product.domain.name.lower():
        return {"field": "domain", "value": product.domain.name}
    # Limitations and usage are details, not discovery fields: they come after every discovery field.
    for key in ("limitations", "usage"):
        text = str(description.get(key) or "")
        if needle in text.lower():
            return {"field": "description", "value": excerpt(text, query)}
    # A product made before SPEED-920 may name another owner's contract; its columns are not the product's to show.
    version = product.data_contract_version
    contract_id = str(version.data_contract_id) if version else ""
    name = contract_fields.get(contract_id)
    if name and same_owner(contract_owners.get(contract_id), product_owner_id(product)):
        return {"field": "schema_field", "value": name}
    return {"field": "name", "value": product.name}


def _products(query: str, filters: dict, contract_fields: Dict[str, str]) -> List[Candidate]:
    matching = (
        Q(name__icontains=query)
        | Q(description__purpose__icontains=query)
        | Q(description__limitations__icontains=query)
        | Q(description__usage__icontains=query)
        | Q(tags__name__icontains=query)
        | Q(domain__name__icontains=query)
    )
    contract_owners_by_id = contract_owners(contract_fields)
    for contract_id, owner in contract_owners_by_id.items():
        # JSON containment is case-sensitive, the owner comparison is not: cover the spellings an id comes in.
        owned_by = Q()
        for spelling in {owner, owner.lower(), owner.upper()}:
            owned_by |= Q(team__members__contains=[{"role": "owner", "id": spelling}])
        matching |= Q(data_contract_version__data_contract_id=contract_id) & owned_by
    rows = DataProduct.objects.filter(matching)
    if filters.get("domain"):
        rows = rows.filter(domain_id=filters["domain"])
    for tag in filters.get("tags") or []:
        rows = rows.filter(tags__name__iexact=tag)
    if filters.get("owner_id"):
        rows = rows.filter(team__members__contains=[{"role": "owner", "id": filters["owner_id"]}])
    rows = (
        rows.distinct()
        .order_by("name")
        .select_related("domain", "data_contract_version")
        .prefetch_related("tags")[:LIMIT]
    )
    return [
        Candidate("data_product", str(row.id), _product_match(row, query, contract_fields, contract_owners_by_id))
        for row in rows
    ]


def _contract_match(contract: DataContract, query: str, contract_fields: Dict[str, str]) -> dict:
    needle = query.lower()
    if needle in contract.name.lower():
        return {"field": "name", "value": contract.name}
    description = contract.description if isinstance(contract.description, dict) else {}
    purpose = str(description.get("purpose") or "")
    if needle in purpose.lower():
        return {"field": "purpose", "value": excerpt(purpose, query)}
    field = contract_fields.get(str(contract.id))
    if field:
        return {"field": "schema_field", "value": field}
    return {}


def _contracts(query: str, filters: dict, contract_fields: Dict[str, str]) -> List[Candidate]:
    if filters.get("domain") or filters.get("tags"):
        return []
    matching = Q(name__icontains=query) | Q(description__purpose__icontains=query) | Q(id__in=list(contract_fields))
    rows = DataContract.objects.filter(matching)
    if filters.get("owner_id"):
        rows = rows.filter(team__contains=[{"role": "owner", "userID": filters["owner_id"]}])
    rows = rows.order_by("name")[:LIMIT]
    return [Candidate("data_contract", str(row.id), _contract_match(row, query, contract_fields)) for row in rows]


def _pipelines(query: str, filters: dict, contract_fields: Dict[str, str]) -> List[Candidate]:
    if filters.get("domain") or filters.get("tags"):
        return []
    rows = Pipeline.objects.filter(name__icontains=query)
    if filters.get("owner_id"):
        rows = rows.filter(owner_id=filters["owner_id"])
    try:
        # Names are unique per owner only; the id keeps the order stable across batches.
        rows = list(rows.order_by("name", "id")[:LIMIT])
    except ValidationError:
        # An owner id that is not a uuid owns no pipeline.
        return []
    return [Candidate("pipeline", str(row.id), {"field": "name", "value": row.name}) for row in rows]


def _users(query: str, filters: dict, contract_fields: Dict[str, str]) -> List[Candidate]:
    if filters.get("domain") or filters.get("tags") or filters.get("owner"):
        return []
    try:
        users = get_keycloak_admin().get_users({"search": query, "max": LIMIT})
    except KeycloakError as exc:
        logger.warning("Keycloak user search failed: %s", type(exc).__name__)
        return []
    needle = query.lower()
    candidates = []
    for user in sorted(users or [], key=lambda entry: str(entry.get("username") or "")):
        username = str(user.get("username") or "")
        if not username or user.get("serviceAccountClientId"):
            continue
        name = f"{user.get('firstName') or ''} {user.get('lastName') or ''}".strip() or username
        if needle in username.lower():
            matched = username
        elif needle in name.lower():
            matched = name
        else:
            # Keycloak's search also matches the email address, which a search hit never reveals.
            continue
        candidates.append(Candidate("user", username, {"field": "name", "value": matched}, title=name))
    return candidates


def _organizations(query: str, filters: dict, contract_fields: Dict[str, str]) -> List[Candidate]:
    if filters.get("domain") or filters.get("tags") or filters.get("owner"):
        return []
    directory = filters.get("directory")
    if directory is None:
        return []
    rows = directory.organizations.values()
    needle = query.lower()
    matches = [
        row
        for row in rows
        if isinstance(row, dict) and row.get("id") and row.get("name") and needle in str(row["name"]).lower()
    ]
    matches.sort(key=lambda row: (str(row["name"]).lower(), str(row["id"])))
    return [
        Candidate("organization", str(row["id"]), {"field": "name", "value": str(row["name"])})
        for row in matches[:LIMIT]
    ]


def _teams(query: str, filters: dict, contract_fields: Dict[str, str]) -> List[Candidate]:
    if filters.get("domain") or filters.get("tags") or filters.get("owner"):
        return []
    directory = filters.get("directory")
    if directory is None:
        return []
    rows = directory.teams.values()
    needle = query.lower()
    matches = [
        row
        for row in rows
        if isinstance(row, dict) and row.get("id") and row.get("name") and needle in str(row["name"]).lower()
    ]
    matches.sort(key=lambda row: (str(row["name"]).lower(), str(row["id"])))
    return [Candidate("team", str(row["id"]), {"field": "name", "value": str(row["name"])}) for row in matches[:LIMIT]]


def _dashboards(query: str, filters: dict, contract_fields: Dict[str, str]) -> List[Candidate]:
    if filters.get("domain") or filters.get("tags") or filters.get("owner"):
        return []
    return [
        Candidate("dashboard", dashboard_id, {"field": "name", "value": title}, title=title)
        for dashboard_id, title in superset.dashboards(query)
    ]


def _charts(query: str, filters: dict, contract_fields: Dict[str, str]) -> List[Candidate]:
    if filters.get("domain") or filters.get("tags") or filters.get("owner"):
        return []
    return [
        Candidate("chart", chart_id, {"field": "name", "value": title}, title=title)
        for chart_id, title in superset.charts(query)
    ]


SOURCES = {
    "data_product": _products,
    "dashboard": _dashboards,
    "chart": _charts,
    "pipeline": _pipelines,
    "data_contract": _contracts,
    "user": _users,
    "organization": _organizations,
    "team": _teams,
}


class OrmProvider:
    name = "orm"
    types = frozenset(TYPES)

    def search(self, query: str, filters: dict, start: int, count: int) -> List[Candidate]:
        wanted = [type_name for type_name in TYPES if type_name in (filters.get("types") or TYPES)]
        contract_fields = contract_field_matches(query) if {"data_product", "data_contract"} & set(wanted) else {}
        candidates: List[Candidate] = []
        for type_name in wanted:
            candidates.extend(SOURCES[type_name](query, filters, contract_fields))
        return candidates[start : start + count]

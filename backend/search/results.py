"""From candidates to the hits the caller may see (ADR 2026-10-06, section 6).

One permission lookup per request returns the product scopes the caller
holds. Each product hit gets exactly one outcome, in this order: consumable
when the caller holds the own, edit or consume scope; discoverable when the
caller holds the view scope, which the realm grants on every public product
and on team-only products within the team, so the lookup carries it; dropped
otherwise, before anything is counted.
A discoverable hit carries the discovery fields and nothing more: no
schema, no preview, no data, and a match only on a discovery field.

Dashboards and charts are listed for a caller whose token holds
dashboard:read or chart:read, the scopes the lists require today; the
middleware keeps the token's granted scopes on the request for that.
Products and pipelines likewise need data-product:read and pipeline:read on
top of search:read, so a super admin finds people and organizations but no
data-layer resource (SPEED-1594). Dashboards and charts are kept from the super
admin and the organization admin by role, since every role holds their scopes.
Their rows stay behind the guest token's consumption gate, so such a hit
is consumable only when the caller may consume (own or consume scope) a
product behind it, and that is settled for the hits on the page alone.
Pipelines are listed for their owner, the way the pipeline list is.
Contracts are listed for their owner, or when active and referenced by a
product of the same owner that the caller may consume (SPEED-902).
Users follow the role branches of the user list: a super admin finds
everyone, an organization admin the members of the organization, and a team
admin the members of the team. A standard user finds only people who own a
product visible to that caller. Directory hits are the caller's own groups,
groups that own a visible product, and groups the caller's existing
organization/team list permissions already expose.
"""

import logging
import uuid
from collections import defaultdict
from dataclasses import dataclass
from typing import Dict, FrozenSet, Iterable, List, Optional, Set, Tuple
from urllib.parse import quote

from django.core.cache import cache
from django.core.exceptions import ImproperlyConfigured, ValidationError
from keycloak.exceptions import KeycloakError

from core.roles import UserRole
from core.search_providers import CANDIDATE_BOUND, Candidate
from data_contract import visibility as contract_visibility
from data_contract.models import DataContract
from data_product.models import DataProduct
from organization.directory import organizations
from pipeline.models import Pipeline
from team.directory import teams_in_organization, teams_in_user_organization
from utils.decorators import DenySuperAdmin
from utils.keycloak_auth import GOVERNANCE_GROUP, DataProductScope, get_keycloak_admin, get_user_dp_permissions

from . import superset
from .orm import excerpt

logger = logging.getLogger(__name__)

CONSUMABLE = "consumable"
DISCOVERABLE = "discoverable"
# What makes a product consumable in search.
CONSUMABLE_SCOPES = frozenset({DataProductScope.OWN, DataProductScope.EDIT, DataProductScope.CONSUME})
# What opens the rows behind a dashboard or chart (the guest token rules in supersets/views.py).
ROW_SCOPES = frozenset({DataProductScope.OWN, DataProductScope.CONSUME})
# The match fields a discoverable hit may name.
DISCOVERY_FIELDS = frozenset({"name", "purpose", "owner", "team", "domain", "tag"})
# The details a consumable hit may name: limitations and usage, a contract column, a logical dataset (product.port),
# and of a pipeline the Airflow DAG (flow) or task (task) that runs it.
DETAIL_FIELDS = frozenset({"description", "schema_field", "port", "flow", "task"})
# The scope a token must hold for a hit type to be listed at all (the rest ride on search:read).
SCOPE_OF = {
    "data_product": "data-product:read",
    "dashboard": "dashboard:read",
    "chart": "chart:read",
    "pipeline": "pipeline:read",
    "data_contract": "data-contract:read",
}
# Dashboards and charts render an organization's data, but every role holds dashboard:read and chart:read (the
# scopes also open the home dashboards), so these roles are kept off them by role, as the Superset
# views do.
SUPERSET_TYPES = frozenset({"dashboard", "chart"})
NO_DATA_LAYER_ROLES = frozenset({UserRole.SUPER_ADMIN.value, UserRole.ORGANIZATION_ADMIN.value})
# Where a discoverable product is requested (POST with the product's id).
REQUEST_ACCESS = "/api/access_requests/"
SNIPPET = 200
OPEN = {
    "data_product": "/data-products/{}",
    "dashboard": "/dashboards/{}",
    "chart": "/charts/{}",
    "pipeline": "/pipelines/{}",
    "data_contract": "/data-contracts/{}",
    "user": "/people/{}",
    "organization": "/organizations/{}/profile",
    "team": "/teams/{}",
}
OWNER_USERNAME_CACHE_TTL = 60 * 60
OWNER_USERNAME_NEGATIVE_CACHE_TTL = 5 * 60
_CACHE_MISS = object()


@dataclass
class Caller:
    id: str
    username: str
    roles: List[str]
    teams: Set[str]
    # Product id to the scopes the caller holds on it.
    scopes: Dict[str, Set[DataProductScope]]
    # Every scope the token holds, as the middleware evaluated it; empty when it did not say.
    granted: FrozenSet[str]
    # The existing list endpoints this caller may enter. These are evaluated
    # from their real scope and permission-class gates, not inferred from role
    # names in search.
    may_list_organizations: bool = False
    may_list_teams: bool = False

    def may_list(self, type_name: str) -> bool:
        if type_name in SUPERSET_TYPES and NO_DATA_LAYER_ROLES & set(self.roles):
            return False
        scope = SCOPE_OF.get(type_name)
        return scope is None or scope in self.granted


class VisibleUsernames(set):
    """Visible usernames plus the group-member metadata Discover can reuse."""

    def __init__(self, values=(), *, titles=None, incomplete: bool = False, service_accounts=None):
        super().__init__(values)
        self.titles = titles or {}
        self.incomplete = incomplete
        # Search lists these as before; Discover leaves them out.
        self.service_accounts = set(service_accounts or ())


def canonical_product_owner(product: DataProduct) -> Optional[dict]:
    """Return the first owner with an id for owner visibility and profiles."""
    owner = product.owner
    if owner is None:
        return None
    return {"id": str(owner.id), "name": owner.username, "role": "owner", "username": owner.username}


def owner_username_cache_key(owner_id: str) -> str:
    return f"search:product-owner-username:{owner_id}"


def _cached_owner_username(owner_id: str, get_admin) -> str:
    cache_key = owner_username_cache_key(owner_id)
    cached = cache.get(cache_key, _CACHE_MISS)
    if cached is not _CACHE_MISS:
        return str(cached or "")

    try:
        username = str((get_admin().get_user(owner_id) or {}).get("username") or "").strip()
    except Exception as exc:
        logger.warning("Could not resolve product owner %s: %s", owner_id, type(exc).__name__)
        cache.set(cache_key, "", OWNER_USERNAME_NEGATIVE_CACHE_TTL)
        return ""

    cache.set(
        cache_key,
        username,
        OWNER_USERNAME_CACHE_TTL if username else OWNER_USERNAME_NEGATIVE_CACHE_TTL,
    )
    return username


def held_by(hit: dict, caller: Caller) -> bool:
    """A consumable product the caller owns, or one of the caller's teams does."""
    if hit.get("type") != "data_product" or hit.get("access") != CONSUMABLE:
        return False
    owner_id = str((hit.get("owner") or {}).get("id") or "")
    team_id = str((hit.get("team") or {}).get("id") or "")
    return bool(caller.id and owner_id == caller.id) or bool(team_id and team_id in caller.teams)


def caller_of(request, current_user: dict) -> Caller:
    """The caller and the one permission lookup the request makes."""
    scopes = {str(permission.id): set(permission.scopes) for permission in get_user_dp_permissions(request)}
    granted = frozenset(getattr(request, "keycloak_scopes", None) or ())
    return Caller(
        id=str(current_user.get("id") or ""),
        username=str(current_user.get("username") or ""),
        roles=list(current_user.get("roles") or []),
        teams={str(team) for team in current_user.get("teams") or []},
        scopes=scopes,
        granted=granted,
        may_list_organizations="organization:read" in granted,
        may_list_teams="team:read" in granted and DenySuperAdmin().has_permission(request, None),
    )


@dataclass
class DirectoryContext:
    """The bounded, caller-specific directory authority loaded once for a search."""

    admin: Optional[object]
    organizations: Dict[str, dict]
    teams: Dict[str, dict]
    team_parents: Dict[str, str]
    open_organizations: Set[str]
    open_teams: Set[str]


def _empty_directory() -> DirectoryContext:
    return DirectoryContext(None, {}, {}, {}, set(), set())


# -- outcomes --------------------------------------------------------------


def product_outcome(product: DataProduct, caller: Caller) -> Optional[str]:
    """Scopes are the only rule; the lookup carries view on public products and on team-only ones within the team."""
    held = caller.scopes.get(str(product.id), set())
    if held & CONSUMABLE_SCOPES:
        return CONSUMABLE
    if DataProductScope.VIEW in held:
        return DISCOVERABLE
    return None


def _is_uuid(value: str) -> bool:
    try:
        uuid.UUID(str(value))
    except ValueError:
        return False
    return True


def _directory_row(row) -> Optional[dict]:
    if not isinstance(row, dict) or not row.get("id") or not row.get("name"):
        return None
    return row


def _parent_path(path: str) -> str:
    parts = [part for part in str(path or "").split("/") if part]
    return f"/{parts[0]}" if len(parts) > 1 else ""


def _matching_root(
    row: dict,
    roots: Dict[str, dict],
    by_path: Dict[str, dict],
    by_name: Dict[str, dict],
) -> Optional[dict]:
    return (
        roots.get(str(row.get("id") or ""))
        or by_path.get(str(row.get("path") or ""))
        or by_name.get(str(row.get("name") or ""))
    )


def directory_of(caller: Caller) -> DirectoryContext:
    """Load and authorize the caller's directory once for this request.

    The context contains only groups allowed by one of the three search
    rules: direct membership, ownership of a product with a non-empty
    ``product_outcome``, or the existing list endpoint gates. Any failed
    Keycloak lookup makes the whole directory context empty, so patched or
    stale provider candidates still fail closed in ``build``.
    """
    try:
        admin = get_keycloak_admin()
        user_groups = admin.get_user_groups(user_id=caller.id)
        if user_groups is None:
            raise TypeError("Keycloak returned no caller groups")

        root_rows = organizations(admin)
        roots = {
            str(row["id"]): row
            for entry in root_rows
            if (row := _directory_row(entry)) is not None and row.get("name") != GOVERNANCE_GROUP
        }
        roots_by_name = {str(row["name"]): row for row in roots.values()}
        roots_by_path = {str(row.get("path") or f"/{row['name']}"): row for row in roots.values()}

        visible_organizations: Dict[str, dict] = {}
        visible_teams: Dict[str, dict] = {}
        team_parents: Dict[str, str] = {}
        own_organization_ids: List[str] = []
        own_team_ids = set(caller.teams)

        for entry in user_groups:
            row = _directory_row(entry)
            if row is None or row.get("name") == GOVERNANCE_GROUP:
                continue
            path = str(row.get("path") or "")
            if path.count("/") == 1:
                root = _matching_root(row, roots, roots_by_path, roots_by_name)
                if root is not None and str(root["id"]) not in own_organization_ids:
                    own_organization_ids.append(str(root["id"]))
            elif path.count("/") > 1:
                own_team_ids.add(str(row["id"]))
                parent = roots_by_path.get(_parent_path(path))
                if parent is not None and str(parent["id"]) not in own_organization_ids:
                    own_organization_ids.append(str(parent["id"]))
                visible_teams[str(row["id"])] = row
                if parent is not None:
                    team_parents[str(row["id"])] = str(parent["id"])

        listed_parent, listed_teams = teams_in_user_organization(
            admin,
            caller.id,
            user_groups=user_groups,
        )
        expanded: Dict[str, List[dict]] = {}
        if listed_parent is not None:
            listed_root = _matching_root(listed_parent, roots, roots_by_path, roots_by_name)
            if listed_root is not None:
                listed_root_id = str(listed_root["id"])
                expanded[listed_root_id] = listed_teams
                if listed_root_id not in own_organization_ids:
                    own_organization_ids.append(listed_root_id)

        for organization_id in own_organization_ids:
            if organization_id not in expanded:
                expanded[organization_id] = teams_in_organization(admin, roots[organization_id])

        for organization_id in own_organization_ids:
            visible_organizations[organization_id] = roots[organization_id]
            for entry in expanded.get(organization_id, []):
                team = _directory_row(entry)
                if team is None:
                    continue
                team_id = str(team["id"])
                if team_id in own_team_ids:
                    visible_teams[team_id] = team
                    team_parents[team_id] = organization_id

        open_teams: Set[str] = set()
        if caller.may_list_teams and listed_parent is not None:
            listed_root = _matching_root(listed_parent, roots, roots_by_path, roots_by_name) or {}
            parent_id = str(listed_root.get("id") or "")
            if parent_id:
                visible_organizations[parent_id] = roots[parent_id]
            for entry in listed_teams:
                team = _directory_row(entry)
                if team is None:
                    continue
                team_id = str(team["id"])
                visible_teams[team_id] = team
                open_teams.add(team_id)
                if parent_id:
                    team_parents[team_id] = parent_id

        if caller.may_list_organizations:
            visible_organizations.update(roots)

        product_ids = [product_id for product_id in caller.scopes if _is_uuid(product_id)]
        for product in (
            DataProduct.objects.filter(id__in=product_ids)
            .select_related("team__organization")
            .only("id", "team", "team__name", "team__organization__name")
        ):
            if product_outcome(product, caller) is None:
                continue
            parent = roots_by_name.get(str(product.organization or ""))
            if parent is not None:
                parent_id = str(parent["id"])
                visible_organizations[parent_id] = parent
            else:
                parent_id = ""
            team = _directory_row({"id": str(product.team_id), "name": product.team.name} if product.team else None)
            if team is not None:
                team_id = str(team["id"])
                visible_teams.setdefault(team_id, team)
                if parent_id:
                    team_parents[team_id] = parent_id

        return DirectoryContext(
            admin=admin,
            organizations=visible_organizations,
            teams=visible_teams,
            team_parents=team_parents,
            open_organizations=set(roots) if caller.may_list_organizations else set(),
            open_teams=open_teams,
        )
    except Exception as exc:
        logger.warning("Could not resolve the directory visible to the caller: %s", type(exc).__name__)
        return _empty_directory()


def _contract_owner(contract: DataContract) -> Optional[dict]:
    for member in contract.team if isinstance(contract.team, list) else []:
        if isinstance(member, dict) and member.get("role") == "owner":
            return {"id": str(member.get("userID") or ""), "name": str(member.get("username") or "")}
    return None


def _consumable_contract_ids(caller: Caller, contract_ids: Iterable[str]) -> Set[str]:
    """The contracts among ``contract_ids`` the caller reaches through a product they may consume.

    Decided by ``data_contract.visibility``, the rule the contract API applies
    (SPEED-902, SPEED-1511), so search and the contract views cannot drift
    apart. Fails closed: an error grants nothing.
    """
    wanted = {str(contract_id).lower() for contract_id in contract_ids}
    if not wanted:
        return set()
    try:
        reached = contract_visibility.contract_ids_through_products(caller.scopes, only=wanted)
    except Exception as exc:
        logger.warning("Could not resolve the contracts behind the caller's products: %s", type(exc).__name__)
        return set()
    return {str(contract_id).lower() for contract_id in reached}


def contract_outcome(contract: DataContract, caller: Caller, approved_contract_ids: Set[str]) -> Optional[str]:
    if caller.id and contract_visibility.is_owner(contract, caller.id):
        return CONSUMABLE
    return CONSUMABLE if contract.status == "active" and str(contract.id).lower() in approved_contract_ids else None


def pipeline_outcome(pipeline: Pipeline, caller: Caller) -> Optional[str]:
    return CONSUMABLE if caller.id and str(pipeline.owner_id) == caller.id else None


def match_for(access: str, match: dict, query: str, discovery: Iterable[Tuple[str, str]]) -> Optional[dict]:
    """The match a hit carries, or None when the hit must be dropped.

    A consumable hit keeps a classified detail as the provider gave it.
    Every other match is rebuilt from the hit's own discovery values, the
    authoritative local row, never the index's copy: the claimed field
    first, then the others, and the first value that holds the query
    becomes the match. That covers a discovery match, a discoverable hit's
    detail, and a match the code cannot classify at all. When no discovery
    value holds the query, the hit is dropped rather than listed with a
    redacted hint, because listing it would still say that a detail holds
    the query.
    """
    field = match.get("field")
    if access == CONSUMABLE and field in DETAIL_FIELDS:
        return dict(match)
    needle = query.lower()
    for name, text in sorted(discovery, key=lambda entry: entry[0] != field):
        if text and needle in text.lower():
            return {"field": name, "value": excerpt(text, query)}
    return None


def _visible_product_owners(caller: Caller) -> VisibleUsernames:
    """Owners of a bounded set of products visible to the caller."""
    visible_scopes = CONSUMABLE_SCOPES | {DataProductScope.VIEW}
    product_ids = [
        product_id for product_id, scopes in caller.scopes.items() if _is_uuid(product_id) and scopes & visible_scopes
    ]
    if not product_ids:
        return VisibleUsernames()

    products = list(
        DataProduct.objects.filter(id__in=product_ids)
        .select_related("owner")
        .only("id", "owner", "owner__username")
        .order_by("name", "id")[: CANDIDATE_BOUND + 1]
    )
    incomplete = len(products) > CANDIDATE_BOUND
    owners = {}
    for product in products[:CANDIDATE_BOUND]:
        owner = canonical_product_owner(product)
        if owner is None:
            continue
        owner_id = str(owner["id"])
        details = owners.setdefault(
            owner_id,
            {"username": "", "name": str(owner.get("name") or "").strip()},
        )
        stored_username = str(owner.get("username") or "").strip()
        if stored_username and not details["username"]:
            details["username"] = stored_username

    admin = None

    def get_admin():
        nonlocal admin
        if admin is None:
            admin = get_keycloak_admin()
        return admin

    titles = {}
    for owner_id, details in owners.items():
        username = details["username"] or _cached_owner_username(owner_id, get_admin)
        if username:
            titles.setdefault(username, details["name"] or username)
        else:
            incomplete = True
    return VisibleUsernames(titles, titles=titles, incomplete=incomplete)


def visible_users(caller: Caller) -> Optional[Set[str]]:
    """None when every user is visible, else the usernames the caller may find; empty when a lookup fails."""
    roles = set(caller.roles)
    if UserRole.SUPER_ADMIN.value in roles:
        return None
    admin_roles = {UserRole.ORGANIZATION_ADMIN.value, UserRole.TEAM_ADMIN.value}
    if not admin_roles & roles:
        if UserRole.STANDARD_USER.value not in roles:
            return VisibleUsernames()
        try:
            return _visible_product_owners(caller)
        except (KeycloakError, ImproperlyConfigured, KeyError, TypeError) as exc:
            logger.warning("Could not resolve the visible product owners: %s", type(exc).__name__)
            return VisibleUsernames(incomplete=True)
    try:
        admin = get_keycloak_admin()
        groups = admin.get_user_groups(caller.id)
        if UserRole.ORGANIZATION_ADMIN.value in roles:
            organizations = [
                group
                for group in groups
                if str(group.get("path") or "").count("/") == 1 and group.get("name") != GOVERNANCE_GROUP
            ]
            if not organizations:
                return VisibleUsernames()
            organization = admin.get_group(organizations[0]["id"])
            group_ids = [organization["id"]] + [team["id"] for team in organization.get("subGroups") or []]
        else:
            teams = [group for group in groups if str(group.get("path") or "").count("/") > 1]
            if not teams:
                return VisibleUsernames()
            group_ids = [teams[0]["id"]]
        titles = {}
        service_accounts = set()
        for group_id in group_ids:
            for member in admin.get_group_members(group_id):
                username = str(member.get("username") or "")
                if not username:
                    continue
                if member.get("serviceAccountClientId"):
                    service_accounts.add(username)
                title = f"{member.get('firstName') or ''} {member.get('lastName') or ''}".strip() or username
                titles.setdefault(username, title)
        return VisibleUsernames(titles, titles=titles, service_accounts=service_accounts)
    except (KeycloakError, ImproperlyConfigured, KeyError, TypeError) as exc:
        logger.warning("Could not resolve the users visible to the caller: %s", type(exc).__name__)
        # Keep search's fail-closed empty-set behavior while allowing Discover
        # to say that the otherwise valid response is incomplete.
        return VisibleUsernames(incomplete=True)


# -- hits ------------------------------------------------------------------


def _hit(
    candidate: Candidate, access: str, query: str, discovery: Iterable[Tuple[str, str]], **fields
) -> Optional[dict]:
    """The hit, or None when the outcome leaves nothing to list or the match is not the caller's to see."""
    match = match_for(access, candidate.match, query, discovery)
    if match is None:
        return None
    hit = {
        "type": candidate.type,
        "id": candidate.id,
        "name": "",
        "title": "",
        "snippet": "",
        "owner": None,
        "team": None,
        "domain": None,
        "tags": [],
        "access_type": None,
        "access": access,
        "actions": {"open": OPEN[candidate.type].format(candidate.id), "request_access": None},
        "match": match,
    }
    hit.update(fields)
    return hit


def _team_id(product: DataProduct) -> str:
    try:
        return product.team_key()
    except ValidationError:
        return ""


def _owner(product: DataProduct) -> Optional[dict]:
    try:
        return {"id": product.owner_key(), "name": product.owner_name}
    except ValidationError:
        return None


def _snippet(text) -> str:
    return str(text or "")[:SNIPPET]


def _product_hit(candidate: Candidate, product: DataProduct, caller: Caller, query: str) -> Optional[dict]:
    access = product_outcome(product, caller)
    if access is None:
        return None
    description = product.description if isinstance(product.description, dict) else {"purpose": product.description}
    owner = _owner(product)
    team = {"id": _team_id(product), "name": product.team.name if product.team_id else ""}
    domain = {"id": str(product.domain.id), "name": product.domain.name} if product.domain is not None else None
    tags = [tag.name for tag in product.tags.all()]
    discovery = [
        ("name", product.name),
        ("purpose", str(description.get("purpose") or "")),
        *(("tag", tag) for tag in tags),
        ("domain", domain["name"] if domain else ""),
        ("owner", owner["name"] if owner else ""),
        ("team", team["name"]),
    ]
    hit = _hit(
        candidate,
        access,
        query,
        discovery,
        name=product.name,
        title=product.name,
        snippet=_snippet(description.get("purpose")),
        owner=owner,
        team=team,
        domain=domain,
        tags=tags,
        access_type=product.access_type,
    )
    if hit is not None and access == DISCOVERABLE:
        hit["actions"]["request_access"] = REQUEST_ACCESS
    return hit


def _contract_hit(
    candidate: Candidate,
    contract: DataContract,
    caller: Caller,
    query: str,
    approved_contract_ids: Set[str],
) -> Optional[dict]:
    access = contract_outcome(contract, caller, approved_contract_ids)
    if access is None:
        return None
    description = contract.description if isinstance(contract.description, dict) else {}
    discovery = [("name", contract.name), ("purpose", str(description.get("purpose") or ""))]
    # The version is the owner's to see; a discoverable contract shows its name alone.
    title = f"{contract.name} v{contract.version}" if access == CONSUMABLE else contract.name
    return _hit(
        candidate,
        access,
        query,
        discovery,
        name=contract.name,
        title=title,
        snippet=_snippet(description.get("purpose")),
        owner=_contract_owner(contract),
    )


def _pipeline_hit(candidate: Candidate, pipeline: Pipeline, caller: Caller, query: str) -> Optional[dict]:
    access = pipeline_outcome(pipeline, caller)
    if access is None:
        return None
    hit = _hit(
        candidate,
        access,
        query,
        [("name", pipeline.name)],
        name=pipeline.name,
        title=pipeline.name,
        snippet=_snippet(pipeline.description),
        owner={"id": str(pipeline.owner_id), "name": caller.username},
    )
    if hit is not None:
        # The portal routes a pipeline by its name (pages/pipelines/[name].tsx), not by its id.
        hit["actions"]["open"] = f"/pipelines/{quote(pipeline.name, safe='')}"
    return hit


def _organization_hit(
    candidate: Candidate,
    organization: dict,
    query: str,
) -> Optional[dict]:
    name = str(organization.get("name") or "")
    hit = _hit(candidate, CONSUMABLE, query, [("name", name)], name=name, title=name)
    return hit


def _team_hit(
    candidate: Candidate,
    team: dict,
    organization: Optional[dict],
    query: str,
) -> Optional[dict]:
    name = str(team.get("name") or "")
    fields = {"name": name, "title": name}
    if organization is not None:
        fields["parent_organization"] = {
            "id": str(organization.get("id") or ""),
            "name": str(organization.get("name") or ""),
        }
    hit = _hit(
        candidate,
        CONSUMABLE,
        query,
        [("name", name)],
        **fields,
    )
    return hit


def _rows(queryset, ids: List[str]) -> dict:
    valid = [entry for entry in ids if _is_uuid(entry)]
    return {str(row.id): row for row in queryset.filter(id__in=valid)} if valid else {}


_VISIBLE_USERS_UNSET = object()


def build(
    candidates: List[Candidate],
    caller: Caller,
    query: str,
    directory: Optional[DirectoryContext] = None,
    visible_usernames=_VISIBLE_USERS_UNSET,
) -> List[dict]:
    """The hits the caller may see, in candidate order, one per entity; a dropped hit leaves no trace."""
    unique: List[Candidate] = []
    ids = defaultdict(list)
    seen = set()
    for candidate in candidates:
        if (candidate.type, candidate.id) in seen:
            continue
        seen.add((candidate.type, candidate.id))
        unique.append(candidate)
        ids[candidate.type].append(candidate.id)
    products = _rows(DataProduct.objects.select_related("domain").prefetch_related("tags"), ids["data_product"])
    contracts = _rows(DataContract.objects.all(), ids["data_contract"])
    # Resolved once per call, and only when a contract of someone else could be shown.
    others = [
        contract.id
        for contract in contracts.values()
        if contract.status == "active" and not contract_visibility.is_owner(contract, caller.id)
    ]
    approved_contract_ids = (
        _consumable_contract_ids(caller, others) if others and caller.may_list("data_contract") else set()
    )
    pipelines = _rows(Pipeline.objects.all(), ids["pipeline"])
    users = set()
    if ids["user"]:
        users = visible_users(caller) if visible_usernames is _VISIBLE_USERS_UNSET else visible_usernames
    if (ids["organization"] or ids["team"]) and directory is None:
        directory = directory_of(caller)
    directory = directory or _empty_directory()
    hits = []
    for candidate in unique:
        hit = None
        # Products, contracts and pipelines never take the generic SCOPE_OF branch below: a row the
        # database no longer holds is no hit.
        if candidate.type == "data_product":
            if candidate.id in products and caller.may_list("data_product"):
                hit = _product_hit(candidate, products[candidate.id], caller, query)
        elif candidate.type == "data_contract":
            if candidate.id in contracts and caller.may_list("data_contract"):
                hit = _contract_hit(candidate, contracts[candidate.id], caller, query, approved_contract_ids)
        elif candidate.type == "pipeline":
            if candidate.id in pipelines and caller.may_list("pipeline"):
                hit = _pipeline_hit(candidate, pipelines[candidate.id], caller, query)
        elif candidate.type in SCOPE_OF and caller.may_list(candidate.type):
            discovery = [("name", candidate.title)]
            hit = _hit(candidate, DISCOVERABLE, query, discovery, name=candidate.title, title=candidate.title)
        elif candidate.type == "user" and (users is None or candidate.id in users):
            title = candidate.title or candidate.id
            discovery = [("name", candidate.id), ("name", title)]
            hit = _hit(candidate, DISCOVERABLE, query, discovery, name=candidate.id, title=title)
            if hit is not None:
                hit["actions"]["open"] = f"/people/{quote(candidate.id, safe='')}"
        elif candidate.type == "organization" and candidate.id in directory.organizations:
            hit = _organization_hit(
                candidate,
                directory.organizations[candidate.id],
                query,
            )
        elif candidate.type == "team" and candidate.id in directory.teams:
            parent_id = directory.team_parents.get(candidate.id)
            parent = directory.organizations.get(parent_id) if parent_id else None
            hit = _team_hit(
                candidate,
                directory.teams[candidate.id],
                parent,
                query,
            )
        if hit is not None:
            hits.append(hit)
    return hits


def settle_rows(
    page: List[dict],
    caller: Caller,
    directory: Optional[DirectoryContext] = None,
) -> None:
    """Add only page-level details the caller may read.

    Directory member counts stay behind the current member-list gates. The
    page's charts are read in one Superset listing; a dashboard's datasets
    have no listing but their own, one read per dashboard.
    """
    directory_hits = [hit for hit in page if hit["type"] in {"organization", "team"}]
    if directory_hits and directory is not None and directory.admin is not None:
        roles = set(caller.roles)
        for hit in directory_hits:
            organization_members_visible = (
                hit["type"] == "organization"
                and "organization:read" in caller.granted
                and hit["id"] in directory.open_organizations
            )
            team_members_visible = (
                hit["type"] == "team"
                and "user:read" in caller.granted
                and UserRole.SUPER_ADMIN.value not in roles
                and (hit["id"] in caller.teams or hit["id"] in directory.open_teams)
            )
            if not (organization_members_visible or team_members_visible):
                continue
            try:
                hit["member_count"] = len(directory.admin.get_group_members(hit["id"]) or [])
            except Exception as exc:
                logger.warning("Could not resolve the member count for %s: %s", hit["id"], type(exc).__name__)

    chart_ids = [hit["id"] for hit in page if hit["type"] == "chart"]
    chart_tables = superset.chart_tables_of(chart_ids) if chart_ids else {}
    for hit in page:
        if hit["type"] == "dashboard":
            tables = superset.dashboard_tables(hit["id"])
        elif hit["type"] == "chart":
            tables = chart_tables.get(hit["id"], [])
        else:
            continue
        if not tables:
            continue
        # A dataset is named after the data product it belongs to; that is how the pipeline creates it.
        product_ids = DataProduct.objects.filter(name__in=tables).values_list("id", flat=True)
        if any(caller.scopes.get(str(product_id), set()) & ROW_SCOPES for product_id in product_ids):
            hit["access"] = CONSUMABLE

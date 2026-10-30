"""Query-free browsing over the business objects the caller may see.

Candidates are read in batches until the authorized bound is reached. Counts,
domain chips and pages therefore describe the same bounded set of rows the
caller may actually see.
"""

import logging
from collections import Counter
from dataclasses import dataclass
from typing import Dict, Iterable, Iterator, List, Optional, Tuple

from django.db.models import Q
from keycloak.exceptions import KeycloakError

from access_request.models import AccessRequest
from core.search_providers import BATCH_SIZE, CANDIDATE_BOUND, Candidate
from data_contract.models import DataContract
from data_product.models import DataProduct
from pipeline.models import Pipeline
from utils.keycloak_auth import DataProductScope, get_keycloak_admin

from . import results, superset

logger = logging.getLogger(__name__)

TYPES = ("data_product", "data_contract", "dashboard", "pipeline", "user", "organization", "team")
LIMIT = CANDIDATE_BOUND + 1

OWNER = "owner"
TEAM = "team"
GRANTED = "granted"
PENDING = "pending"
DENIED = "denied"
REVOKED = "revoked"
NOT_REQUESTED = "not_requested"
UNKNOWN = "unknown"


@dataclass
class AuthorizedHits:
    hits: List[dict]
    truncated: bool = False
    incomplete: bool = False


@dataclass
class UserCandidates:
    candidates: List[Candidate]
    visible: Optional[set]
    truncated: bool = False
    incomplete: bool = False


def _row_candidate_batches(type_name: str) -> Iterator[List[Candidate]]:
    """Stable ORM candidate batches, without applying the authorized bound early."""
    if type_name == "data_product":
        rows = DataProduct.objects.order_by("name", "id")
        candidate_type = "data_product"
    elif type_name == "data_contract":
        rows = DataContract.objects.order_by("name", "id")
        candidate_type = "data_contract"
    elif type_name == "pipeline":
        rows = Pipeline.objects.order_by("name", "id")
        candidate_type = "pipeline"
    else:
        return

    offset = 0
    while True:
        batch = list(rows[offset : offset + BATCH_SIZE])
        if not batch:
            return
        yield [Candidate(candidate_type, str(row.id), {"field": "name", "value": row.name}) for row in batch]
        if len(batch) < BATCH_SIZE:
            return
        offset += len(batch)


def _user_candidates(caller: results.Caller) -> UserCandidates:
    """Bounded candidates from one visibility lookup, with no realm scan for group-scoped admins."""
    try:
        visible = results.visible_users(caller)
    except Exception:
        logger.exception("Could not resolve the users visible to the caller")
        return UserCandidates([], set(), truncated=True, incomplete=True)

    if visible is not None:
        titles = {
            username: title
            for username, title in getattr(visible, "titles", {}).items()
            if username not in getattr(visible, "service_accounts", set())
        }
        usernames = sorted(
            username for username in visible if username not in getattr(visible, "service_accounts", set())
        )
        return UserCandidates(
            [
                Candidate("user", username, {"field": "name", "value": username}, title=titles.get(username, username))
                for username in usernames[:LIMIT]
            ],
            visible,
            truncated=getattr(visible, "incomplete", False) or len(usernames) > CANDIDATE_BOUND,
            incomplete=getattr(visible, "incomplete", False),
        )

    # A super admin can see the realm, but the Keycloak scan is subject to the
    # same one-past-the-bound budget as every other Discover candidate source.
    candidates = []
    scanned = 0
    try:
        admin = get_keycloak_admin()
        while scanned < LIMIT:
            count = min(BATCH_SIZE, LIMIT - scanned)
            users = admin.get_users({"first": scanned, "max": count}) or []
            for user in users:
                username = str(user.get("username") or "")
                if not username or user.get("serviceAccountClientId"):
                    continue
                name = f"{user.get('firstName') or ''} {user.get('lastName') or ''}".strip() or username
                candidates.append(Candidate("user", username, {"field": "name", "value": username}, title=name))
            scanned += len(users)
            if len(users) < count:
                return UserCandidates(candidates, visible)
    except (KeycloakError, KeyError, TypeError) as exc:
        logger.warning("Could not list discoverable users: %s", type(exc).__name__)
        return UserCandidates(candidates, visible, truncated=True, incomplete=True)
    return UserCandidates(candidates, visible, truncated=True)


def _candidate_batches(type_name: str, caller: results.Caller) -> Iterator[List[Candidate]]:
    if type_name in {"data_product", "data_contract", "pipeline"} and caller.may_list(type_name):
        yield from _row_candidate_batches(type_name)
    elif type_name == "dashboard" and caller.may_list("dashboard"):
        dashboards = superset.dashboards("")
        for offset in range(0, len(dashboards), BATCH_SIZE):
            yield [
                Candidate("dashboard", dashboard_id, {"field": "name", "value": title}, title=title)
                for dashboard_id, title in dashboards[offset : offset + BATCH_SIZE]
            ]


def authorized_hits(
    type_name: str,
    caller: results.Caller,
    directory: Optional[results.DirectoryContext] = None,
) -> AuthorizedHits:
    """Up to one past the bound, counted only after per-type authorization."""
    if type_name == "user":
        users = _user_candidates(caller)
        hits = results.build(users.candidates, caller, "", visible_usernames=users.visible)
        for hit in hits:
            hit["match"] = None
            hit["access_status"] = None
        return AuthorizedHits(hits, users.truncated or len(hits) > CANDIDATE_BOUND, users.incomplete)

    if type_name in {"organization", "team"}:
        directory = directory or results.directory_of(caller)
        rows = directory.organizations if type_name == "organization" else directory.teams
        ordered = sorted(rows.values(), key=lambda row: (str(row.get("name") or ""), str(row.get("id") or "")))
        candidates = [
            Candidate(
                type_name,
                str(row["id"]),
                {"field": "name", "value": str(row["name"])},
                title=str(row["name"]),
            )
            for row in ordered[:LIMIT]
        ]
        hits = results.build(candidates, caller, "", directory=directory)
        for hit in hits:
            hit["match"] = None
            hit["access_status"] = None
        return AuthorizedHits(hits, truncated=len(ordered) > CANDIDATE_BOUND)

    hits: List[dict] = []
    for candidates in _candidate_batches(type_name, caller):
        for hit in results.build(candidates, caller, ""):
            # Discover has no match query. Keep the shared hit shape without
            # claiming that an empty string matched a field.
            hit["match"] = None
            hit["access_status"] = None
            hits.append(hit)
            if len(hits) == LIMIT:
                return AuthorizedHits(hits, truncated=True)
    return AuthorizedHits(hits)


def in_domain(hits: Iterable[dict], domain: Optional[str]) -> List[dict]:
    """Filter the already-authorized bounded product set used by the domain chips."""
    if domain is None:
        return list(hits)
    return [hit for hit in hits if hit.get("domain") and hit["domain"]["id"] == domain]


def product_access_statuses(products: Iterable[DataProduct], caller: results.Caller) -> Dict[str, str]:
    """Detailed caller status for products, using one latest-request lookup.

    Current scopes are authoritative: own is owner, while edit without own is
    team membership. An approved request is granted only while the caller has
    a consumable scope; otherwise it is revoked. A request lookup failure fails
    closed to ``unknown``.
    """
    products = list(products)
    statuses: Dict[str, str] = {}
    unresolved = []
    for product in products:
        product_id = str(product.id)
        held = caller.scopes.get(product_id, set())
        if DataProductScope.OWN in held:
            statuses[product_id] = OWNER
        elif DataProductScope.EDIT in held:
            statuses[product_id] = TEAM
        else:
            unresolved.append(product)

    if not unresolved:
        return statuses
    if not caller.id and not caller.teams:
        statuses.update({str(product.id): UNKNOWN for product in unresolved})
        return statuses

    identity = Q(access_scope=AccessRequest.AccessScope.SINGLE_USER, requester=caller.id) if caller.id else Q(pk__in=[])
    if caller.teams:
        identity |= Q(access_scope=AccessRequest.AccessScope.TEAM, requester_team__in=caller.teams)
    try:
        requests = AccessRequest.objects.filter(
            identity,
            resource__in=[product.id for product in unresolved],
            resource_type=AccessRequest.ResourceType.DATA_PRODUCT,
        ).order_by("-created_at", "-updated_at", "-id")
        latest = {}
        for access_request in requests:
            latest.setdefault(str(access_request.resource), access_request)
    except Exception:
        logger.exception("Could not determine discover access-request status; denying")
        statuses.update({str(product.id): UNKNOWN for product in unresolved})
        return statuses

    for product in unresolved:
        product_id = str(product.id)
        access_request = latest.get(product_id)
        if access_request is None:
            statuses[product_id] = NOT_REQUESTED
        elif access_request.status == AccessRequest.Status.PENDING:
            statuses[product_id] = PENDING
        elif access_request.status == AccessRequest.Status.DENIED:
            statuses[product_id] = DENIED
        elif access_request.status == AccessRequest.Status.REVOKED:
            statuses[product_id] = REVOKED
        elif access_request.status == AccessRequest.Status.APPROVED:
            statuses[product_id] = (
                GRANTED if results.product_outcome(product, caller) == results.CONSUMABLE else REVOKED
            )
        else:
            statuses[product_id] = UNKNOWN
    return statuses


def requestable_product_ids(products: Iterable[DataProduct], caller: results.Caller) -> set:
    """Products for which the existing request endpoint accepts a new request.

    The endpoint refuses pending and approved requests.  A failed lookup offers
    no action, so the UI cannot invite a request the backend cannot validate.
    """
    request_blocking_scopes = {DataProductScope.OWN, DataProductScope.EDIT, DataProductScope.CONSUME}
    products = [
        product
        for product in products
        if product.access_type == "public" and not (caller.scopes.get(str(product.id), set()) & request_blocking_scopes)
    ]
    if not products or (not caller.id and not caller.teams):
        return set()
    identity = Q(access_scope=AccessRequest.AccessScope.SINGLE_USER, requester=caller.id) if caller.id else Q(pk__in=[])
    if caller.teams:
        identity |= Q(access_scope=AccessRequest.AccessScope.TEAM, requester_team__in=caller.teams)
    try:
        blocked = set(
            AccessRequest.objects.filter(
                identity,
                resource__in=[product.id for product in products],
                resource_type=AccessRequest.ResourceType.DATA_PRODUCT,
                status__in=[AccessRequest.Status.PENDING, AccessRequest.Status.APPROVED],
            ).values_list("resource", flat=True)
        )
    except Exception:
        logger.exception("Could not determine discover request actions; denying")
        return set()
    return {str(product.id) for product in products if product.id not in blocked}


def _product_rows(hits: List[dict]) -> Dict[str, DataProduct]:
    ids = [hit["id"] for hit in hits if hit["type"] == "data_product"]
    try:
        return {str(row.id): row for row in DataProduct.objects.filter(id__in=ids)}
    except Exception:
        logger.exception("Could not load products for discover access status; denying")
        return {}


def _related_visible_products(
    contract_hits: List[dict], caller: results.Caller
) -> Tuple[Dict[str, List[DataProduct]], bool]:
    """Visible products attached to contracts, and whether the bounded lookup was incomplete."""
    wanted = {hit["id"] for hit in contract_hits}
    related: Dict[str, List[DataProduct]] = {contract_id: [] for contract_id in wanted}
    if not wanted:
        return related, False
    try:
        product_listing = authorized_hits("data_product", caller)
        product_ids = [hit["id"] for hit in product_listing.hits]
        products = list(DataProduct.objects.filter(id__in=product_ids))
    except Exception:
        logger.exception("Could not load products related to discover contracts; denying")
        return related, True
    uncertain = product_listing.truncated or product_listing.incomplete
    for product in products:
        ports = product.output_ports
        if not isinstance(ports, list):
            uncertain = True
            continue
        if any(not isinstance(port, dict) for port in ports):
            uncertain = True
        contract_ids = {
            str(port.get("dataContractId") or "")
            for port in ports
            if isinstance(port, dict) and str(port.get("dataContractId") or "") in wanted
        }
        for contract_id in contract_ids:
            related[contract_id].append(product)
    return related, uncertain


def add_access_statuses(page: List[dict], caller: results.Caller) -> None:
    """Attach detailed product status after paging; contracts inherit it when linked."""
    products = _product_rows(page)
    statuses = product_access_statuses(products.values(), caller)
    requestable = requestable_product_ids(products.values(), caller)
    for hit in page:
        if hit["type"] == "data_product":
            hit["access_status"] = statuses.get(hit["id"], UNKNOWN)
            if hit["access_status"] == UNKNOWN or hit["id"] not in requestable:
                hit["actions"]["request_access"] = None

        elif hit["type"] == "pipeline":
            hit["access_status"] = OWNER

    contract_hits = [hit for hit in page if hit["type"] == "data_contract"]
    related, related_uncertain = _related_visible_products(contract_hits, caller)
    related_products = [product for products_for_contract in related.values() for product in products_for_contract]
    related_statuses = product_access_statuses(related_products, caller)
    rank = {
        OWNER: 0,
        TEAM: 1,
        GRANTED: 2,
        results.CONSUMABLE: 2,
        PENDING: 3,
        DENIED: 4,
        REVOKED: 5,
        NOT_REQUESTED: 6,
        results.DISCOVERABLE: 6,
        UNKNOWN: 7,
    }
    for hit in contract_hits:
        if hit.get("owner") and hit["owner"].get("id") == caller.id:
            hit["access_status"] = OWNER
            continue
        choices = []
        for product in related.get(hit["id"], []):
            product_id = str(product.id)
            held = caller.scopes.get(product_id, set())
            choice = related_statuses.get(product_id, UNKNOWN)
            if DataProductScope.EDIT in held:
                choice = TEAM
            elif choice == OWNER:
                # Product ownership does not imply ownership of somebody
                # else's contract. Preserve the product's access outcome.
                choice = results.product_outcome(product, caller) or UNKNOWN
            choices.append(choice)
        if choices:
            hit["access_status"] = min(choices, key=lambda value: rank[value])
        elif related_uncertain:
            hit["access_status"] = UNKNOWN
        else:
            hit["access_status"] = hit["access"]


def domains_of(product_hits: List[dict], truncated: bool = False) -> List[dict]:
    """Authorized product counts by domain, most frequent first."""
    domains = Counter((hit["domain"]["id"], hit["domain"]["name"]) for hit in product_hits if hit.get("domain"))
    return [
        {"id": domain_id, "name": name, "count": count, "truncated": truncated}
        for (domain_id, name), count in sorted(domains.items(), key=lambda item: (-item[1], item[0]))
    ]


def count(
    type_name: str,
    caller: results.Caller,
    directory: Optional[results.DirectoryContext] = None,
) -> Tuple[int, bool, List[dict], bool]:
    listing = authorized_hits(type_name, caller, directory)
    return len(listing.hits), listing.truncated, listing.hits, listing.incomplete

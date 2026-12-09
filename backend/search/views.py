"""GET /api/search/: the "everything I may find" surface (ADR 2026-10-06, section 6).

Core and always mounted. Candidates come from the provider an optional
module registered, the ORM provider for the types it does not serve, and
the ORM provider alone when the module's provider cannot answer. The
candidates are pulled in batches up to a fixed bound plus one, authorized,
and only then counted, faceted and paged, so a count never reveals a
dropped hit; the one past the bound proves there is more.
Nothing is cached: every answer is computed for the caller who asked.
"""

import logging
import uuid
from collections import Counter
from dataclasses import dataclass
from typing import Dict, List, Optional, Set, Tuple

from django.core.exceptions import ImproperlyConfigured
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from keycloak.exceptions import KeycloakError
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from core import search_providers
from core.permissions import IsKeycloakAuthenticated
from core.search_providers import (
    BATCH_SIZE,
    CANDIDATE_BOUND,
    FALLBACK_NAME,
    TYPES,
    Candidate,
    SearchProviderUnavailable,
)
from utils.decorators import team_org_membership_required
from utils.keycloak_auth import get_current_user, get_keycloak_admin

from . import results, superset

logger = logging.getLogger(__name__)

MIN_QUERY = 2
DEFAULT_PAGE_SIZE = 10
MAX_PAGE_SIZE = 50
OWNER_LOOKUP_LIMIT = 50


@dataclass
class Params:
    query: str
    types: List[str]
    domain: Optional[str]
    tags: List[str]
    owner: Optional[str]
    page: int
    page_size: int
    # Only the products the caller or one of the caller's teams holds (a list page's own and team tabs).
    held: bool = False


def _csv(value) -> List[str]:
    return [part.strip() for part in str(value or "").split(",") if part.strip()]


def parse(query_params) -> Params:
    """The request's parameters, or ValueError saying what is wrong."""
    query = str(query_params.get("q") or "").strip()
    if len(query) < MIN_QUERY:
        raise ValueError(f"q must be at least {MIN_QUERY} characters")
    types = _csv(query_params.get("types")) or list(TYPES)
    unknown = [type_name for type_name in types if type_name not in TYPES]
    if unknown:
        raise ValueError(f"unknown types: {', '.join(unknown)}")
    domain = str(query_params.get("domain") or "").strip() or None
    if domain:
        try:
            # Canonical form, so the ORM filter and the index's domain urn name the same domain.
            domain = str(uuid.UUID(domain))
        except ValueError:
            raise ValueError("domain must be a uuid") from None
    try:
        page = int(query_params.get("page") or 1)
        page_size = int(query_params.get("page_size") or DEFAULT_PAGE_SIZE)
    except ValueError:
        raise ValueError("page and page_size must be integers") from None
    if page < 1 or page_size < 1:
        raise ValueError("page and page_size must be at least 1")
    # Keycloak usernames are lowercase.
    owner = str(query_params.get("owner") or "").strip().lower() or None
    held = str(query_params.get("held") or "").strip().lower()
    if held not in ("", "0", "1", "true", "false"):
        raise ValueError("held must be true or false")
    tags = _csv(query_params.get("tags"))
    return Params(query, types, domain, tags, owner, page, min(page_size, MAX_PAGE_SIZE), held=held in ("1", "true"))


def owner_id_of(username: str) -> Optional[str]:
    """The Keycloak id behind an exact username; None when there is none or Keycloak cannot say."""
    try:
        users = get_keycloak_admin().get_users({"username": username, "exact": "true"})
    except (KeycloakError, ImproperlyConfigured) as exc:
        logger.warning("Could not resolve the owner filter: %s", type(exc).__name__)
        return None
    for user in users or []:
        if str(user.get("username") or "").lower() == username.lower() and user.get("id"):
            return str(user["id"])
    return None


def usernames_of(owner_ids: List[str]) -> Dict[str, str]:
    """Owner id to username through Keycloak, the way the owner filter resolves one; an id without one is absent."""
    usernames: Dict[str, str] = {}
    try:
        admin = get_keycloak_admin()
    except (KeycloakError, ImproperlyConfigured) as exc:
        logger.warning("Could not resolve the owner facet: %s", type(exc).__name__)
        return usernames
    for owner_id in owner_ids:
        try:
            username = str((admin.get_user(owner_id) or {}).get("username") or "")
        except KeycloakError:
            # An id Keycloak no longer knows has no username; the entry is left out.
            continue
        if username:
            usernames[owner_id] = username
    return usernames


def pull(provider, query: str, filters: dict, types: Set[str], budget: int) -> Tuple[List[Candidate], int]:
    """Candidates for these types in batches, and how many index entries were read; at most ``budget`` entries.

    The budget counts entries read, not candidates: an index full of entries
    that map to nothing still stops at the bound instead of paging on.
    """
    found: List[Candidate] = []
    scanned = 0
    if not types or budget <= 0:
        return found, scanned
    batch_size = budget if provider.name == FALLBACK_NAME else BATCH_SIZE
    while scanned < budget:
        count = min(batch_size, budget - scanned)
        batch = provider.search(query, {**filters, "types": sorted(types)}, scanned, count)
        found.extend(batch[:count])
        read = min(getattr(batch, "scanned", len(batch)), count)
        scanned += read
        # Exhausted only when the index read fewer entries than asked; unmappable entries still count as read.
        if read < count:
            break
    return found, scanned


def listed_in_superset(query: str, candidates: List[Candidate]) -> List[Candidate]:
    """The candidates, less the index's dashboards and charts Superset does not list for this caller.

    The index keeps assets Superset has deleted and ones the caller may not
    see. Superset's own listing for the caller, the one the ORM provider
    reads, is fetched once per kind and query; a dashboard or chart outside
    it is dropped before anything is counted. A listing that fails lists
    nothing, so every index hit of that kind is dropped: fail closed.
    """
    kinds = {candidate.type for candidate in candidates} & {"dashboard", "chart"}
    if not kinds:
        return candidates
    listed = {}
    if "dashboard" in kinds:
        listed["dashboard"] = {asset_id for asset_id, _ in superset.dashboards(query)}
    if "chart" in kinds:
        listed["chart"] = {asset_id for asset_id, _ in superset.charts(query)}
    return [
        candidate for candidate in candidates if candidate.type not in listed or candidate.id in listed[candidate.type]
    ]


def label_for(types: List[str]) -> str:
    """The provider that serves these types: the primary when it supports any of them, else the fallback."""
    primary = search_providers.primary()
    return primary.name if set(types) & primary.types else search_providers.fallback().name


def collect(query: str, filters: dict, types: List[str]) -> Tuple[List[Candidate], str]:
    """Candidates up to one past the bound, and the provider that served the requested types.

    The one past the bound is pulled on purpose: if it is authorized too,
    more than the bound is proven without trusting the index's own count.
    The fallback serves the types the primary does not, and everything when
    the primary cannot answer.
    """
    primary, fallback = search_providers.primary(), search_providers.fallback()
    wanted = set(types)
    budget = CANDIDATE_BOUND + 1
    candidates: List[Candidate] = []
    served: Set[str] = set()
    name = label_for(types)
    if name == primary.name and primary is not fallback:
        try:
            candidates, _ = pull(primary, query, filters, wanted & primary.types, budget)
            candidates = listed_in_superset(query, candidates)
            # A type the primary holds only in part (pipelines: the index knows only those Airflow runs)
            # is asked of the fallback as well; the builder keeps the first hit per entity.
            served = (wanted & primary.types) - getattr(primary, "partial", frozenset())
        except SearchProviderUnavailable as exc:
            logger.warning("search provider %s cannot answer (%s); answering from %s", primary.name, exc, fallback.name)
            name = fallback.name
    rest = wanted - served
    if rest:
        # Each provider reads at most the budget for one query: a large index must not starve the
        # types only the fallback serves (pipelines, contracts). The query stays bounded at providers x budget.
        more, _ = pull(fallback, query, filters, rest, budget)
        candidates.extend(more)
    return candidates, name


def facets_of(hits: List[dict]) -> dict:
    """Counts over the hits the caller may see, most frequent first.

    An owner entry is keyed by the owner's id, under the first name a hit
    gave it, and carries the username the owner filter takes; an owner
    whose username Keycloak cannot give is left out.
    """
    types = Counter(hit["type"] for hit in hits)
    domains = Counter((hit["domain"]["id"], hit["domain"]["name"]) for hit in hits if hit["domain"])
    tags = Counter(tag for hit in hits for tag in hit["tags"])
    owners = Counter(hit["owner"]["id"] for hit in hits if hit["owner"] and hit["owner"]["id"])
    owner_names: Dict[str, str] = {}
    for hit in hits:
        if hit["owner"] and hit["owner"]["id"]:
            owner_names.setdefault(hit["owner"]["id"], hit["owner"]["name"])

    def ranked(counter):
        return sorted(counter.items(), key=lambda item: (-item[1], item[0]))

    ranked_owners = ranked(owners)
    usernames = usernames_of([owner_id for owner_id, _ in ranked_owners[:OWNER_LOOKUP_LIMIT]]) if owners else {}

    return {
        "type": dict(types),
        "domain": [{"id": key[0], "name": key[1], "count": count} for key, count in ranked(domains)],
        "tags": [{"value": tag, "count": count} for tag, count in ranked(tags)],
        "owner": [
            {"id": owner_id, "username": usernames[owner_id], "name": owner_names[owner_id], "count": count}
            for owner_id, count in ranked_owners
            if owner_id in usernames
        ],
    }


def _query_parameter(name: str, description: str, kind=openapi.TYPE_STRING, required: bool = False):
    return openapi.Parameter(name, openapi.IN_QUERY, type=kind, description=description, required=required)


class SearchView(APIView):
    permission_classes = [IsKeycloakAuthenticated]
    keycloak_scopes = {"GET": "search:read"}
    throttle_scope = "search"

    @swagger_auto_schema(
        operation_summary="Search everything the caller may find",
        operation_description=(
            "Products, dashboards, charts, pipelines, contracts, users, organizations and teams. A hit is consumable, "
            "discoverable or absent; totals and facets count only what the caller may see."
        ),
        tags=["Search"],
        manual_parameters=[
            _query_parameter("q", "The query, at least 2 characters", required=True),
            _query_parameter("types", "Comma separated: " + ", ".join(TYPES)),
            _query_parameter("domain", "A domain id"),
            _query_parameter("tags", "Comma separated tag names; a product must carry all of them"),
            _query_parameter("owner", "An owner's username"),
            _query_parameter("page", "1-based page", openapi.TYPE_INTEGER),
            _query_parameter("page_size", f"Hits per page, at most {MAX_PAGE_SIZE}", openapi.TYPE_INTEGER),
        ],
        responses={200: openapi.Response(description="The hits, the facets and the page")},
    )
    @team_org_membership_required
    def get(self, request):
        current_user = get_current_user(request)
        if current_user is None:
            return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)
        try:
            params = parse(request.query_params)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        try:
            caller = results.caller_of(request, current_user)
        except Exception:
            # A permission lookup that fails decides nothing, and nothing is what the caller gets.
            logger.exception("The permission lookup for the search failed; denying")
            return Response({"detail": "Permission lookup failed."}, status=status.HTTP_403_FORBIDDEN)
        # A type the token may not list is never asked for; the builder drops it a second time.
        types = [type_name for type_name in params.types if caller.may_list(type_name)]
        wants_directory = bool({"organization", "team"} & set(types))
        directory = (
            results.directory_of(caller)
            if wants_directory and not (params.domain or params.tags or params.owner)
            else None
        )
        filters = {
            "domain": params.domain,
            "tags": params.tags,
            "owner": params.owner,
            "owner_id": None,
            "directory": directory,
        }
        if params.owner:
            filters["owner_id"] = owner_id_of(params.owner)
        if params.owner and not filters["owner_id"]:
            # An unknown owner matches nothing; an error would say which usernames exist.
            candidates, provider = [], label_for(types)
        else:
            candidates, provider = collect(params.query, filters, types)
        hits = results.build(candidates, caller, params.query, directory)
        # Decided after authorization: only authorized hits past the bound prove "more than the bound",
        # so a total never says that dropped hits exist. Before the held filter, so a held list cut by
        # the bound still says it was cut.
        truncated = len(hits) > CANDIDATE_BOUND
        if params.held:
            # The hit past the bound only proves there are more; it is not one of the bounded hits.
            hits = [hit for hit in hits[:CANDIDATE_BOUND] if results.held_by(hit, caller)]
        page = hits[(params.page - 1) * params.page_size : params.page * params.page_size]
        results.settle_rows(page, caller, directory)
        return Response(
            {
                "query": params.query,
                "provider": provider,
                "total": len(hits),
                "truncated": truncated,
                "results": page,
                "facets": facets_of(hits),
                "page": params.page,
                "page_size": params.page_size,
            }
        )

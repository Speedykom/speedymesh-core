"""The search provider registry core owns (ADR 2026-10-06, sections 4 and 6).

The search endpoint is core and always mounted; what it searches comes from
the providers registered here. The ORM provider, registered by the ``search``
app, is the fallback every deployment has. An optional module registers a
better one from its ``AppConfig.ready()`` and is asked first; when it cannot
answer, the endpoint answers from the fallback. With every optional module
off the fallback is the only provider, and that state is tested.

A provider returns candidates only: a type, a SpeedyMesh id and the field
that matched, never an authoritative row or an access grant. The fallback's
directory sources receive only the caller-specific rows the endpoint already
authorized, and the result builder checks them again before anything is
counted, faceted or paged.
"""

from dataclasses import dataclass, field
from typing import Dict, Iterable, List, Optional, Protocol

TYPES = ("data_product", "dashboard", "chart", "pipeline", "data_contract", "user", "organization", "team")

# Candidates pulled per query before authorization. Past the bound the total
# the endpoint reports is a lower bound, never the index's own count.
CANDIDATE_BOUND = 500
# Candidates one provider call returns at most; the endpoint pulls batches up to the bound.
BATCH_SIZE = 100
# The name of the provider every deployment has.
FALLBACK_NAME = "orm"


class SearchProviderUnavailable(Exception):
    """The provider cannot answer now; the endpoint answers from the fallback."""


@dataclass(frozen=True)
class Candidate:
    """One hit before authorization: what it is and how to find it in SpeedyMesh.

    ``id`` is the product, pipeline, contract, organization or team id, the
    username of a user, or the Superset id of a dashboard or chart. ``match``
    names the field that matched and the value it matched with. ``title``
    carries what the endpoint cannot load from a row of its own: a dashboard
    or chart title, a user's display name.
    """

    type: str
    id: str
    match: dict = field(default_factory=dict)
    title: str = ""


class Batch(list):
    """The candidates of one provider call, and how many index entries the call read.

    An index entry that maps to no SpeedyMesh entity is read but yields no
    candidate, so a short batch does not mean the index is exhausted; only
    ``scanned`` below the count asked for does. A provider that maps every
    entry may return a plain list.
    """

    def __init__(self, candidates: Iterable[Candidate] = (), scanned: Optional[int] = None):
        super().__init__(candidates)
        self.scanned = len(self) if scanned is None else scanned


class SearchProvider(Protocol):
    name: str
    types: frozenset

    def search(self, query: str, filters: dict, start: int, count: int) -> List[Candidate]:
        """Candidates ``start`` to ``start + count`` for ``filters["types"]``, in an order stable across calls."""


_providers: Dict[str, SearchProvider] = {}


def register(provider: SearchProvider) -> None:
    """Add a provider; a second registration under the same name replaces the first."""
    _providers[provider.name] = provider


def registered() -> tuple:
    """Return a copy of the providers in registration order."""
    return tuple(_providers.values())


def fallback() -> SearchProvider:
    """The provider every deployment has."""
    provider = _providers.get(FALLBACK_NAME)
    if provider is None:
        raise RuntimeError("no fallback search provider is registered")
    return provider


def primary() -> SearchProvider:
    """The provider asked first: the last registered one that is not the fallback, else the fallback."""
    for provider in reversed(registered()):
        if provider.name != FALLBACK_NAME:
            return provider
    return fallback()

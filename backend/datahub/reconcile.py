"""Re-emit what the backend owns in DataHub and retire what has no row (ADR 2026-10-06, section 3).

One run, by hand or nightly, writes every domain, tag and product (with its
logical datasets) through the emitters the metadata hook uses, so a hook
emission that failed is repaired; then it lists the entities the backend
emitter owns and soft-deletes the ones no row backs any more. Owned means:
the custom property ``speedymesh.emitter=backend`` on an aspect that supports
custom properties, which finds logical datasets, data contracts, domains,
assertions and products. Entities
ingestion or the Airflow plugin wrote carry no marker, are never listed and
never touched; nothing is ever hard-deleted.

Tags are re-emitted and never retired: ``tagProperties`` has no custom
properties, so a tag cannot carry the marker and the backend cannot tell its
own tags from the ones a steward or a recipe made. A tag row removed from
the database keeps its entity until that is decided.

The flow of a product's Airflow DAG belongs to the DataHub Airflow plugin.
The product emitter adds the product's domain to a flow the plugin has
published (``emit_flow``), and that write is counted under flows; a flow
carries no marker, is never listed and never retired.

Superset dashboards and charts are re-emitted on every run too when the
Superset module is on (``superset_emitter``), and the marked ones Superset
no longer has are retired. Superset is read in full before anything is
written; a read that fails ends the run with zero counts, like an outage.

The listing comes first and fails the run closed, before anything is
written, when GMS is unreachable, rejects the credential or answers a page
the reconcile cannot read; a page is read as strictly as the identity sync
reads its own. One entity GMS rejects (a 4xx on its body) is logged,
counted as a failure and skipped, and the run goes on; a run with failures
is not ok. An outage or a rejected credential at any point ends the run
with zero counts, so nothing partial is reported as work done. The counts
are built from the writes GMS accepted, as the writer recorded them, not
from what the emitters set out to do; a tag the emitter skipped is counted
as skipped. Every run ends with one audit event: the counts and the run id,
no entity names; a run whose audit event cannot be written is not ok.
"""

import logging
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Callable, Dict, List, Optional, Set, Tuple

from data_lineage.datahub_client import DataHubAuthError, DataHubError
from data_product.models import DataProduct
from domain.models import Domain
from tag.models import Tag
from utils.audit_logger import audit_logger

from . import emitters, superset_emitter
from .contracts import (
    MalformedContractListing,
    expected_contract_and_assertion_urns,
    marked_assertions,
    marked_data_contracts,
)
from .datasets import is_logical_dataset_urn, logical_dataset_urn, port_names
from .gms import EMITTER_MARKER_KEY, EMITTER_MARKER_VALUE, GmsRejected, GmsWriter, Write

logger = logging.getLogger(__name__)

AUDIT_EVENT_TYPE = "DATAHUB_RECONCILED"
AUDIT_RESOURCE_TYPE = "datahub"
# No person runs the reconcile: the nil UUID names the backend itself as the actor.
SYSTEM_ACTOR_ID = uuid.UUID(int=0)

PRODUCT_PREFIX = "urn:li:dataProduct:"
DOMAIN_PREFIX = "urn:li:domain:"
CONTRACT_PREFIX = "urn:li:dataContract:"
ASSERTION_PREFIX = "urn:li:assertion:"

# Datasets, domains and products carry the marker on an aspect with custom
# properties, so a product a steward made in the DataHub UI is never listed.
# Contracts and assertions are listed separately through OpenAPI:
# DataHub 1.2 cannot materialise contracts in a GraphQL result and drops
# assertions with run events from a custom-properties-filtered result.
MARKED_TYPES = ["DATASET", "DOMAIN"]
PRODUCT_TYPES = ["DATA_PRODUCT"]
MARKER_FILTER = [
    {
        "and": [
            {
                "field": "customProperties",
                "values": [f"{EMITTER_MARKER_KEY}={EMITTER_MARKER_VALUE}"],
                "condition": "EQUAL",
            }
        ]
    }
]

# One page of owned entities. DataHub indexes custom properties as "key=value"
# terms, so the filter lists the marked entities and nothing else; the urn sort
# is what keeps the page boundaries stable from one page to the next. The types
# and the filter are variables, so one query serves both listings.
_OWNED_QUERY = """query owned($types: [EntityType!], $filters: [AndFilterInput!], $scrollId: String) {
  scrollAcrossEntities(input: {types: $types, query: "*", count: 500, scrollId: $scrollId,
      sortInput: {sortCriteria: [{field: "urn", sortOrder: ASCENDING}]}, orFilters: $filters}) {
    nextScrollId
    searchResults { entity { urn } }
  }
}"""

# What a failed run says, by failure class: fixed text, so nothing an upstream
# exception carries reaches the status file, the command's line or the audit
# event. The log names the type of an exception run() did not expect.
GMS_NOT_CONFIGURED = (
    "GMS is not configured: set DATAHUB_BASE_URL_GMS and DATAHUB_TOKEN_GMS or "
    "DATAHUB_SYSTEM_CLIENT_ID / DATAHUB_SYSTEM_CLIENT_SECRET"
)
GMS_MALFORMED = "GMS answered the owned-entity search with a page the reconcile cannot read"
GMS_REJECTED = "GMS rejected the backend credentials"
GMS_UNAVAILABLE = "GMS unreachable or answering an error"
ENTITY_FAILURES = "one or more entities could not be written; the failure count says how many"
AUDIT_FAILED = "the audit event could not be written; the counts are those of the run"
SUPERSET_UNREADABLE = "Superset could not be read in full; nothing was written"
UNEXPECTED_ERROR = "unexpected error; the service log names the exception type"


class ReconcileError(Exception):
    """One clear reason the run could not complete."""


def _counts(*kinds: str) -> Dict[str, int]:
    return {kind: 0 for kind in kinds}


@dataclass
class ReconcileResult:
    """What one run did.

    The counts are those of the writes GMS accepted. A run that failed
    before or outside the entity loop reports zero: a count of the writes
    before the failure would read as work done.
    """

    run_id: str = field(default_factory=lambda: str(uuid.uuid4()))
    started: str = ""
    finished: str = ""
    ok: bool = False
    emitted: Dict[str, int] = field(
        default_factory=lambda: _counts(
            "domains", "tags", "products", "datasets", "contracts", "flows", "dashboards", "charts"
        )
    )
    retired: Dict[str, int] = field(
        default_factory=lambda: _counts("products", "datasets", "contracts", "domains", "dashboards", "charts")
    )
    skipped: int = 0
    failures: int = 0
    error: Optional[str] = None


# -- GMS -------------------------------------------------------------------


def _owned_page(data: object) -> Tuple[List[str], Optional[str]]:
    """The urns and the next scroll id of one page, exactly as the query asks for them.

    Read loosely, a missing page, a missing list or a hit without a urn would
    pass as "nothing owned" and the run would succeed without retiring
    anything; so every level is checked and anything else fails the run.
    """
    page = data.get("scrollAcrossEntities") if isinstance(data, dict) else None
    hits = page.get("searchResults") if isinstance(page, dict) else None
    if not isinstance(hits, list):
        raise ReconcileError(GMS_MALFORMED)
    urns = []
    for hit in hits:
        entity = hit.get("entity") if isinstance(hit, dict) else None
        urn = entity.get("urn") if isinstance(entity, dict) else None
        if not isinstance(urn, str) or not urn:
            raise ReconcileError(GMS_MALFORMED)
        urns.append(urn)
    scroll_id = page.get("nextScrollId")
    if scroll_id is not None and not isinstance(scroll_id, str):
        raise ReconcileError(GMS_MALFORMED)
    return urns, scroll_id or None


def _scroll(writer: GmsWriter, types: List[str], filters: Optional[list]) -> Set[str]:
    urns: Set[str] = set()
    scroll_id = None
    cursors: Set[str] = set()
    while True:
        variables = {"types": types, "filters": filters, "scrollId": scroll_id}
        page_urns, scroll_id = _owned_page(writer.graphql(_OWNED_QUERY, variables))
        urns.update(page_urns)
        if not scroll_id:
            return urns
        # A cursor served a second time would page forever.
        if scroll_id in cursors:
            raise ReconcileError(GMS_MALFORMED)
        cursors.add(scroll_id)


def owned_urns(writer: GmsWriter) -> Set[str]:
    """Every entity the backend owns: marked datasets, contracts, assertions, domains and products."""
    marked = _scroll(writer, MARKED_TYPES, MARKER_FILTER)
    try:
        contracts = set(marked_data_contracts(writer))
        assertions = set(marked_assertions(writer))
    except MalformedContractListing as exc:
        raise ReconcileError(GMS_MALFORMED) from exc
    products = _scroll(writer, PRODUCT_TYPES, MARKER_FILTER)
    return marked | contracts | assertions | products


def owned_superset_urns(writer: GmsWriter) -> Set[str]:
    """Every dashboard and chart carrying the emitter marker that GMS still lists."""
    return _scroll(writer, superset_emitter.TYPES, MARKER_FILTER)


# -- rows ------------------------------------------------------------------


def expected_datasets(products: List[DataProduct]) -> Dict[str, List[str]]:
    """The logical dataset urns each product's ports name, by product id."""
    return {
        str(product.id): [logical_dataset_urn(product.name, name) for name in port_names(product.output_ports)]
        for product in products
    }


def orphans(
    owned: Set[str],
    product_ids: Set[str],
    domain_ids: Set[str],
    dataset_urns: Set[str],
    contract_urns: Set[str],
    assertion_urns: Set[str],
) -> List[Tuple[str, str]]:
    """(entity type, urn) for every owned entity no row backs, in urn order."""
    found = []
    for urn in sorted(owned):
        if urn.startswith(PRODUCT_PREFIX):
            if urn[len(PRODUCT_PREFIX) :] not in product_ids:
                found.append(("dataProduct", urn))
        elif urn.startswith(DOMAIN_PREFIX):
            if urn[len(DOMAIN_PREFIX) :] not in domain_ids:
                found.append(("domain", urn))
        elif urn.startswith(CONTRACT_PREFIX):
            if urn not in contract_urns:
                found.append(("dataContract", urn))
        elif urn.startswith(ASSERTION_PREFIX):
            if urn not in assertion_urns:
                found.append(("assertion", urn))
        elif is_logical_dataset_urn(urn):
            if urn not in dataset_urns:
                found.append(("dataset", urn))
        else:
            # The backend writes datasets on its own platform only; anything
            # else that carries the marker is not its to retire.
            logger.warning("The owned-entity search listed %s, which the backend does not write; left alone", urn)
    return found


# -- the run ---------------------------------------------------------------


def _attempt(
    kind: str, entity_id: str, write: Callable[..., object], *args: object, **kwargs: object
) -> Optional[bool]:
    """One emission or retirement: whether it wrote its entity, or None when GMS rejected the entity.

    An emitter answers False when it wrote nothing (a skipped tag); the
    writer's own soft delete answers nothing, which is a write. Only a
    rejection of this one entity is caught. An outage or a rejected
    credential is raised through: neither heals on the next entity, and a
    run that went on would keep writing and deleting on a GMS that is gone.
    """
    try:
        return write(*args, **kwargs) is not False
    except GmsRejected as exc:
        logger.warning("DataHub reconcile could not write %s %s: %s", kind, entity_id, exc)
        return None


def _tally(writes: List[Write], entity_type: str, removed: bool) -> int:
    return sum(1 for write in writes if write.entity_type == entity_type and write.removed == removed)


def _reconcile(writer: GmsWriter) -> Tuple[Dict[str, int], Dict[str, int], int, int]:
    """List, re-emit, retire; the counts, the skipped tags and the failures once the loop is through."""
    owned = owned_urns(writer)
    # Read in full before the first write, so a Superset that fails half way changes nothing.
    superset = superset_emitter.read()
    superset_owned = owned_superset_urns(writer) if superset is not None else set()
    domains = list(Domain.objects.order_by("name"))
    tags = list(Tag.objects.order_by("name"))
    products = list(DataProduct.objects.order_by("name"))
    datasets_by_product = expected_datasets(products)
    contracts, assertions = expected_contract_and_assertion_urns(products)
    logger.info(
        "DataHub lists %d owned entities; %d domains, %d tags and %d products have rows",
        len(owned),
        len(domains),
        len(tags),
        len(products),
    )
    skipped = 0
    failures = 0

    for domain in domains:
        if _attempt("domain", str(domain.id), emitters.emit_domain, writer, str(domain.id), "updated") is None:
            failures += 1
    for tag in tags:
        written = _attempt("tag", str(tag.id), emitters.emit_tag, writer, str(tag.id), "updated")
        if written is None:
            failures += 1
        elif not written:
            skipped += 1
    for product in products:
        # The sweep below retires the dataset of a removed or renamed port from
        # the listing; the emitter's own cleanup would retire it a second time.
        emit = emitters.emit_product
        if (
            _attempt("product", str(product.id), emit, writer, str(product.id), "updated", retire_stale_ports=False)
            is None
        ):
            failures += 1

    gone = orphans(
        owned,
        set(datasets_by_product),
        {str(domain.id) for domain in domains},
        {urn for urns in datasets_by_product.values() for urn in urns},
        contracts,
        assertions,
    )
    for entity_type, urn in gone:
        if _attempt(entity_type, urn, writer.soft_delete, entity_type, urn) is None:
            failures += 1

    if superset is not None:
        failures += superset_emitter.sync(writer, superset, superset_owned)

    # Counted from the writes GMS accepted: a product that lost a dataset
    # write half way counts the datasets it did write and no product.
    emitted = {
        "domains": _tally(writer.written, "domain", False),
        "tags": _tally(writer.written, "tag", False),
        "products": _tally(writer.written, "dataProduct", False),
        "datasets": _tally(writer.written, "dataset", False),
        "contracts": _tally(writer.written, "dataContract", False),
        "flows": _tally(writer.written, "dataFlow", False),
        "dashboards": _tally(writer.written, "dashboard", False),
        "charts": _tally(writer.written, "chart", False),
    }
    retired = {
        "products": _tally(writer.written, "dataProduct", True),
        "datasets": _tally(writer.written, "dataset", True),
        "contracts": _tally(writer.written, "dataContract", True),
        "domains": _tally(writer.written, "domain", True),
        "dashboards": _tally(writer.written, "dashboard", True),
        "charts": _tally(writer.written, "chart", True),
    }
    return emitted, retired, skipped, failures


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def audit_metadata(result: ReconcileResult) -> dict:
    return {
        "ok": result.ok,
        "error": result.error,
        "emitted": dict(result.emitted),
        "retired": dict(result.retired),
        "skipped": result.skipped,
        "failures": result.failures,
        "started": result.started,
        "finished": result.finished,
    }


def write_audit_event(result: ReconcileResult) -> bool:
    """One event per run, good or failed: the run id is the resource, the counts are the metadata."""
    written = audit_logger.log_event(
        event_type=AUDIT_EVENT_TYPE,
        resource_type=AUDIT_RESOURCE_TYPE,
        resource_id=result.run_id,
        user_id=SYSTEM_ACTOR_ID,
        metadata=audit_metadata(result),
    )
    if not written:
        logger.error("DataHub reconcile run %s has no audit event", result.run_id)
    return written


def run() -> ReconcileResult:
    """One reconcile. Never raises: the result says whether it worked and, if not, why in one line."""
    result = ReconcileResult(started=_now())
    try:
        writer = GmsWriter()
        if not writer.is_configured:
            raise ReconcileError(GMS_NOT_CONFIGURED)
        result.emitted, result.retired, result.skipped, result.failures = _reconcile(writer)
        result.ok = result.failures == 0
        if not result.ok:
            result.error = ENTITY_FAILURES
    except ReconcileError as exc:
        result.error = str(exc)
    except superset_emitter.SupersetUnreadable as exc:
        # The reason goes to the log only; the status file and the audit event carry the fixed text.
        logger.warning("DataHub reconcile could not read Superset: %s", exc)
        result.error = SUPERSET_UNREADABLE
    except DataHubAuthError:
        result.error = GMS_REJECTED
    except DataHubError:
        result.error = GMS_UNAVAILABLE
    except Exception as exc:
        # The boundary the docstring promises: one that escaped would skip the
        # audit event and the status file and end a loop. The type alone is logged.
        logger.error("DataHub reconcile failed unexpectedly: %s", type(exc).__name__)
        result.error = UNEXPECTED_ERROR
    result.finished = _now()
    if not write_audit_event(result):
        # The run did its work and the counts stand; a run nobody can audit is still not ok.
        result.ok = False
        result.error = AUDIT_FAILED
    return result

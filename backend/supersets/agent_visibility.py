"""When is a Superset dashboard visible to an assistant? (SPEED-1993, RFC 0013, "The central rule".)

A dashboard is visible only if **every** dataset behind it passes all four checks:

1. it is a plain table dataset on the platform ClickHouse connection, matched to exactly one data product with the
   provenance check of ``supersets.views._product_of_dataset`` (virtual datasets and unmatched names are
   unmapped, and unmapped means hidden);
2. the product's governing contract allows agents (gate 7, ``agent_query.policy.resolve_policy``, which also
   reads the Data Space term once SPEED-1362 lands);
3. the user holds ``consume`` or ``own`` on the product right now, read live from Keycloak with the user's token,
   without waiting for Superset's role sync;
4. Superset itself returned the object for this user (the caller reads it as the user; a 403 or 404 is "no").

and every chart on it reads one of those datasets (the chart's own datasource, from the dashboard listing or the stored
chart): a chart over a dataset the checks did not cover would make the dashboard something else than it was judged to be.

One failing dataset hides the whole dashboard: in lists, counts, ``get``, ``charts`` and ``chart_data``. A hidden
dashboard answers exactly like one that does not exist. The real reason (``Verdict.reason``, the product id) goes
to the audit row only. Nothing here is cached across calls: an "allow" is decided on every call.
"""

import logging
from dataclasses import dataclass, field

from agent_query.policy import ProductPolicy, resolve_policy
from data_product.models import DataProduct
from utils.keycloak_auth import DataProductScope, get_user_dp_permissions

from .agent_client import SupersetReader, SupersetReadError, is_id, parse_id, result_list, result_object

logger = logging.getLogger(__name__)

#: More datasets than this behind one dashboard hides it: a fail-closed bound on the lookups per call.
MAX_DATASETS_PER_DASHBOARD = 50
#: Charts examined per dashboard, and how many of them may need their own lookup to name their dataset. Past either
#: the dashboard is hidden: bounded work per call, fail closed.
MAX_CHARTS_PER_DASHBOARD = 200
MAX_CHART_LOOKUPS = 20
CONSUMING_SCOPES = frozenset({DataProductScope.CONSUME, DataProductScope.OWN})

# Reasons, for the audit row. The client never sees them.
DASHBOARD_UNREADABLE = "dashboard_unreadable"
DATASET_UNMAPPED = "dataset_unmapped"
AGENT_ACCESS_DENIED = "agent_access_denied"
NOT_CONSUMER = "not_consumer"
TOO_MANY_DATASETS = "too_many_datasets"
CHART_DATASET_UNMAPPED = "chart_dataset_unmapped"


class AccessCheckUnavailable(Exception):
    """The live permission check failed; the call is refused as retryable, never answered "not found"."""


@dataclass(frozen=True)
class ResolvedProduct:
    product: DataProduct
    policy: ProductPolicy


@dataclass
class Verdict:
    visible: bool
    reason: str = ""
    #: The product that denied, an id for the audit row (never a name, never the client).
    denied_product: str | None = None
    #: Distinct products examined; a count for the audit row.
    products_checked: int = 0
    #: Superset dataset id -> the product behind it, for a visible dashboard.
    datasets: dict[int, ResolvedProduct] = field(default_factory=dict)
    #: The dashboard's charts as Superset listed them for this user, and the dataset each one reads.
    charts: list[dict] = field(default_factory=list)
    chart_dataset: dict[int, int] = field(default_factory=dict)

    def products(self) -> list[ResolvedProduct]:
        seen: dict[str, ResolvedProduct] = {}
        for resolved in self.datasets.values():
            seen.setdefault(str(resolved.product.pk), resolved)
        return list(seen.values())


def _product_of_dataset(dataset: dict, table_name: str) -> DataProduct | None:
    # The provenance rule is the one of the guest-token path (SPEED-1494): shared, not copied.
    from .views import _product_of_dataset as provenance

    product = provenance(dataset, table_name)
    # ``DataProduct.name`` is unique, so a name matches at most one product; the check keeps it that way if it stops being.
    if product is None or DataProduct.objects.filter(name=table_name).count() != 1:
        return None
    return product


def dataset_of_form_data(datasource: object) -> int | None:
    """``"12__table"`` -> 12; any other datasource (a query, a saved query) has no dataset id."""
    if isinstance(datasource, str) and datasource.endswith("__table"):
        return parse_id(datasource[: -len("__table")])
    return None


def dataset_of_stored(stored: dict) -> int | None:
    """The dataset id of a stored chart (``GET /chart/<id>``), when it reads a table dataset."""
    if stored.get("datasource_type") != "table":
        return None
    return parse_id(stored.get("datasource_id"))


def _charts_of(reader: SupersetReader, dashboard_id: int, resolved: dict[int, ResolvedProduct]):
    """The dashboard's charts and their datasets, or the reason the dashboard is hidden."""
    path = f"/dashboard/{dashboard_id}/charts"
    try:
        charts = result_list(reader.get(path), path)
    except SupersetReadError as exc:
        if exc.kind == SupersetReadError.UNAVAILABLE:
            raise
        return None, None, DASHBOARD_UNREADABLE
    if len(charts) > MAX_CHARTS_PER_DASHBOARD:
        return None, None, TOO_MANY_DATASETS
    chart_dataset: dict[int, int] = {}
    lookups = 0
    for chart in charts:
        chart_id = parse_id(chart.get("id"))
        if chart_id is None:
            return None, None, CHART_DATASET_UNMAPPED
        form_data = chart.get("form_data")
        dataset_id = dataset_of_form_data(form_data.get("datasource") if isinstance(form_data, dict) else None)
        if dataset_id is None:
            # The listing did not say which dataset the chart reads; the chart itself does.
            lookups += 1
            if lookups > MAX_CHART_LOOKUPS:
                return None, None, TOO_MANY_DATASETS
            stored_path = f"/chart/{chart_id}"
            try:
                dataset_id = dataset_of_stored(result_object(reader.get(stored_path), stored_path))
            except SupersetReadError as exc:
                if exc.kind == SupersetReadError.UNAVAILABLE:
                    raise
                return None, None, DASHBOARD_UNREADABLE
        if dataset_id not in resolved:
            return None, None, CHART_DATASET_UNMAPPED
        chart_dataset[chart_id] = dataset_id
    return charts, chart_dataset, ""


def _consumes(request, product: DataProduct) -> bool:
    try:
        permissions = get_user_dp_permissions(
            request, str(product.pk), [DataProductScope.CONSUME, DataProductScope.OWN]
        )
    except Exception:
        logger.exception("The permission check of an agent dashboard read failed")
        raise AccessCheckUnavailable() from None
    granted: set = set()
    for permission in permissions or []:
        granted |= set(getattr(permission, "scopes", None) or [])
    return bool(granted & CONSUMING_SCOPES)


def dashboard_verdict(request, reader: SupersetReader, dashboard_id: int) -> Verdict:
    """Checks 1 to 4 for one dashboard. Raises ``SupersetReadError`` (unavailable) and ``AccessCheckUnavailable``."""
    path = f"/dashboard/{dashboard_id}/datasets"
    try:
        datasets = result_list(reader.get(path), path)
    except SupersetReadError as exc:
        if exc.kind == SupersetReadError.UNAVAILABLE:
            raise
        # Check 4 (Superset did not return it for this user) or a shape this code cannot reason about.
        return Verdict(False, DASHBOARD_UNREADABLE)
    if len(datasets) > MAX_DATASETS_PER_DASHBOARD:
        return Verdict(False, TOO_MANY_DATASETS)
    resolved: dict[int, ResolvedProduct] = {}
    by_product: dict[str, ResolvedProduct] = {}
    checked: set[str] = set()
    for dataset in datasets:
        dataset_id = dataset.get("id")
        table_name = dataset.get("table_name")
        table_name = table_name.strip() if isinstance(table_name, str) else ""
        if not is_id(dataset_id) or not table_name:
            return Verdict(False, DATASET_UNMAPPED, products_checked=len(checked))
        product = _product_of_dataset(dataset, table_name)
        if product is None:
            return Verdict(False, DATASET_UNMAPPED, products_checked=len(checked))
        key = str(product.pk)
        checked.add(key)
        if key not in by_product:
            policy = resolve_policy(product)
            if not policy.agent_access:
                return Verdict(False, AGENT_ACCESS_DENIED, key, len(checked))
            if not _consumes(request, product):
                return Verdict(False, NOT_CONSUMER, key, len(checked))
            by_product[key] = ResolvedProduct(product, policy)
        resolved[dataset_id] = by_product[key]
    charts, chart_dataset, reason = _charts_of(reader, dashboard_id, resolved)
    if reason:
        return Verdict(False, reason, products_checked=len(checked))
    return Verdict(True, products_checked=len(checked), datasets=resolved, charts=charts, chart_dataset=chart_dataset)

"""Superset dashboards and charts in DataHub, written by the backend.

The Superset ingestion recipe cannot sign in (Superset holds Keycloak's
public key only, so its API login cannot mint a token), so the backend
reads Superset and writes the two entity kinds itself, the way it writes
products. It reads with the backend client's own Keycloak service account,
using the client-credentials grant and the client secret the backend already
has. A returned refresh-token session is ended when the read is over.

What is written, per dashboard: ``dashboardInfo`` (title, an empty
description, since Superset dashboards have none, the portal page as
``externalUrl``, its charts as ``chartEdges``, the emitter marker) and
``status``; per chart: ``chartInfo`` (title, description, portal page,
inputs, marker) and ``status``. A chart's inputs are the ClickHouse table
behind its dataset, in the urn the clickhouse recipe gives that table, and
the logical datasets of the product the table is named after. Only a
dataset on the platform's ClickHouse connection (``SUPERSET_SPEEDYMESH_DB_NAME``,
as the DataLens publisher reads it) maps to a table. Ownership is the
product owner and team, as on the product, when exactly one product stands
behind the entity; with none it is cleared, and when Keycloak cannot name
the owners it is left out, so it is never overwritten with half the truth.

The read is all or nothing. A page that cannot be read, a malformed row,
or more rows than the bound raise ``SupersetUnreadable`` before
anything is written: a partial listing would retire every dashboard it
missed.
"""

import json
import logging
import os
from contextlib import contextmanager
from dataclasses import dataclass, field
from typing import Dict, Iterator, List, Optional, Set, Tuple

import requests
from django.apps import apps
from keycloak.exceptions import KeycloakError

from data_lineage import urns
from data_product.models import DataProduct
from utils.keycloak_auth import get_keycloak_openid

from .datasets import logical_dataset_urn, port_names
from .emitters import owners, portal_url
from .gms import GmsRejected, GmsWriter, with_marker

logger = logging.getLogger(__name__)

MODULE = "supersets"
TIMEOUT = 30
PAGE_SIZE = 100
# 10 000 rows per kind; a listing past it is refused rather than cut.
MAX_PAGES = 100
DASHBOARD_PREFIX = "urn:li:dashboard:(superset,"
CHART_PREFIX = "urn:li:chart:(superset,"
# The entity types the reconcile lists for the marker.
TYPES = ["DASHBOARD", "CHART"]
_UNKNOWN = {"time": 0, "actor": "urn:li:corpuser:unknown"}
STAMPS = {"created": _UNKNOWN, "lastModified": _UNKNOWN}


class SupersetUnreadable(Exception):
    """Superset is configured but could not be read in full; nothing may be written or retired."""


def dashboard_urn(dashboard_id: int) -> str:
    return f"{DASHBOARD_PREFIX}{dashboard_id})"


def chart_urn(chart_id: int) -> str:
    return f"{CHART_PREFIX}{chart_id})"


@dataclass
class Snapshot:
    """Everything one run read from Superset, keyed by Superset id."""

    dashboards: Dict[int, dict] = field(default_factory=dict)
    charts: Dict[int, dict] = field(default_factory=dict)
    datasets: Dict[int, dict] = field(default_factory=dict)


# -- reading Superset ------------------------------------------------------


@contextmanager
def _session() -> Iterator[dict]:
    try:
        keycloak = get_keycloak_openid()
        tokens = keycloak.token(grant_type="client_credentials")
    except KeycloakError as exc:
        raise SupersetUnreadable(f"the client-credentials grant failed: {type(exc).__name__}") from exc
    try:
        access = tokens.get("access_token") if isinstance(tokens, dict) else None
        if not access:
            raise SupersetUnreadable("the client-credentials grant answered no access token")
        yield {"Authorization": f"Bearer {access}", "Content-Type": "application/json"}
    finally:
        refresh_token = tokens.get("refresh_token") if isinstance(tokens, dict) else None
        if refresh_token:
            try:
                keycloak.logout(refresh_token)
            except Exception:
                logger.warning("Could not close the backend service account's Keycloak session", exc_info=True)


def _page(headers: dict, kind: str, columns: List[str], page: int) -> Tuple[List[dict], int]:
    # Superset 6.1 refuses ordering by id on these lists, so pages come in its
    # default order; _listing checks that no row moved between pages.
    spec = {"columns": columns, "page": page, "page_size": PAGE_SIZE}
    try:
        response = requests.get(
            f"{os.getenv('SUPERSET_BASE_URL')}/{kind}/",
            headers=headers,
            params={"q": json.dumps(spec)},
            timeout=TIMEOUT,
        )
    except requests.RequestException as exc:
        raise SupersetUnreadable(f"/{kind}/ is not reachable: {type(exc).__name__}") from exc
    if response.status_code != 200:
        raise SupersetUnreadable(f"/{kind}/ answered {response.status_code}")
    try:
        payload = response.json()
    except ValueError as exc:
        raise SupersetUnreadable(f"/{kind}/ answered no JSON object") from exc
    if not isinstance(payload, dict):
        raise SupersetUnreadable(f"/{kind}/ answered no JSON object")
    rows = payload.get("result")
    count = payload.get("count")
    if not isinstance(rows, list):
        raise SupersetUnreadable(f"/{kind}/ answered no result list")
    if len(rows) > PAGE_SIZE:
        raise SupersetUnreadable(f"/{kind}/ answered more rows than the page size")
    if not _is_id(count) or count < 0:
        raise SupersetUnreadable(f"/{kind}/ answered no valid count")
    for row in rows:
        if not _valid_row(kind, row):
            raise SupersetUnreadable(f"/{kind}/ answered a malformed row")
    return rows, count


def _is_id(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _valid_row(kind: str, row: object) -> bool:
    """Whether a row has the fields and types its emission reads."""
    if not isinstance(row, dict) or not _is_id(row.get("id")):
        return False
    if kind == "dashboard":
        return isinstance(row.get("dashboard_title"), str)
    if kind == "chart":
        dashboards = row.get("dashboards")
        description = row.get("description")
        datasource_id = row.get("datasource_id")
        datasource_type = row.get("datasource_type")
        datasource = (
            "datasource_id" in row
            and "datasource_type" in row
            and (
                (datasource_id is None and datasource_type is None)
                or (_is_id(datasource_id) and isinstance(datasource_type, str))
            )
        )
        return (
            isinstance(row.get("slice_name"), str)
            and "description" in row
            and (description is None or isinstance(description, str))
            and datasource
            and isinstance(dashboards, list)
            and all(isinstance(link, dict) and _is_id(link.get("id")) for link in dashboards)
        )
    if kind == "dataset":
        database = row.get("database")
        schema = row.get("schema")
        return (
            "table_name" in row
            and isinstance(row.get("table_name"), str)
            and "schema" in row
            and (schema is None or isinstance(schema, str))
            and isinstance(database, dict)
            and isinstance(database.get("database_name"), str)
        )
    return False


def _listing(headers: dict, kind: str, columns: List[str]) -> Dict[int, dict]:
    """Every row of one kind, page by page.

    A row that moves between pages (an edit reorders the default listing, a
    delete shifts it) shows up twice or not at all; a repeated id, a count
    that changes or a total that does not match the count fails the read.
    """
    rows: Dict[int, dict] = {}
    count = None
    for page in range(MAX_PAGES + 1):
        batch, page_count = _page(headers, kind, columns, page)
        if count is None:
            count = page_count
        elif page_count != count:
            raise SupersetUnreadable(f"/{kind}/ count changed while it was being read")
        for row in batch:
            if row["id"] in rows:
                raise SupersetUnreadable(f"/{kind}/ listed one id twice while it was being read")
            rows[row["id"]] = row
        if page == MAX_PAGES:
            if batch:
                raise SupersetUnreadable(f"/{kind}/ lists more than {MAX_PAGES * PAGE_SIZE} rows")
            break
        if len(batch) < PAGE_SIZE:
            break
    if len(rows) != count:
        raise SupersetUnreadable(f"/{kind}/ count does not match its rows")
    return rows


def read() -> Optional[Snapshot]:
    """Every dashboard, chart and dataset; None when Superset is off."""
    if not apps.is_installed(MODULE) or not os.getenv("SUPERSET_BASE_URL"):
        logger.info("Superset is off; dashboards and charts are not emitted")
        return None
    if not _connection():
        raise SupersetUnreadable("SUPERSET_SPEEDYMESH_DB_NAME is missing or blank")
    with _session() as headers:
        return Snapshot(
            dashboards=_listing(headers, "dashboard", ["id", "dashboard_title"]),
            charts=_listing(
                headers,
                "chart",
                ["id", "slice_name", "description", "datasource_id", "datasource_type", "dashboards.id"],
            ),
            datasets=_listing(headers, "dataset", ["id", "table_name", "schema", "database.database_name"]),
        )


# -- what is written -------------------------------------------------------


def _connection() -> str:
    return (os.getenv("SUPERSET_SPEEDYMESH_DB_NAME") or "").strip().strip('"').strip()


def _table(chart: dict, snapshot: Snapshot) -> Optional[Tuple[str, str]]:
    """(database, table) of the chart's dataset on the platform's ClickHouse connection; None otherwise."""
    if chart.get("datasource_type") != "table":
        return None
    dataset = snapshot.datasets.get(chart.get("datasource_id"))
    if not dataset or ((dataset.get("database") or {}).get("database_name") or "") != _connection():
        return None
    table = str(dataset.get("table_name") or "").strip()
    if not table:
        return None
    return str(dataset.get("schema") or "").strip() or "default", table


def _products(snapshot: Snapshot) -> Dict[str, DataProduct]:
    tables = {found[1] for chart in snapshot.charts.values() if (found := _table(chart, snapshot))}
    return {product.name: product for product in DataProduct.objects.filter(name__in=tables)} if tables else {}


def _ownership(product: Optional[DataProduct], cache: Dict[str, List[dict]]) -> Optional[dict]:
    """The product's owners; cleared without a product, None (leave out) when Keycloak cannot name them."""
    if product is None:
        return {"owners": []}
    key = str(product.id)
    if key not in cache:
        cache[key] = owners(product)
    return {"owners": cache[key]} if cache[key] else None


def _info(title: object, description: object, path: str) -> dict:
    info = {
        "title": str(title or ""),
        "description": str(description or ""),
        "lastModified": STAMPS,
        "customProperties": with_marker(),
    }
    external_url = portal_url(path)
    if external_url:
        info["externalUrl"] = external_url
    return info


def entities(snapshot: Snapshot) -> List[Tuple[str, str, Dict[str, dict]]]:
    """(entity type, urn, aspects) for every chart, then every dashboard, in id order."""
    products = _products(snapshot)
    cache: Dict[str, List[dict]] = {}
    product_of: Dict[int, Optional[DataProduct]] = {}
    written = []
    for chart_id, chart in sorted(snapshot.charts.items()):
        info = _info(chart.get("slice_name"), chart.get("description"), f"/charts/{chart_id}")
        found = _table(chart, snapshot)
        inputs = []
        product_of[chart_id] = products.get(found[1]) if found else None
        if found:
            inputs.append(urns.clickhouse_dataset_urn(found[1], found[0]))
        product = product_of[chart_id]
        if product is not None:
            inputs.extend(logical_dataset_urn(product.name, port) for port in port_names(product.output_ports))
        info["inputEdges"] = [{"destinationUrn": urn} for urn in inputs]
        aspects = {"chartInfo": info, "status": {"removed": False}}
        ownership = _ownership(product, cache)
        if ownership is not None:
            aspects["ownership"] = ownership
        written.append(("chart", chart_urn(chart_id), aspects))
    for dashboard_id, dashboard in sorted(snapshot.dashboards.items()):
        info = _info(dashboard.get("dashboard_title"), "", f"/dashboards/{dashboard_id}")
        chart_ids = [
            chart_id
            for chart_id, chart in sorted(snapshot.charts.items())
            if dashboard_id in {(entry or {}).get("id") for entry in chart.get("dashboards") or []}
        ]
        info["chartEdges"] = [{"destinationUrn": chart_urn(chart_id)} for chart_id in chart_ids]
        behind = {product_of[chart_id].id: product_of[chart_id] for chart_id in chart_ids if product_of[chart_id]}
        aspects = {"dashboardInfo": info, "status": {"removed": False}}
        ownership = _ownership(next(iter(behind.values())) if len(behind) == 1 else None, cache)
        if ownership is not None:
            aspects["ownership"] = ownership
        written.append(("dashboard", dashboard_urn(dashboard_id), aspects))
    return written


def orphans(owned: Set[str], emitted: Set[str]) -> List[Tuple[str, str]]:
    """(entity type, urn) of every marked Superset entity Superset no longer has, in urn order."""
    found = []
    for urn in sorted(owned - emitted):
        if urn.startswith(DASHBOARD_PREFIX):
            found.append(("dashboard", urn))
        elif urn.startswith(CHART_PREFIX):
            found.append(("chart", urn))
        else:
            logger.warning("The owned Superset listing named %s, which the backend does not write; left alone", urn)
    return found


def sync(writer: GmsWriter, snapshot: Snapshot, owned: Set[str]) -> int:
    """Write every dashboard and chart, retire the marked ones Superset no longer has; the entities GMS refused.

    One entity GMS rejects is logged and counted; an outage or a refused
    credential is raised through, as in the reconcile.
    """
    failures = 0
    emitted = set()
    for entity_type, urn, aspects in entities(snapshot):
        emitted.add(urn)
        try:
            writer.upsert_aspects(entity_type, urn, aspects)
        except GmsRejected as exc:
            logger.warning("DataHub refused %s %s: %s", entity_type, urn, exc)
            failures += 1
    for entity_type, urn in orphans(owned, emitted):
        try:
            writer.soft_delete(entity_type, urn)
        except GmsRejected as exc:
            logger.warning("DataHub refused to retire %s %s: %s", entity_type, urn, exc)
            failures += 1
    return failures

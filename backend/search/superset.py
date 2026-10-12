"""What the search reads from Superset: dashboard and chart titles, and the
tables behind a dashboard or a chart.

Superset is an optional module. This module talks to its REST API the way
``supersets/views.py`` does, with the caller's own exchanged token, so
Superset lists what it would list for that user; it never imports the
module, because core must start and pass with it off, and then every
function here answers nothing. The exchanged token is released when the
read is over, so no Keycloak session is left behind per search. A failure
answers nothing too and is logged once: a dashboard the search cannot
read is not listed, and a dashboard whose datasets it cannot read is never
consumable.
"""

import json
import logging
import os
from contextlib import contextmanager
from typing import Dict, Iterator, List, Optional, Tuple

import requests
from django.apps import apps
from keycloak.exceptions import KeycloakError

from core.keycloak_impersonation import get_auth_token, release_auth_token
from core.search_providers import CANDIDATE_BOUND

logger = logging.getLogger(__name__)

MODULE = "supersets"
TIMEOUT = 30
# Superset caps one listing page at 100 rows; a listing is read page by page up to the candidate bound.
PAGE_SIZE = 100


def enabled() -> bool:
    return apps.is_installed(MODULE) and bool(os.getenv("SUPERSET_BASE_URL"))


@contextmanager
def _session() -> Iterator[Optional[dict]]:
    """The caller's exchanged headers for one read, released afterwards; None when Superset is off or the exchange failed."""
    if not enabled():
        yield None
        return
    try:
        tokens = get_auth_token()
    except (KeycloakError, KeyError) as exc:
        logger.warning("Superset is not readable, the token exchange failed: %s", type(exc).__name__)
        yield None
        return
    try:
        access = (tokens or {}).get("access_token")
        if not access:
            logger.warning("Superset is not readable, the token exchange answered no access token")
            yield None
        else:
            yield {"Authorization": f"Bearer {access}", "Content-Type": "application/json"}
    finally:
        release_auth_token(tokens)


def _get(headers: dict, path: str, params: Optional[dict] = None) -> Optional[dict]:
    """One GET as the caller; None, logged, on any failure."""
    try:
        response = requests.get(
            f"{os.getenv('SUPERSET_BASE_URL')}{path}", headers=headers, params=params, timeout=TIMEOUT
        )
    except requests.RequestException as exc:
        logger.warning("Superset %s is not readable: %s", path, type(exc).__name__)
        return None
    if response.status_code != 200:
        logger.warning("Superset %s answered %s", path, response.status_code)
        return None
    try:
        body = response.json()
    except ValueError:
        logger.warning("Superset %s answered no JSON", path)
        return None
    return body if isinstance(body, dict) else None


def _rows(body: Optional[dict]) -> List[dict]:
    rows = (body or {}).get("result")
    return [row for row in rows if isinstance(row, dict)] if isinstance(rows, list) else []


def _is_id(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _query(filters: List[dict], columns: List[str], page: int = 0) -> dict:
    """A listing query in id order, so the pages are the same from one call to the next."""
    spec = {
        "filters": filters,
        "columns": columns,
        "order_column": "id",
        "order_direction": "asc",
        "page": page,
        "page_size": PAGE_SIZE,
    }
    return {"q": json.dumps(spec)}


def _listing(headers: dict, kind: str, title_column: str, query: str) -> List[Tuple[str, str]]:
    """(id, title) of the dashboards or charts whose title contains the query, page by page, up to one past the bound.

    A page that cannot be read, the first or a later one, discards the whole
    listing: a partial listing would pass for an exhausted one.
    """
    listing: List[Tuple[str, str]] = []
    page = 0
    while len(listing) <= CANDIDATE_BOUND:
        filters = [{"col": title_column, "opr": "ct", "value": query}]
        body = _get(headers, f"/{kind}/", _query(filters, ["id", title_column], page))
        if body is None:
            return []
        rows = _rows(body)
        for row in rows:
            if _is_id(row.get("id")) and row.get(title_column):
                listing.append((str(row["id"]), str(row[title_column])))
        if len(rows) < PAGE_SIZE:
            break
        page += 1
    return listing[: CANDIDATE_BOUND + 1]


def dashboards(query: str) -> List[Tuple[str, str]]:
    with _session() as headers:
        return _listing(headers, "dashboard", "dashboard_title", query) if headers else []


def charts(query: str) -> List[Tuple[str, str]]:
    with _session() as headers:
        return _listing(headers, "chart", "slice_name", query) if headers else []


def dashboard_tables(dashboard_id: str) -> List[str]:
    """The table names of a dashboard's datasets; empty when they cannot be read."""
    if not str(dashboard_id).isdigit():
        return []
    with _session() as headers:
        rows = _rows(_get(headers, f"/dashboard/{dashboard_id}/datasets")) if headers else []
    return [str(row["table_name"]).strip() for row in rows if str(row.get("table_name") or "").strip()]


def chart_tables_of(chart_ids: List[str]) -> Dict[str, List[str]]:
    """Chart id to the table behind it, for these charts in one listing; a chart that cannot be read is absent."""
    ids = [int(chart_id) for chart_id in chart_ids if str(chart_id).isdigit()]
    if not ids:
        return {}
    with _session() as headers:
        filters = [{"col": "id", "opr": "in", "value": ids}]
        rows = _rows(_get(headers, "/chart/", _query(filters, ["id", "datasource_name_text"]))) if headers else []
    tables: Dict[str, List[str]] = {}
    for row in rows:
        # Superset names a chart's datasource <schema>.<table>; the table is named after the product.
        table = str(row.get("datasource_name_text") or "").rsplit(".", 1)[-1].strip()
        if _is_id(row.get("id")) and table:
            tables[str(row["id"])] = [table]
    return tables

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
from dataclasses import dataclass
from typing import Dict, Iterator, List, Optional, Tuple

import requests
from django.apps import apps
from keycloak.exceptions import KeycloakError

from core.keycloak_impersonation import ImpersonationSubjectMismatch, get_auth_token, release_auth_token
from core.search_providers import CANDIDATE_BOUND
from core.user_id import get_current_user_id

logger = logging.getLogger(__name__)

MODULE = "supersets"
TIMEOUT = 30
# Superset caps one listing page at 100 rows; a listing is read page by page up to the candidate bound.
PAGE_SIZE = 100


@dataclass
class OwnedDashboardListing:
    rows: List[Tuple[str, str]]
    truncated: bool = False
    incomplete: bool = False


def enabled() -> bool:
    return apps.is_installed(MODULE) and bool(os.getenv("SUPERSET_BASE_URL"))


@contextmanager
def _session() -> Iterator[Optional[dict]]:
    """The caller's exchanged headers for one read, released afterwards; None when Superset is off or the exchange failed."""
    if not enabled():
        yield None
        return
    user_id = get_current_user_id()
    if not user_id:
        # Never an exchange that is not bound to the request's own sub.
        logger.warning("Superset is not readable, the request carries no user id")
        yield None
        return
    try:
        tokens = get_auth_token(expected_sub=user_id)
    except (KeycloakError, KeyError, ValueError, ImpersonationSubjectMismatch) as exc:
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
    """A listing query in Superset's default order; Superset 6.1 answers 400 to an order by id."""
    spec = {
        "filters": filters,
        "columns": columns,
        "page": page,
        "page_size": PAGE_SIZE,
    }
    return {"q": json.dumps(spec)}


def _listing(headers: dict, kind: str, title_column: str, query: str) -> List[Tuple[str, str]]:
    """(id, title) of the dashboards or charts whose title contains the query, page by page, up to one past the bound.

    A page that cannot be read, the first or a later one, discards the whole
    listing: a partial listing would pass for an exhausted one. Pages come in
    Superset's default order, so a row that moves between pages shows up twice
    or not at all; a repeated id, a count that changes or is missing, or a
    finished listing whose rows do not add up to the count discards it too,
    as the DataHub emitter does (superset_emitter._listing).
    """
    listing: List[Tuple[str, str]] = []
    seen = set()
    count = None
    page = 0
    while len(listing) <= CANDIDATE_BOUND:
        filters = [{"col": title_column, "opr": "ct", "value": query}]
        body = _get(headers, f"/{kind}/", _query(filters, ["id", title_column], page))
        if body is None:
            return []
        page_count = body.get("count")
        if not _is_id(page_count) or (count is not None and page_count != count):
            logger.warning("Superset /%s/ count is missing or changed while it was read; nothing listed", kind)
            return []
        count = page_count
        rows = _rows(body)
        for row in rows:
            row_id = str(row.get("id"))
            if row_id in seen:
                logger.warning("Superset /%s/ listed one id twice while it was read; nothing listed", kind)
                return []
            seen.add(row_id)
            if _is_id(row.get("id")) and row.get(title_column):
                listing.append((row_id, str(row[title_column])))
        if len(rows) < PAGE_SIZE:
            if len(seen) != count:
                logger.warning("Superset /%s/ rows do not add up to its count; nothing listed", kind)
                return []
            break
        page += 1
    return listing[: CANDIDATE_BOUND + 1]


def dashboards(query: str) -> List[Tuple[str, str]]:
    with _session() as headers:
        return _listing(headers, "dashboard", "dashboard_title", query) if headers else []


def dashboards_owned_by(email: str) -> OwnedDashboardListing:
    """Caller-visible dashboards owned by ``email``, within the shared candidate bound.

    Superset owns the dashboard directory and applies the caller's visibility
    before returning rows. A failed listing yields no rows and is marked
    incomplete; a disabled module is a complete empty source. An unknown email
    cannot be mapped to a Superset owner and therefore fails closed.
    """
    owner_email = str(email or "").strip().casefold()
    if not owner_email:
        return OwnedDashboardListing([], incomplete=True)
    if not enabled():
        return OwnedDashboardListing([])
    with _session() as headers:
        if not headers:
            return OwnedDashboardListing([], incomplete=True)
        owned: List[Tuple[str, str]] = []
        seen = set()
        scanned = 0
        page = 0
        uncertain = False
        while scanned <= CANDIDATE_BOUND:
            body = _get(
                headers,
                "/dashboard/",
                _query([], ["id", "dashboard_title", "owners.email"], page),
            )
            if body is None:
                return OwnedDashboardListing([], incomplete=True)
            rows = _rows(body)
            stopped_at_bound = False
            for row in rows:
                if scanned > CANDIDATE_BOUND:
                    stopped_at_bound = True
                    break
                scanned += 1
                owners_value = row.get("owners")
                if not isinstance(owners_value, list):
                    uncertain = True
                    owners = []
                else:
                    owners = owners_value
                    uncertain = uncertain or any(
                        not isinstance(owner, dict) or not str(owner.get("email") or "").strip() for owner in owners
                    )
                owner_emails = {
                    str(owner.get("email") or "").strip().casefold() for owner in owners if isinstance(owner, dict)
                }
                dashboard_id = str(row.get("id")) if _is_id(row.get("id")) else ""
                title = str(row.get("dashboard_title") or "")
                uncertain = uncertain or not dashboard_id or not title
                if dashboard_id and title and owner_email in owner_emails and dashboard_id not in seen:
                    seen.add(dashboard_id)
                    owned.append((dashboard_id, title))
            if stopped_at_bound:
                return OwnedDashboardListing(
                    owned[: CANDIDATE_BOUND + 1],
                    truncated=len(owned) > CANDIDATE_BOUND,
                    incomplete=True,
                )
            if len(rows) < PAGE_SIZE:
                return OwnedDashboardListing(
                    owned[: CANDIDATE_BOUND + 1],
                    truncated=len(owned) > CANDIDATE_BOUND,
                    incomplete=uncertain,
                )
            page += 1
    return OwnedDashboardListing([], incomplete=True)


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


def listed_among(kind: str, ids: List[str]) -> Dict[str, str]:
    """Id to title of those dashboards or charts among ``ids`` that Superset lists for the caller.

    Listings filtered on the ids, ``PAGE_SIZE`` ids per request, read as the
    caller like the rest of this module. A dashboard or chart Superset does
    not list for the caller is absent. A chunk that cannot be read, or more
    ids than the candidate bound, answers nothing: fail closed, since a
    partial answer would pass for a complete one.
    """
    title_column = {"dashboard": "dashboard_title", "chart": "slice_name"}[kind]
    wanted = sorted({int(asset_id) for asset_id in ids if str(asset_id).isdigit()})
    if not wanted:
        return {}
    if len(wanted) > CANDIDATE_BOUND:
        logger.warning(
            "Superset %s listing of %s ids is past the bound of %s; nothing is listed",
            kind,
            len(wanted),
            CANDIDATE_BOUND,
        )
        return {}
    listed: Dict[str, str] = {}
    with _session() as headers:
        if not headers:
            return {}
        for start in range(0, len(wanted), PAGE_SIZE):
            filters = [{"col": "id", "opr": "in", "value": wanted[start : start + PAGE_SIZE]}]
            body = _get(headers, f"/{kind}/", _query(filters, ["id", title_column]))
            if body is None:
                return {}
            for row in _rows(body):
                if _is_id(row.get("id")):
                    listed[str(row["id"])] = str(row.get(title_column) or "")
    return listed

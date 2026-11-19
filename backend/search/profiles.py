"""Caller-scoped owner profiles built from the search and Discover rules."""

import logging
from dataclasses import dataclass
from typing import List, Optional

from core.search_providers import BATCH_SIZE, CANDIDATE_BOUND, Candidate
from data_contract.models import DataContract
from data_product.ids import valid_uuids
from data_product.models import DataProduct
from pipeline.models import Pipeline
from utils.keycloak_auth import get_keycloak_admin

from . import discover, results, superset

logger = logging.getLogger(__name__)

OBJECT_TYPES = ("data_product", "data_contract", "dashboard", "pipeline")
LIMIT = CANDIDATE_BOUND + 1


@dataclass
class Subject:
    type: str
    id: str
    name: str
    user_id: str = ""
    username: str = ""
    email: str = ""


@dataclass
class OwnedHits:
    hits: List[dict]
    truncated: bool = False
    incomplete: bool = False


def _parent_organization(groups: List[dict], directory: results.DirectoryContext) -> Optional[dict]:
    by_name = {str(row.get("name") or ""): row for row in directory.organizations.values()}
    for group in groups:
        group_id = str(group.get("id") or "")
        path = [part for part in str(group.get("path") or "").split("/") if part]
        organization = directory.organizations.get(group_id) if len(path) == 1 else None
        if organization is None and path:
            organization = by_name.get(path[0])
        if organization is not None:
            return {"id": str(organization["id"]), "name": str(organization["name"])}
    return None


def _user_subject(username: str, caller: results.Caller) -> Optional[tuple]:
    try:
        visible = results.visible_users(caller)
    except Exception:
        logger.exception("Could not determine whether the user profile is visible")
        return None
    if visible is not None and username not in visible:
        return None
    try:
        admin = get_keycloak_admin()
        users = admin.get_users({"username": username, "exact": "true"}) or []
        user = next(
            (row for row in users if str(row.get("username") or "") == username and row.get("id")),
            None,
        )
        if user is None:
            return None
        name = f"{user.get('firstName') or ''} {user.get('lastName') or ''}".strip() or username
        subject = Subject(
            "user",
            username,
            name,
            user_id=str(user["id"]),
            username=username,
            email=str(user.get("email") or "").strip(),
        )
        header = {"type": "user", "id": username, "username": username, "name": name}
        directory = results.directory_of(caller)
        groups = admin.get_user_groups(user_id=str(user["id"])) or []
        parent = _parent_organization(groups, directory)
        if parent is not None:
            header["parent_organization"] = parent
        return subject, header
    except Exception as exc:
        logger.warning("Could not resolve the visible user profile: %s", type(exc).__name__)
        return None


def _directory_subject(type_name: str, identifier: str, caller: results.Caller) -> Optional[tuple]:
    directory = results.directory_of(caller)
    rows = directory.organizations if type_name == "organization" else directory.teams
    row = rows.get(identifier)
    if row is None:
        return None
    subject = Subject(type_name, identifier, str(row["name"]))
    header = {"type": type_name, "id": identifier, "name": subject.name}
    if type_name == "team":
        parent_id = directory.team_parents.get(identifier)
        parent = directory.organizations.get(parent_id) if parent_id else None
        if parent is not None:
            header["parent_organization"] = {"id": str(parent["id"]), "name": str(parent["name"])}
    count_probe = {"type": type_name, "id": identifier}
    results.settle_rows([count_probe], caller, directory)
    if "member_count" in count_probe:
        header["member_count"] = count_probe["member_count"]
    return subject, header


def resolve(type_name: str, identifier: str, caller: results.Caller) -> Optional[tuple]:
    if type_name == "user":
        return _user_subject(identifier, caller)
    if type_name in {"team", "organization"}:
        return _directory_subject(type_name, identifier, caller)
    return None


def _orm_owned_hits(type_name: str, subject: Subject, caller: results.Caller) -> OwnedHits:
    if type_name == "data_contract" and subject.type != "user":
        return OwnedHits([])
    if type_name == "pipeline":
        # pipeline_outcome exposes only the caller's own pipelines. A visible
        # profile of another user can therefore never contribute a hit.
        if subject.type != "user" or subject.user_id != caller.id:
            return OwnedHits([])

    try:
        if type_name == "data_product":
            rows = DataProduct.objects.all()
            if subject.type == "user":
                rows = rows.filter(owner_id__in=valid_uuids([subject.user_id]))
            elif subject.type == "team":
                rows = rows.filter(team_id__in=valid_uuids([subject.id]))
            else:
                rows = rows.filter(team__organization__name=subject.name)
        elif type_name == "data_contract":
            rows = DataContract.objects.filter(team__contains=[{"role": "owner", "userID": subject.user_id}])
        elif type_name == "pipeline":
            rows = Pipeline.objects.filter(owner_id=subject.user_id)
        else:
            return OwnedHits([])
        rows = rows.order_by("name", "id")
        if type_name == "data_product" and subject.type == "user":
            rows = rows.select_related("owner").only("id", "name", "owner", "owner__username")
        else:
            rows = rows.only("id", "name")

        hits = []
        offset = 0
        while len(hits) < LIMIT:
            owned_rows = list(rows[offset : offset + BATCH_SIZE])
            if not owned_rows:
                break
            batch_size = len(owned_rows)
            offset += batch_size
            if type_name == "data_product" and subject.type == "user":
                canonical_rows = []
                for row in owned_rows:
                    owner = results.canonical_product_owner(row)
                    if owner is not None and str(owner["id"]) == subject.user_id:
                        canonical_rows.append(row)
                owned_rows = canonical_rows
            candidates = [Candidate(type_name, str(row.id), {"field": "name", "value": row.name}) for row in owned_rows]
            for hit in results.build(candidates, caller, ""):
                hit["match"] = None
                hit["access_status"] = None
                hits.append(hit)
                if len(hits) == LIMIT:
                    break
            if batch_size < BATCH_SIZE:
                break
    except Exception:
        logger.exception("Could not load the owned %s profile objects", type_name)
        return OwnedHits([], incomplete=True)
    return OwnedHits(hits, truncated=len(hits) > CANDIDATE_BOUND)


def _dashboard_hits(subject: Subject, caller: results.Caller) -> OwnedHits:
    if subject.type != "user" or not caller.may_list("dashboard"):
        return OwnedHits([])
    try:
        listing = superset.dashboards_owned_by(subject.email)
        candidates = [
            Candidate("dashboard", dashboard_id, {"field": "name", "value": title}, title=title)
            for dashboard_id, title in listing.rows
        ]
        hits = results.build(candidates, caller, "")
        for hit in hits:
            hit["match"] = None
            hit["access_status"] = None
        return OwnedHits(hits, listing.truncated or len(hits) > CANDIDATE_BOUND, listing.incomplete)
    except Exception:
        logger.exception("Could not load the owned dashboard profile objects")
        return OwnedHits([], incomplete=True)


def owned_hits(type_name: str, subject: Subject, caller: results.Caller) -> OwnedHits:
    if type_name == "dashboard":
        return _dashboard_hits(subject, caller)
    return _orm_owned_hits(type_name, subject, caller)


def objects_of(subject: Subject, caller: results.Caller, page: int, page_size: int) -> tuple:
    objects = {}
    incomplete = False
    start = (page - 1) * page_size
    for type_name in OBJECT_TYPES:
        owned = owned_hits(type_name, subject, caller)
        total = len(owned.hits)
        visible = owned.hits[:CANDIDATE_BOUND][start : start + page_size]
        try:
            results.settle_rows(visible, caller)
            discover.add_access_statuses(visible, caller)
            for hit in visible:
                if hit["access_status"] is None:
                    hit["access_status"] = hit["access"]
        except Exception:
            logger.exception("Could not settle the %s profile objects", type_name)
            owned.incomplete = True
            visible = []
        objects[type_name] = {
            "total": total,
            "truncated": owned.truncated,
            "incomplete": owned.incomplete,
            "results": visible,
        }
        incomplete = incomplete or owned.incomplete
    return objects, incomplete

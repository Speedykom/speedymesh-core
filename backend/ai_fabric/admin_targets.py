"""Resolve the one current Keycloak child an AI administrator may mutate.

Governance deliberately treats ids as opaque and enforces only the asserted
one-level relationship. Core owns the live hierarchy, so this module proves
that relationship immediately before every write. A row that exists only in
Governance is therefore readable as history but can never be mutated here.

The one exception is the deployment ceiling itself: it has no Keycloak group
to look up, since "the platform scope *is* the deployment scope, seen from
the authority side" (ai_governance/scoping.py's ALSO_MUTABLE comment) -- a
super admin's own allowance, not a child of it. Its "id" is just this
deployment's configured AI_GOVERNANCE_DEPLOYMENT_ID, asserted back by the
caller for symmetry with every other child write.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass

from django.conf import settings
from keycloak.exceptions import KeycloakGetError

from utils.keycloak_auth import get_keycloak_admin

from .admin_scope import AdminScope, is_policy_team
from .client import AIGovernanceError

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class ChildTarget:
    scope_type: str
    scope_id: str
    parent_scope_type: str
    parent_scope_id: str


def _error(code: str, message: str, status_code: int, *, retryable: bool = False) -> None:
    raise AIGovernanceError(
        code=code,
        message=message,
        status_code=status_code,
        retryable=retryable,
    )


def _not_found() -> None:
    # Cross-tenant and deleted targets intentionally have the same answer.
    _error(
        "AI_ADMIN_TARGET_NOT_FOUND",
        "The requested current child could not be found in your administrative scope.",
        404,
    )


def _malformed(message: str = "Administrative membership data is malformed.") -> None:
    _error("AI_ADMIN_MEMBERSHIP_MALFORMED", message, 403)


def _unavailable(context: str) -> None:
    logger.exception(context)
    _error(
        "AI_ADMIN_MEMBERSHIP_UNAVAILABLE",
        "Administrative membership could not be read. Try again shortly.",
        503,
        retryable=True,
    )


def _path_parts(group: object) -> list[str]:
    if not isinstance(group, dict):
        _malformed()
    path = group.get("path")
    if not isinstance(path, str) or not path.startswith("/") or path.endswith("/") or "//" in path:
        _malformed()
    parts = path[1:].split("/")
    if not parts or not all(part.strip() for part in parts):
        _malformed()
    return parts


def _stable_id(item: object) -> str:
    if not isinstance(item, dict):
        _malformed()
    value = str(item.get("id") or "").strip()
    if not value:
        _malformed("A current administrative target has no stable identifier.")
    return value


def _exact(items: object, target_id: str) -> dict:
    if not isinstance(items, list):
        _malformed()
    matches = [item for item in items if isinstance(item, dict) and str(item.get("id") or "") == target_id]
    if not matches:
        _not_found()
    if len(matches) != 1:
        _malformed("Administrative membership contains a duplicate stable identifier.")
    return matches[0]


def _load_group(admin, group_id: str, *, target: bool) -> dict:
    try:
        group = admin.get_group(group_id)
    except KeycloakGetError as error:
        if getattr(error, "response_code", None) == 404:
            if target:
                _not_found()
            _malformed("Your administrative scope no longer exists in Keycloak.")
        _unavailable("Could not read an AI administration group from Keycloak")
    except Exception:
        _unavailable("Could not read an AI administration group from Keycloak")
    if not isinstance(group, dict):
        _malformed()
    if _stable_id(group) != group_id:
        _malformed("Keycloak returned a different group than the one requested.")
    return group


def resolve_child_target(scope: AdminScope, target_id: str) -> ChildTarget:
    """Return a live direct child of ``scope`` or fail closed.

    The role fixes the child type: platform -> organization, organization ->
    team, and team -> user. The caller cannot select or widen any of those
    values. A platform scope may additionally target the deployment ceiling
    itself (see the module docstring) by asserting this deployment's own id.
    """
    target_id = str(target_id or "").strip()
    if not target_id:
        _not_found()

    if scope.scope_type == "platform":
        deployment_id = str(settings.AI_GOVERNANCE["DEPLOYMENT_ID"])
        if target_id == deployment_id:
            return ChildTarget("deployment", deployment_id, "", "")

    try:
        admin = get_keycloak_admin()
    except Exception:
        _unavailable("Could not initialize Keycloak for AI administration")

    if scope.scope_type == "platform":
        try:
            top_level = admin.get_groups()
        except Exception:
            _unavailable("Could not list current organizations for AI administration")
        candidate = _exact(top_level, target_id)
        if is_policy_team(candidate):
            _not_found()
        organization = _load_group(admin, target_id, target=True)
        if len(_path_parts(organization)) != 1 or is_policy_team(organization):
            _malformed("The selected target is not a current top-level organization.")
        return ChildTarget("organization", target_id, "", "")

    if scope.scope_type == "organization":
        organization = _load_group(admin, scope.scope_id, target=False)
        organization_path = "/" + "/".join(_path_parts(organization))
        if len(_path_parts(organization)) != 1 or is_policy_team(organization):
            _malformed("Your administrative organization is malformed.")
        _exact(organization.get("subGroups"), target_id)
        team = _load_group(admin, target_id, target=True)
        team_parts = _path_parts(team)
        if len(team_parts) != 2 or team.get("path", "").rsplit("/", 1)[0] != organization_path:
            _malformed("The selected target is not a direct team of your organization.")
        return ChildTarget("team", target_id, "organization", scope.scope_id)

    if scope.scope_type == "team":
        team = _load_group(admin, scope.scope_id, target=False)
        if len(_path_parts(team)) != 2:
            _malformed("Your administrative team is malformed.")
        try:
            members = admin.get_group_members(scope.scope_id)
        except Exception:
            _unavailable("Could not list current team members for AI administration")
        member = _exact(members, target_id)
        if _stable_id(member) != target_id:
            _malformed()
        return ChildTarget("user", target_id, "team", scope.scope_id)

    _malformed("The asserted administrative scope cannot own mutable children.")

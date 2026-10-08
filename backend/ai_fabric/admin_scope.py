"""Resolve the maximum AI administration scope an authenticated user may hold."""

from __future__ import annotations

import logging
from dataclasses import dataclass

from utils.keycloak_auth import get_keycloak_admin

from .client import AIGovernanceError

logger = logging.getLogger(__name__)

_ROLE_PRECEDENCE = (
    "super_admin",
    "organization_admin",
    "team_admin",
    "standard_user",
)
_POLICY_TEAM_NAME = "Governance Group"


@dataclass(frozen=True)
class AdminScope:
    role: str
    scope_type: str
    scope_id: str
    actor_subject: str


def maximum_role(current_user: dict | None) -> str:
    """Return the user's highest role in the existing SpeedyMesh hierarchy."""
    if not isinstance(current_user, dict):
        return ""
    roles = current_user.get("roles")
    if not isinstance(roles, (list, tuple, set, frozenset)):
        return ""
    role_names = {role for role in roles if isinstance(role, str)}
    return next((role for role in _ROLE_PRECEDENCE if role in role_names), "")


def _refuse(code: str, message: str, status_code: int = 403) -> None:
    raise AIGovernanceError(
        code=code,
        message=message,
        status_code=status_code,
        retryable=False,
    )


def _unavailable() -> None:
    logger.exception("Could not read Keycloak membership for AI administration")
    raise AIGovernanceError(
        code="AI_ADMIN_MEMBERSHIP_UNAVAILABLE",
        message="Administrative membership could not be read. Try again shortly.",
        status_code=503,
        retryable=True,
    ) from None


def _path_depth(group: object) -> int:
    """Return a strict Keycloak path depth, refusing malformed membership data."""
    if not isinstance(group, dict):
        _refuse("AI_ADMIN_MEMBERSHIP_MALFORMED", "Administrative membership data is malformed.")
    path = group.get("path")
    if (
        not isinstance(path, str)
        or not path.startswith("/")
        or path.endswith("/")
        or "//" in path
        or not all(part.strip() for part in path[1:].split("/"))
    ):
        _refuse("AI_ADMIN_MEMBERSHIP_MALFORMED", "Administrative membership data is malformed.")
    return len(path[1:].split("/"))


def is_policy_team(group: dict) -> bool:
    attributes = group.get("attributes")
    if isinstance(attributes, dict):
        group_types = attributes.get("type", [])
        if isinstance(group_types, str):
            group_types = [group_types]
        if isinstance(group_types, list) and "policy_team" in group_types:
            return True
    # Older policy-team records may predate the type attribute.
    return group.get("name") == _POLICY_TEAM_NAME


def _one_stable_id(groups: list[dict], *, role: str, noun: str) -> str:
    if not groups:
        _refuse(
            "AI_ADMIN_MEMBERSHIP_REQUIRED",
            f"Your {role} role is not assigned to a valid {noun}.",
        )
    if len(groups) > 1:
        _refuse(
            "AI_ADMIN_MEMBERSHIP_AMBIGUOUS",
            f"Your {role} role is assigned to more than one {noun}.",
        )
    group_id = str(groups[0].get("id") or "").strip()
    if not group_id:
        _refuse(
            "AI_ADMIN_MEMBERSHIP_MALFORMED",
            f"Your {noun} does not have a stable identifier.",
        )
    return group_id


def resolve_admin_scope(current_user: dict | None) -> AdminScope:
    """Derive the caller's one maximum administrative scope, or fail closed."""
    actor_subject = str((current_user or {}).get("id") or "").strip()
    if not actor_subject:
        _refuse("AI_ADMIN_UNAUTHENTICATED", "The current user could not be identified.", status_code=401)

    role = maximum_role(current_user)
    if role not in {"super_admin", "organization_admin", "team_admin"}:
        _refuse("AI_ADMIN_FORBIDDEN", "You do not have access to AI administration.")

    if role == "super_admin":
        return AdminScope(
            role=role,
            scope_type="platform",
            scope_id="",
            actor_subject=actor_subject,
        )

    try:
        groups = get_keycloak_admin().get_user_groups(actor_subject)
    except Exception:
        _unavailable()
    if groups is None:
        groups = []
    if not isinstance(groups, list):
        _refuse("AI_ADMIN_MEMBERSHIP_MALFORMED", "Administrative membership data is malformed.")

    groups_by_depth: dict[int, list[dict]] = {1: [], 2: []}
    for group in groups:
        depth = _path_depth(group)
        if depth in groups_by_depth:
            groups_by_depth[depth].append(group)

    if role == "organization_admin":
        organizations = [group for group in groups_by_depth[1] if not is_policy_team(group)]
        return AdminScope(
            role=role,
            scope_type="organization",
            scope_id=_one_stable_id(
                organizations,
                role="Organization Admin",
                noun="organization",
            ),
            actor_subject=actor_subject,
        )

    # No policy-team filter here: policy teams are created only at the top
    # level (utils/policy_team_manager.py), so every depth-2 group is a real
    # /Org/Team. Filtering by name would drop a team that happens to be called
    # "Governance Group".
    return AdminScope(
        role=role,
        scope_type="team",
        scope_id=_one_stable_id(
            groups_by_depth[2],
            role="Team Admin",
            noun="team",
        ),
        actor_subject=actor_subject,
    )

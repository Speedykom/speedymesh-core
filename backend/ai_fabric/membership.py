"""The tenancy a governed AI session is billed against.

Governance bills a session's token spend against the organization and team the
session carries, and treats both ids as opaque. It cannot check them: membership
lives here, in SpeedyMesh, which is exactly why the AI Fabric contract makes Core
responsible for resolving it.

This module is the single place that resolution happens for a governed session.
It is deliberately not the middleware's `current_user["teams"]`, which mixes
organization-level groups in with team ones, nor the JWT fallback's, which uses
the same key to mean only the nested ones. Both also surface organizations by
*name*. Neither shape can answer "which one team is this user in, and what is its
organization's stable id", so this asks Keycloak that question directly.

Three rules, all deliberate:

**Exactly one team, whatever the role.** The AI Fabric contract settles that a
user belongs to exactly one team, so that every call draws from one unambiguous
user -> team -> organization chain. Keycloak does not enforce that, so this does.
A user in no team or in several is refused rather than resolved to a guess:
picking the first group would silently bill an arbitrary team, and letting a
teamless user through would put their spend beyond any team allowance at all.
That applies to a Super Admin as much as to anyone -- an administrator who wants
to use DataLens joins a team like everyone else, and is told so.

**Only a direct child of an organization is a team.** SpeedyMesh creates teams as
`/Organization/Team` and nothing else. A group nested deeper is an auxiliary or
policy group, and Governance has no allowance keyed to one, so treating it as a
billing scope would bill against a budget that does not exist. Deeper groups are
therefore ignored entirely -- neither counted towards the one-team rule nor
billed -- which also keeps a user's auxiliary groups from making their single
real team look ambiguous.

**Stable ids only.** A Keycloak group's id is immutable; its name and path are
not. Paths are used here to *find* the parent group at resolution time and never
to identify it afterwards, because Governance keys monthly allowances and
entitlements on whatever it is sent -- so a renameable value there would orphan
both on the next rename, resetting the allowance mid-month and silently denying
access with no trace of why. A group that arrives without a usable id is refused
for the same reason: a blank scope is not a scope.

Every refusal separates "we cannot attribute this" from "we could not ask".
The first is final and forbidden; the second is a Keycloak outage, and telling a
user they have no team because a lookup timed out would be a lie they cannot act
on.
"""

import logging

from keycloak.exceptions import KeycloakGetError

from utils.keycloak_auth import get_keycloak_admin

from .client import AIGovernanceError

logger = logging.getLogger(__name__)

#: A Keycloak group path is "/Organization" for a top-level group and
#: "/Organization/Team" for a team directly beneath one, so depth is the number
#: of separators in the path.
_ORGANIZATION_DEPTH = 1
_TEAM_DEPTH = 2

_GROUP_NOT_FOUND = 404


def _depth(group: dict) -> int:
    return (group.get("path") or "").count("/")


def _refuse(code: str, message: str) -> None:
    raise AIGovernanceError(
        code=code,
        message=message,
        status_code=403,
        retryable=False,
    )


def _unavailable(context: str) -> None:
    """Keycloak could not be asked -- which is not an answer about membership."""
    logger.exception(context)
    raise AIGovernanceError(
        code="AI_MEMBERSHIP_UNAVAILABLE",
        message="Group membership could not be read. Try again shortly.",
        status_code=503,
        retryable=True,
    ) from None


def _stable_id(group: dict, message: str) -> str:
    """A group's immutable id, or a refusal -- never a KeyError or a blank scope."""
    group_id = str((group or {}).get("id") or "").strip()
    if not group_id:
        _refuse("AI_MEMBERSHIP_UNRESOLVED", message)
    return group_id


def _organization_group(organization_path: str) -> dict:
    """The organization group at ``organization_path``, asked for by path.

    Keycloak lets somebody belong to a team without belonging to its parent, so
    when the parent is not among the user's own groups it is fetched directly.
    A path that no group answers to is a refusal; a lookup that could not be
    made is not.
    """
    try:
        return get_keycloak_admin().get_group_by_path(organization_path) or {}
    except KeycloakGetError as error:
        if getattr(error, "response_code", None) != _GROUP_NOT_FOUND:
            _unavailable("Could not look up a team's organization in Keycloak")
        return {}
    except Exception:
        _unavailable("Could not look up a team's organization in Keycloak")


def _organization_id_for(team: dict, own_groups: list) -> str:
    """The stable id of the organization the team sits directly under."""
    organization_path = (team.get("path") or "").rsplit("/", 1)[0]
    if organization_path.count("/") != _ORGANIZATION_DEPTH or not organization_path.strip("/"):
        _refuse(
            "AI_MEMBERSHIP_UNRESOLVED",
            "Your team is not nested under an organization, so its AI spend cannot be attributed.",
        )

    unresolved = "Your team's organization could not be resolved, so its AI spend cannot be attributed."
    for group in own_groups:
        if (group.get("path") or "") == organization_path:
            return _stable_id(group, unresolved)

    organization = _organization_group(organization_path)
    if not organization:
        _refuse("AI_MEMBERSHIP_UNRESOLVED", unresolved)
    return _stable_id(organization, unresolved)


def resolve_session_membership(user_id: str) -> dict:
    """The stable ``{organization_id, team_id}`` a governed session bills against.

    Raises :class:`AIGovernanceError` -- which the session view already renders --
    rather than returning a partial answer. Failing closed is the point: an
    unresolved membership must not become a session that spends somebody else's
    allowance, or nobody's.
    """
    if not user_id:
        _refuse("AI_MEMBERSHIP_UNRESOLVED", "The current user could not be identified.")

    try:
        groups = get_keycloak_admin().get_user_groups(user_id) or []
    except Exception:
        _unavailable("Could not read Keycloak group membership for a governed session")

    # Groups deeper than a team are auxiliary, so they neither bill nor count.
    teams = [group for group in groups if _depth(group) == _TEAM_DEPTH]
    organizations = [group for group in groups if _depth(group) == _ORGANIZATION_DEPTH]

    if not teams:
        _refuse(
            "AI_MEMBERSHIP_REQUIRED",
            "You are not a member of any team, so AI usage cannot be attributed to one."
            " Ask an administrator to add you to a team.",
        )
    if len(teams) > 1:
        _refuse(
            "AI_MEMBERSHIP_AMBIGUOUS",
            "You are a member of more than one team, so AI usage cannot be attributed to one."
            " Ask an administrator to leave you in a single team.",
        )

    # The team's own id is checked before the parent lookup, so a group Keycloak
    # returned without one refuses without a round trip.
    team = teams[0]
    team_id = _stable_id(team, "Your team could not be identified, so its AI spend cannot be attributed.")
    return {
        "organization_id": _organization_id_for(team, organizations),
        "team_id": team_id,
    }

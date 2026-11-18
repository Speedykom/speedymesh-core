"""A team admin gives or takes back the Dataspace User role for the members of their own team (SPEED-1439).

The organization admin hands out the Dataspace Manager role one level down, to team admins (``views.py``). This is the
next level down: a team admin hands out ``dataspace_user``, the drafter role, to the standard users of their own team
and to nobody else (ADR 2026-09-24 §2, amended 2026-10-12).

The authority is the admin recorded on the team's own group (the fourth value of its ``team_admin`` attribute), the
same source the team endpoints trust, and not whoever holds the realm role. Everything fails closed, as the
organization route does: an unreachable Keycloak is a 503 and never a partial list, and a caller who administers no
team, a person outside the caller's teams and an unknown id all get the same 404, so the route cannot be used to look
around. Every refusal is written to the audit log.
"""

import logging

from drf_yasg.utils import swagger_auto_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from core.permissions import IsKeycloakAuthenticated
from core.roles import UserRole
from utils.audit_logger import audit_logger
from utils.keycloak_auth import get_current_user_id, get_keycloak_admin

from .serializers import TEAM_ADMIN_ROLE_CHOICES, TeamDataspaceRoleSerializer
from .views import (
    _EVENT_TYPE_FOR_ROLE_ACTION,
    _NOT_GRANTABLE_REASON,
    _NOT_JOINED,
    DATASPACE_USER_ROLE,
    _all_pages,
    _audit_resource_id,
    _caller_roles,
    _identity_provider_unavailable,
    _organization_scope,
    organization_has_joined,
)

logger = logging.getLogger(__name__)

TEAM_ROLE_SCOPE = "dataspace-role:team-update"

# A team admin takes part in the dataspace by holding the Dataspace User role themselves, given by their organization
# admin. Without it they cannot give it to their team.
_NEEDS_THE_ROLE = "You need the Dataspace User role yourself before you can give it to your team. Your organization admin gives it to you."


def _organizations_of(admin, teams):
    """The organization groups the teams belong to: the top level of each team's path."""
    organizations = admin.get_groups() or []
    by_path = {str(group.get("path")): group for group in organizations}
    found = {}
    for team in teams:
        parts = str(team.get("path") or "").split("/")
        top_level = f"/{parts[1]}" if len(parts) > 1 and parts[1] else ""
        if top_level in by_path:
            found[top_level] = by_path[top_level]
    return list(found.values())


def _organization_id_of(admin, teams):
    """The id of the one organization the teams belong to, or ``None`` when there is none or they span several.

    The audit rows of this route carry it so the organization admin's trail can show them. It is read from the
    caller's own team, never from the request. Raises when Keycloak cannot be read, so callers fail closed.
    """
    organizations = _organizations_of(admin, teams)
    if len(organizations) != 1:
        return None
    return str(organizations[0].get("id") or "") or None


def _teams_administered_by(admin, user_id):
    """The teams whose recorded admin is this person, as full groups.

    Only groups the person belongs to are read, and a group counts only when its own ``team_admin`` attribute names
    them. Raises when Keycloak cannot be read, so callers fail closed.
    """
    teams = []
    for group in admin.get_user_groups(user_id) or []:
        if not group.get("id"):
            continue
        full = admin.get_group(group["id"]) or {}
        recorded = (full.get("attributes") or {}).get("team_admin") or []
        if len(recorded) >= 4 and str(recorded[3]) == user_id:
            teams.append(full)
    return teams


STANDARD_USER_ROLE = UserRole.STANDARD_USER.value
TEAM_ADMIN_REALM_ROLE = UserRole.TEAM_ADMIN.value

# The team admin's route is for the standard users of their team. Somebody else's team admin, or anyone who is not a
# standard user, can be put into a team by hand (the add-members endpoint does not check), and giving or taking
# their role is the organization admin's decision, not the team admin's.
_NOT_A_STANDARD_USER = (
    "Only the standard users of your team can be changed here. Your organization admin decides for everyone else."
)


def _is_a_standard_user(admin, user_id):
    """True when the person holds ``standard_user``, holds no ``team_admin`` and is no team's recorded admin."""
    role_names = {role.get("name") for role in admin.get_realm_roles_of_user(user_id) or []}
    if STANDARD_USER_ROLE not in role_names or TEAM_ADMIN_REALM_ROLE in role_names:
        return False
    return not _teams_administered_by(admin, user_id)


def _team_member_rows(admin, teams, admin_id, joined, caller_holds_role):
    """The standard users of these teams with whether each holds ``dataspace_user``.

    The caller is left out: a team admin does not hand the role to themselves here. A person who sits in several
    teams of the caller appears once. Giving the role is refused until the organization has joined the dataspace,
    while the team admin does not hold the role themselves, and for a person in several organizations; taking it
    away is always allowed. Raises when Keycloak cannot be read.
    """
    holders = {member["id"] for member in _all_pages(lambda q: admin.get_realm_role_members(DATASPACE_USER_ROLE, q))}
    standard_users = {
        member["id"] for member in _all_pages(lambda q: admin.get_realm_role_members(STANDARD_USER_ROLE, q))
    }
    team_admins = {
        member["id"] for member in _all_pages(lambda q: admin.get_realm_role_members(TEAM_ADMIN_REALM_ROLE, q))
    }
    organizations = admin.get_groups() or []

    people = {}
    for team in teams:
        team_name = str(team.get("name") or "")
        for member in _all_pages(lambda q, team_id=team["id"]: admin.get_group_members(team_id, q)):
            user_id = member.get("id")
            if not user_id or user_id == admin_id:
                continue
            if user_id not in standard_users or user_id in team_admins:
                continue
            entry = people.setdefault(user_id, (member, []))
            entry[1].append(team_name)

    rows = []
    for user_id, (user, team_names) in people.items():
        scope = _organization_scope(admin, user_id, organizations)
        if scope is None:
            raise RuntimeError("the member's organizations could not be read")
        in_one_organization = len(scope) <= 1
        first_name = str(user.get("firstName") or "").strip()
        last_name = str(user.get("lastName") or "").strip()
        username = str(user.get("username") or "")
        row = {
            "user_id": user_id,
            "name": f"{first_name} {last_name}".strip() or username,
            "username": username,
            "email": str(user.get("email") or ""),
            "teams": sorted(team_names),
            DATASPACE_USER_ROLE: user_id in holders,
            "can_grant": joined and caller_holds_role and in_one_organization,
            "can_remove": True,
        }
        if not joined:
            row["reason"] = _NOT_JOINED
        elif not caller_holds_role:
            row["reason"] = _NEEDS_THE_ROLE
        elif not in_one_organization:
            row["reason"] = _NOT_GRANTABLE_REASON
        rows.append(row)

    rows.sort(key=lambda row: (row["name"].lower(), row["user_id"]))
    return rows


class TeamDataspaceRolesView(APIView):
    """Lists the members of the caller's own team(s) and gives or takes back their Dataspace User role."""

    permission_classes = [IsKeycloakAuthenticated]
    keycloak_scopes = {"GET": TEAM_ROLE_SCOPE, "POST": TEAM_ROLE_SCOPE}

    def _audit_denied(
        self, actor_id, *, target_user_id=None, organization_id=None, role_name=None, action=None, reason
    ):
        audit_logger.log_event(
            event_type="DATASPACE_ROLE_CHANGE_DENIED",
            resource_type="user",
            resource_id=_audit_resource_id(target_user_id, actor_id),
            user_id=actor_id,
            metadata={
                "reason": reason,
                "organization_id": organization_id,
                "target_user_id": target_user_id,
                "role": role_name,
                "action": action,
                "route": "team_admin",
            },
        )

    def _refuse(self, actor_id, target_user_id, role_name, action, reason, message, organization_id=None):
        logger.warning("team dataspace-role DENIED: actor=%s target=%s reason=%s", actor_id, target_user_id, reason)
        self._audit_denied(
            actor_id,
            target_user_id=target_user_id,
            organization_id=organization_id,
            role_name=role_name,
            action=action,
            reason=reason,
        )
        return Response({"error": message}, status=status.HTTP_409_CONFLICT)

    def _not_found(self, actor_id, *, reason, action, target_user_id=None, role_name=None, organization_id=None):
        logger.warning("team dataspace-role DENIED: actor=%s target=%s reason=%s", actor_id, target_user_id, reason)
        self._audit_denied(
            actor_id,
            target_user_id=target_user_id,
            organization_id=organization_id,
            role_name=role_name,
            action=action,
            reason=reason,
        )
        return Response({"error": "Team or member not found."}, status=status.HTTP_404_NOT_FOUND)

    @swagger_auto_schema(
        operation_summary="List the members of the caller's team with the Dataspace User role",
        tags=["Dataspace"],
        operation_description=(
            "Returns the standard users of the team the caller is the recorded admin of, and whether each holds "
            "`dataspace_user`. Each row says whether the role can be given (`can_grant`) and removed (`can_remove`, "
            "always true), with the reason when it cannot be given: the organization has not joined the dataspace, "
            "the caller does not hold the role themselves, or the person is in several organizations. "
            "People who are not standard users (another team's admin put into the team by hand, for example) are left out and "
            "refused with a 409 if asked for. Anyone who is not a team's recorded admin gets 404."
        ),
        responses={
            200: "The caller's team members and who holds the Dataspace User role",
            404: "The caller is not the recorded admin of any team",
            503: "The identity provider could not be read; no partial list is returned",
        },
    )
    def get(self, request):
        actor_id = get_current_user_id(request)
        if not actor_id:
            return Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

        try:
            admin = get_keycloak_admin()
            teams = _teams_administered_by(admin, actor_id)
        except Exception:
            logger.exception("team dataspace-role list FAILED: actor=%s lookup failed", actor_id)
            return _identity_provider_unavailable()

        if not teams:
            return self._not_found(actor_id, reason="not_team_admin", action="list")

        try:
            organizations = _organizations_of(admin, teams)
            joined = bool(organizations) and all(organization_has_joined(group) for group in organizations)
            caller_holds_role = DATASPACE_USER_ROLE in _caller_roles(request)
            members = _team_member_rows(admin, teams, actor_id, joined, caller_holds_role)
        except Exception:
            logger.exception("team dataspace-role list FAILED: actor=%s", actor_id)
            return _identity_provider_unavailable()

        return Response(
            {
                "teams": [str(team.get("name") or "") for team in teams],
                "organization_joined": joined,
                "caller_holds_role": caller_holds_role,
                "members": members,
            }
        )

    @swagger_auto_schema(
        operation_summary="Give or take back the Dataspace User role for a member of the caller's team",
        tags=["Dataspace"],
        request_body=TeamDataspaceRoleSerializer,
        responses={
            200: "The role was changed",
            400: "Invalid body, or a role a team admin may not hand out",
            404: "The caller is not a team's recorded admin, or the person is not in the caller's team",
            409: "A grant was refused: the organization has not joined the dataspace, the caller does not hold the role, or the person belongs to more than one organization",
            503: "The identity provider could not be read",
        },
    )
    def post(self, request):
        actor_id = get_current_user_id(request)
        if not actor_id:
            return Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

        body = TeamDataspaceRoleSerializer(data=request.data)
        if not body.is_valid():
            # Only a well-formed request for a role a team admin may not hand out is worth a row: the actor and the
            # attempted role are both known. A malformed body stays unaudited.
            raw = request.data if hasattr(request.data, "get") else {}
            raw_role = raw.get("role")
            if raw_role and raw_role not in TEAM_ADMIN_ROLE_CHOICES:
                target = raw.get("user_id")
                raw_action = raw.get("action")
                self._audit_denied(
                    actor_id,
                    target_user_id=target if isinstance(target, str) else None,
                    role_name=str(raw_role),
                    action=raw_action if isinstance(raw_action, str) else None,
                    reason="role_not_for_team_admin",
                )
            return Response(body.errors, status=status.HTTP_400_BAD_REQUEST)

        target_user_id = str(body.validated_data["user_id"])
        role_name = body.validated_data["role"]
        action = body.validated_data["action"]

        try:
            admin = get_keycloak_admin()
            teams = _teams_administered_by(admin, actor_id)
        except Exception:
            logger.exception("team dataspace-role FAILED: actor=%s target=%s lookup failed", actor_id, target_user_id)
            return _identity_provider_unavailable()

        if not teams:
            return self._not_found(
                actor_id, reason="not_team_admin", action=action, target_user_id=target_user_id, role_name=role_name
            )

        try:
            target_team = None
            if target_user_id != actor_id:
                for team in teams:
                    members = _all_pages(lambda q, team_id=team["id"]: admin.get_group_members(team_id, q))
                    if any(member.get("id") == target_user_id for member in members):
                        target_team = team
                        break
        except Exception:
            logger.exception(
                "team dataspace-role FAILED: actor=%s target=%s members unreadable", actor_id, target_user_id
            )
            return _identity_provider_unavailable()

        # The organization the rows below are about: the one the caller's own team belongs to, never the request's.
        try:
            organization_id = _organization_id_of(admin, [target_team] if target_team else teams)
        except Exception:
            logger.exception(
                "team dataspace-role FAILED: actor=%s target=%s organization unreadable", actor_id, target_user_id
            )
            return _identity_provider_unavailable()

        if target_team is None:
            return self._not_found(
                actor_id,
                reason="member_out_of_scope",
                action=action,
                target_user_id=target_user_id,
                role_name=role_name,
                organization_id=organization_id,
            )

        try:
            standard_user = _is_a_standard_user(admin, target_user_id)
        except Exception:
            logger.exception(
                "team dataspace-role FAILED: actor=%s target=%s roles unreadable", actor_id, target_user_id
            )
            return _identity_provider_unavailable()
        if not standard_user:
            return self._refuse(
                actor_id,
                target_user_id,
                role_name,
                action,
                "target_not_a_standard_user",
                _NOT_A_STANDARD_USER,
                organization_id=organization_id,
            )

        # Giving the role is refused until the organization has joined the dataspace, while the team admin does not
        # hold the role themselves, and for someone in several organizations (the roles are realm roles, so a grant
        # here would also take effect in the ones the caller does not administer). Taking it away is always allowed:
        # it only removes authority.
        if action == "grant":
            try:
                organizations = _organizations_of(admin, [target_team])
                joined = bool(organizations) and all(organization_has_joined(group) for group in organizations)
            except Exception:
                logger.exception("team dataspace-role FAILED: actor=%s target=%s", actor_id, target_user_id)
                return _identity_provider_unavailable()
            if not joined:
                return self._refuse(
                    actor_id,
                    target_user_id,
                    role_name,
                    action,
                    "organization_not_joined",
                    _NOT_JOINED,
                    organization_id=organization_id,
                )
            if DATASPACE_USER_ROLE not in _caller_roles(request):
                return self._refuse(
                    actor_id,
                    target_user_id,
                    role_name,
                    action,
                    "team_admin_without_dataspace_user",
                    _NEEDS_THE_ROLE,
                    organization_id=organization_id,
                )
            scope = _organization_scope(admin, target_user_id)
            if scope is None:
                return _identity_provider_unavailable()
            if len(scope) > 1:
                return self._refuse(
                    actor_id,
                    target_user_id,
                    role_name,
                    action,
                    "member_in_multiple_organizations",
                    _NOT_GRANTABLE_REASON,
                    organization_id=organization_id,
                )

        try:
            realm_role = admin.get_realm_role(role_name)
            if action == "grant":
                admin.assign_realm_roles(target_user_id, roles=[realm_role])
            else:
                admin.delete_realm_roles_of_user(target_user_id, [realm_role])
        except Exception:
            logger.exception(
                "team dataspace-role FAILED: actor=%s target=%s role=%s action=%s",
                actor_id,
                target_user_id,
                role_name,
                action,
            )
            return Response(
                {"error": "The dataspace role could not be updated."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

        audit_logger.log_event(
            event_type=_EVENT_TYPE_FOR_ROLE_ACTION[action],
            resource_type="user",
            resource_id=target_user_id,
            user_id=actor_id,
            metadata={
                "role": role_name,
                "action": action,
                "organization_id": organization_id,
                "target_user_id": target_user_id,
                "route": "team_admin",
            },
        )
        return Response({"user_id": target_user_id, "role": role_name, "action": action})

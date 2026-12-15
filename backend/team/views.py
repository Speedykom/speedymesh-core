import logging

from django.http import JsonResponse
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from keycloak.exceptions import KeycloakGetError
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from core.roles import UserRole
from invitations.models import UserInvitation
from team.directory import teams_in_user_organization
from utils.audit_logger import audit_logger
from utils.decorators import DenySuperAdmin, object_access_required
from utils.group_names import clashing_name
from utils.keycloak_auth import (
    GOVERNANCE_GROUP,
    get_all_teams,
    get_all_teams_admins,
    get_current_user,
    get_current_user_organizations,
    get_current_user_teams,
    get_keycloak_admin,
    get_recorded_organization_admin_id,
    get_recorded_team_admin_id,
    retrieve_current_user_id,
    team_has_any_admin_role_holder,
)
from utils.keycloak_directory_sync import (
    SyncAlreadyRunning,
    delete_mirrored_team,
    drop_mirrored_membership,
    mirror_team,
)
from utils.policy_team_manager import can_remove_from_group

logger = logging.getLogger(__name__)

logger = logging.getLogger(__name__)


def _mirror_team(keycloak_admin, team_id):
    """Re-read a just-changed team from Keycloak and copy it, with its members and
    their roles, into the local Team and TeamMembership tables.

    Best-effort: Keycloak already holds the change by the time this runs, so a
    local failure is logged and never fails the request. The rows are then repaired
    by the next ``manage.py sync_keycloak_directory`` run.
    """
    try:
        mirror_team(keycloak_admin, team_id)
    except SyncAlreadyRunning:
        logger.warning("Team %s mirror deferred while directory sync holds the lock", team_id)
    except Exception:
        logger.exception("Failed to mirror team %s locally; sync_keycloak_directory will repair it", team_id)


def _drop_mirrored_membership(team_id, user_id):
    """Best-effort local removal after Keycloak confirms the member left."""
    try:
        drop_mirrored_membership(team_id, user_id)
    except SyncAlreadyRunning:
        logger.warning("Membership removal for team %s deferred while directory sync holds the lock", team_id)
    except Exception:
        logger.exception(
            "Failed to drop mirrored membership for team %s locally; sync_keycloak_directory will repair it", team_id
        )


def _target_team_id(kwargs, request):
    """The team this request addresses, from the route or the body.

    ``data`` is only present once DRF has wrapped the request, so it is read
    defensively: a plain request without a parsed body simply yields no team
    id, which the caller then treats as a denial.
    """
    body = getattr(request, "data", None) or {}
    return kwargs.get("id") or kwargs.get("team_id") or body.get("team_id")


def may_administer_team(request, *args, **kwargs):
    """Prove the caller administers the addressed team before mutating it.

    The scope gate proves the caller may use a team endpoint. It never sees
    which team, so an administrator of one tenant could rename, reassign or
    populate a team belonging to another. Membership is not enough either:
    being in a team does not make you its administrator, which is why
    ``team_org_membership_required`` cannot stand in for this.

    Two ways to qualify, both taken from signals this module already
    maintains rather than a new notion of ownership:

    * the team's own administrator, recorded by this module in the group
      attribute ``team_admin``, whose fourth element is the user id
    * an ``organization_admin`` whose organisation is the parent of the team,
      since Keycloak group paths are ``/organization/team``

    Anything else denies, including a team that cannot be resolved.
    """
    team_id = _target_team_id(kwargs, request)
    if not team_id:
        return False

    actor_id = retrieve_current_user_id(request)
    if not actor_id:
        return False

    admin = get_keycloak_admin()
    group = admin.get_group(team_id)
    if not group:
        return False

    if get_recorded_team_admin_id(group) == actor_id:
        return True

    current_user = get_current_user(request) or {}
    if UserRole.ORGANIZATION_ADMIN.value not in (current_user.get("roles") or []):
        return False

    team_path = group.get("path")
    if not team_path:
        return False

    return any(
        team_path.startswith(f"{organization['path']}/")
        for organization in (get_current_user_organizations(actor_id) or [])
        if organization.get("path")
    )


def _parent_organization_admin(admin, team):
    """The admin of the organization this team belongs to, or ``None``.

    The profile's organisation card reads this from the team-members payload,
    because ``GET /organizations/{id}/`` is restricted to super admins. It is
    resolved from the id recorded on the organization itself rather than by
    scanning its members for the realm role, and only the fields
    the card shows are returned.

    A missing parent, an unrecorded admin, or a failed lookup yields ``None``
    so the team roster still loads without the admin.
    """
    parent_id = team.get("parentId")
    if not parent_id:
        return None
    try:
        admin_id = get_recorded_organization_admin_id(admin.get_group(parent_id))
        if not admin_id:
            return None
        user = admin.get_user(admin_id)
    except Exception:
        return None
    return {key: user.get(key) for key in ("id", "username", "firstName", "lastName", "email")}


def may_view_team(request, *args, **kwargs):
    """Any current member of the team may view its roster, and so may
    whoever administers it."""
    team_id = _target_team_id(kwargs, request)
    if not team_id:
        return False

    actor_id = retrieve_current_user_id(request)
    if not actor_id:
        return False

    admin = get_keycloak_admin()
    if any(g["id"] == team_id for g in admin.get_user_groups(actor_id) or []):
        return True

    return may_administer_team(request, *args, **kwargs)


def may_create_team_in_org(request, *args, **kwargs):
    """Prove the caller administers the organization a new team is created under.

    The scope gate only proves the caller may use the team-creation endpoint;
    it says nothing about which organization the new team lands in.

    ``organization_admin`` is a global realm role, and organization
    membership is not admin-of-that-organization either — the same
    conflation ``may_administer_team`` has for teams (see #874). An actor
    who administers org A but is merely a *member* of org B must not pass
    this check for B.

    ``get_recorded_organization_admin_id`` is the reliable source here: it
    reads the admin recorded directly on the target organization's own
    ``organization_admin`` attribute (like ``may_administer_team``'s own
    ``team_admin`` lookup does for teams), rather than scanning the org's
    membership for whoever holds the global role first — which is exactly
    what let an admin of one org pass for another (SPEED-995 review).
    """
    organization_name = (getattr(request, "data", None) or {}).get("organization_name", "").strip()
    if not organization_name:
        return False

    actor_id = retrieve_current_user_id(request)
    if not actor_id:
        return False

    admin = get_keycloak_admin()
    organization = admin.get_group_by_path(f"/{organization_name}")
    if not organization:
        return False

    return get_recorded_organization_admin_id(organization) == actor_id


# Create your views here.
class TeamsView(APIView):
    # NOTE: team:read/add/update/remove are also granted via the "Organization
    # Management" Keycloak permission, which is (intentionally) super_admin_policy
    # only — so removing super_admin_policy from "Team Management" alone does not
    # isolate super admins here. DenySuperAdmin stays until that overlap is resolved.
    permission_classes = [DenySuperAdmin]
    keycloak_scopes = {"GET": "team:read", "POST": "team:add", "PUT": "team:add", "DELETE": "team:remove"}

    @swagger_auto_schema(
        operation_summary="List teams or get a specific team",
        operation_description="Returns all teams the current user belongs to, or the subgroups of a specific team by ID.",
        tags=["Teams"],
        responses={
            200: openapi.Response(description="Team or list of teams"),
            404: "No organization group found",
            500: "Internal server error",
        },
    )
    def get(self, request, id=None):
        if id is None:
            try:
                keycloak_admin = get_keycloak_admin()
                user_id = retrieve_current_user_id(request)
                user_groups = keycloak_admin.get_user_groups(user_id=user_id)
                user = keycloak_admin.get_user(user_id)
                most_parent_group, subgroups = teams_in_user_organization(
                    keycloak_admin,
                    user_id,
                    user_groups=user_groups,
                )

                if not most_parent_group:
                    return JsonResponse({"error": "No organization group found for the user."}, status=404)

                for team in subgroups:
                    try:
                        members = keycloak_admin.get_group_members(team["id"])
                        team["member_count"] = len(members)
                    except Exception:
                        team["member_count"] = 0

                    pending = (
                        UserInvitation.objects.filter(
                            target_id=team["id"],
                            invited_role="team_admin",
                            status=UserInvitation.STATUS_PENDING,
                        )
                        .order_by("-created_at")
                        .first()
                    )
                    team["pending_invitation"] = {"email": pending.invited_email} if pending else None

                user_info = {
                    "id": user["id"],
                    "username": user["username"],
                    "full_name": f"{user['firstName']} {user['lastName']}",
                }

                data = {
                    "organization_id": most_parent_group["id"],
                    "organization_name": most_parent_group["name"],
                    "user": user_info,
                    "teams_count": len(subgroups),
                    "teams": subgroups,
                }
                return Response(data)

            except Exception as e:
                return JsonResponse({"error": str(e)}, status=500)

        else:
            # The id names any Keycloak group, a team or an organization of
            # another tenant included, and the representation carries the
            # recorded admin's name, username and e-mail. Only a member of
            # the team or whoever administers it may read it.
            try:
                allowed = may_view_team(request, id=id)
            except Exception:
                logger.exception("Object authorization check failed for the team detail; denying")
                allowed = False
            if allowed is not True:
                return Response({"error": "Unauthorized"}, status=status.HTTP_403_FORBIDDEN)
            try:
                admin = get_keycloak_admin()
                team = admin.get_group(id)

                if not team:
                    JsonResponse({"error": "team not found"}, status=404)

                data = {"team": team}

                return Response(data)
            except Exception as e:
                return JsonResponse({"error": str(e)}, status=500)

    @swagger_auto_schema(
        operation_summary="Create a team",
        operation_description="Creates a new Keycloak group (team) under the specified organization, assigns the given user as team admin.",
        tags=["Teams"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["team_admin_id", "team_name", "organization_name"],
            properties={
                "team_admin_id": openapi.Schema(type=openapi.TYPE_STRING),
                "team_name": openapi.Schema(type=openapi.TYPE_STRING),
                "organization_name": openapi.Schema(type=openapi.TYPE_STRING),
            },
        ),
        responses={
            200: openapi.Response(description="Created team"),
            400: "Missing or invalid fields",
            500: "Internal server error",
        },
    )
    @object_access_required(may_create_team_in_org)
    def post(self, request):
        try:
            team_name = request.data.get("team_name", "").strip()
            organization_name = request.data.get("organization_name", "").strip()
            team_admin_id = request.data.get("team_admin_id", "").strip() or None

            if not team_name or not organization_name:
                return JsonResponse({"error": "missing required fields (team_name and organization_name)"}, status=400)

            if len(team_name) < 3:
                return JsonResponse({"error": "team name not given or too short"}, status=400)

            admin = get_keycloak_admin()

            user = None
            if team_admin_id:
                try:
                    user = admin.get_user(team_admin_id)
                except Exception:
                    return JsonResponse({"error": "invalid team_admin_id, user not found."}, status=400)

                user_teams = admin.get_user_groups(user_id=team_admin_id)
                for user_team in user_teams:
                    team = admin.get_group(group_id=user_team["id"])
                    if team["attributes"]:
                        if team["attributes"].get("team_admin", [None, None, None, None])[3] == team_admin_id:
                            return JsonResponse({"error": "user has already a team"}, status=400)

            organization = admin.get_group_by_path(f"/{organization_name}")

            # Refused before the team exists: the caller administers this
            # organization, and the team's admin must belong to it too.
            if user and not _may_become_team_admin_in(
                admin, team_admin_id, _organization_of(organization["path"]), user
            ):
                logger.warning(
                    "team creation DENIED: actor=%s organization=%s target=%s reason=%s",
                    retrieve_current_user_id(request),
                    organization["id"],
                    team_admin_id,
                    TEAM_MEMBER_OTHER_ORGANIZATION,
                )
                return JsonResponse({"error": TEAM_ADMIN_OTHER_ORGANIZATION_ERROR}, status=403)

            clash = clashing_name(team_name, admin.get_group_children(organization["id"]))
            if clash:
                return JsonResponse({"error": f"team '{clash}' already exists in this organization."}, status=409)

            new_group_id = admin.create_group(payload={"name": team_name}, parent=organization["id"])
            # The team is real in Keycloak from here on, even if the admin step below fails.
            _mirror_team(admin, new_group_id)

            new_group_details = admin.get_group(new_group_id)
            if "attributes" not in new_group_details:
                new_group_details["attributes"] = {}

            if user:
                new_group_details["attributes"]["team_admin"] = [
                    f"{user['firstName']} {user['lastName']}",
                    user["username"],
                    user["email"],
                    user["id"],
                ]
                admin.group_user_add(user_id=team_admin_id, group_id=new_group_id)
                admin.update_group(group_id=new_group_id, payload=new_group_details)
                _mirror_team(admin, new_group_id)

            updated_group_details = admin.get_group(new_group_id)

            audit_logger.log_event(
                event_type="TEAM_CREATED",
                resource_type="team",
                resource_id=new_group_id,
                request=request,
                metadata={
                    "team_name": team_name,
                    "organization_id": str(organization["id"]),
                },
            )

            return JsonResponse({"id": new_group_id, "created_group": updated_group_details}, status=200)

        except Exception as e:
            return JsonResponse({"error": str(e)}, status=500)

    @swagger_auto_schema(
        operation_summary="Delete a team",
        operation_description="Deletes a Keycloak group (team) by ID.",
        tags=["Teams"],
        responses={
            200: "Team deleted successfully",
            400: "Team ID required",
            403: "Team has an admin assigned or a pending admin invitation",
            404: "Team not found",
            500: "Internal server error",
        },
    )
    @object_access_required(may_administer_team)
    def delete(self, request, id):
        """
        endpoint for deleting a team by its ID
        params:
            id : id of team
        """
        try:
            admin = get_keycloak_admin()

            if not id:
                return JsonResponse({"error": "team id is required"}, status=400)

            try:
                group_details = admin.get_group(id)
            except Exception:
                return JsonResponse({"error": "team not found"}, status=404)
            team_name = group_details.get("name", "")

            # Only draft teams (no admin and no pending admin invite) may be deleted.
            # The recorded attribute can be stale, so live role holders are checked too.
            has_admin = get_recorded_team_admin_id(group_details) is not None
            has_admin_role_holder = team_has_any_admin_role_holder(admin, id)
            has_pending_admin_invite = UserInvitation.objects.filter(
                target_id=id,
                invited_role="team_admin",
                status=UserInvitation.STATUS_PENDING,
            ).exists()

            if has_admin or has_admin_role_holder or has_pending_admin_invite:
                return JsonResponse(
                    {
                        "error": "Only draft teams can be deleted. This team has an admin assigned or a pending admin invitation."
                    },
                    status=403,
                )

            admin.delete_group(id)
            # A successful explicit delete is proof; no absence confirmation is
            # needed. Keep the Keycloak response if the local mirror is deferred.
            try:
                delete_mirrored_team(id)
            except SyncAlreadyRunning:
                logger.warning("Team %s deletion mirror deferred while directory sync holds the lock", id)
            except Exception:
                logger.exception("Failed to mirror deleted team %s locally; sync_keycloak_directory will repair it", id)

            audit_logger.log_event(
                event_type="TEAM_DELETED",
                resource_type="team",
                resource_id=id,
                request=request,
                metadata={
                    "team_id": str(id),
                    "team_name": team_name,
                },
            )

            return JsonResponse({"success": "team deleted successfully"}, status=200)

        except Exception as e:
            return JsonResponse({"error": f"internal server error while deleting a team, {e}"}, status=500)

    @swagger_auto_schema(
        operation_summary="Update a team",
        operation_description="Updates the team's name and/or admin user in Keycloak.",
        tags=["Teams"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["new_team_name", "new_admin_id"],
            properties={
                "new_team_name": openapi.Schema(type=openapi.TYPE_STRING),
                "new_admin_id": openapi.Schema(type=openapi.TYPE_STRING),
            },
        ),
        responses={
            200: openapi.Response(description="Updated team"),
            400: "Invalid input",
            403: "Forbidden — cannot reassign admin",
            404: "Team not found",
            500: "Internal server error",
        },
    )
    @object_access_required(may_administer_team)
    def put(self, request, id=None):
        """
        Update a team. `id` (team id) is the route param. Body accepts
        `new_team_name` (required) and an optional `new_admin_id`.

        Mirrors the organization admin reassignment logic: the admin is
        optional (so the team can be renamed without touching the admin,
        and the invite/pending flow can change the admin later), only the
        previous team admin is removed (other members are preserved) with
        policy-team protection, and the new admin is enabled and granted
        the `team_admin` realm role.
        """
        try:
            if id is None:
                return JsonResponse({"error": "team id is required for update"}, status=400)

            new_team_name = str(request.data.get("new_team_name") or "").strip()
            new_admin_id = request.data.get("new_admin_id") or None

            if not new_team_name or len(new_team_name) < 3:
                return JsonResponse({"error": "new team name not given or too short"}, status=400)

            admin = get_keycloak_admin()

            try:
                group = admin.get_group(id)
            except Exception:
                return JsonResponse({"error": "team not found"}, status=404)

            # Only a changed name is checked, so a legacy case twin does not block an admin change.
            if new_team_name != group["name"] and clashing_name(
                new_team_name, _sibling_teams(admin, group), exclude_id=id
            ):
                return JsonResponse({"error": "team name already exists"}, status=400)

            new_admin_user = None
            if new_admin_id:
                try:
                    new_admin_user = admin.get_user(new_admin_id)
                except Exception:
                    return JsonResponse({"error": "invalid new team admin id or user not found."}, status=400)

                # prevent assigning a user who already administers another team
                user_teams = admin.get_user_groups(user_id=new_admin_id)
                for user_team in user_teams:
                    if user_team["id"] == id:
                        continue
                    other_team = admin.get_group(group_id=user_team["id"])
                    if (
                        other_team.get("attributes")
                        and other_team["attributes"].get("team_admin", [None, None, None, None])[3] == new_admin_id
                    ):
                        return JsonResponse({"error": "user has already a team"}, status=400)

                # Refused before anything changes: the caller administers this
                # team's organization, and the new admin must belong to it too.
                if not _may_become_team_admin_in(
                    admin, new_admin_id, _organization_of(group.get("path")), new_admin_user
                ):
                    logger.warning(
                        "team admin reassignment DENIED: actor=%s team=%s target=%s reason=%s",
                        retrieve_current_user_id(request),
                        id,
                        new_admin_id,
                        TEAM_MEMBER_OTHER_ORGANIZATION,
                    )
                    return JsonResponse({"error": TEAM_ADMIN_OTHER_ORGANIZATION_ERROR}, status=403)

            # rename the team
            try:
                admin.update_group(group_id=id, payload={"name": new_team_name})
            except Exception as e:
                msg = str(e)
                if "already exists" in msg or "Sibling group named" in msg or "409" in msg:
                    return JsonResponse({"error": "team name already exists"}, status=400)
                raise
            # Renamed in Keycloak, whatever the admin change below does (it can still return 403).
            _mirror_team(admin, id)

            if new_admin_id:
                current_user_id = retrieve_current_user_id(request)

                # identify the current team admin from the stored attribute
                existing_attrs = group.get("attributes") or {}
                existing_team_admin = existing_attrs.get("team_admin")
                old_admin_id = existing_team_admin[3] if existing_team_admin and len(existing_team_admin) >= 4 else None

                # A concrete (different) admin is being assigned directly, so any
                # outstanding team-admin invitation for this team no longer applies:
                # cancel it (invalidating its token) so the "handover in progress"
                # badge clears and the old invite link stops working.
                if old_admin_id != new_admin_id:
                    UserInvitation.objects.filter(
                        target_id=id,
                        invited_role="team_admin",
                        status=UserInvitation.STATUS_PENDING,
                    ).update(status=UserInvitation.STATUS_CANCELLED)

                # remove the previous admin only (preserve other team members)
                if old_admin_id and old_admin_id != new_admin_id:
                    removal_check = can_remove_from_group(old_admin_id, id, current_user_id)
                    if not removal_check["allowed"]:
                        return JsonResponse(
                            {"error": f"Cannot reassign team admin: {removal_check['reason']}"}, status=403
                        )
                    admin.group_user_remove(user_id=old_admin_id, group_id=id)
                    _drop_mirrored_membership(id, old_admin_id)
                    try:
                        admin.update_user(old_admin_id, {"enabled": False})
                    except Exception:
                        pass

                # add, enable and grant the team_admin realm role to the new admin
                admin.group_user_add(user_id=new_admin_id, group_id=id)
                try:
                    admin.update_user(new_admin_id, {"enabled": True})
                except Exception:
                    pass
                try:
                    team_admin_realm_role = admin.get_realm_role("team_admin")
                    admin.assign_realm_roles(new_admin_id, roles=[team_admin_realm_role])
                except Exception:
                    pass

                # persist the team_admin attribute (display metadata)
                group_details = admin.get_group(id)
                if "attributes" not in group_details:
                    group_details["attributes"] = {}
                group_details["attributes"]["team_admin"] = [
                    f"{new_admin_user['firstName']} {new_admin_user['lastName']}",
                    new_admin_user["username"],
                    new_admin_user["email"],
                    new_admin_user["id"],
                ]
                admin.update_group(group_id=id, payload=group_details)
                _mirror_team(admin, id)

                # One row for the replacement, written once it has gone through. Ids only, no names or e-mails.
                if old_admin_id and old_admin_id != new_admin_id:
                    audit_logger.log_event(
                        event_type="TEAM_ADMIN_REPLACED",
                        resource_type="team",
                        resource_id=id,
                        request=request,
                        metadata={
                            "team_id": str(id),
                            "previous_admin_id": str(old_admin_id),
                            "new_admin_id": str(new_admin_id),
                        },
                    )

            updated_group = admin.get_group(id)
            return JsonResponse({"updated_group": updated_group}, status=200)

        except Exception as e:
            return JsonResponse({"error": str(e)}, status=500)


class TeamMemberManagement(APIView):
    """Look up a team and its members by id."""

    permission_classes = [DenySuperAdmin]
    keycloak_scopes = {"GET": "user:read"}

    @swagger_auto_schema(
        operation_summary="Get a team and its members",
        operation_description="Returns the given team and its members, each with their realm roles.",
        tags=["Teams"],
        responses={
            200: openapi.Response(description="Team and its members"),
            500: "Internal server error",
        },
    )
    @object_access_required(may_view_team)
    def get(self, request, id):
        try:
            admin = get_keycloak_admin()

            team = admin.get_group(id)
            allowed_role_names = {role.value for role in UserRole}
            members = admin.get_group_members(id)

            members_with_roles = []
            for member in members:
                user_id = member["id"]
                realm_roles = admin.get_realm_roles_of_user(user_id)

                filtered_roles = [{"name": role["name"]} for role in realm_roles if role["name"] in allowed_role_names]

                member_info = {**member, "realm_roles": filtered_roles}
                members_with_roles.append(member_info)

            return Response(
                {
                    "team": team,
                    "members": members_with_roles,
                    "organization_admin": _parent_organization_admin(admin, team),
                }
            )

        except Exception as e:
            return JsonResponse(
                {"error": f"internal server error while retreiving users with realm roles, {e}"}, status=500
            )


class TeamUsers(APIView):
    # NOTE: see TeamsView — team:read is also granted via "Organization Management"
    # (super_admin_policy only), so DenySuperAdmin is still required here.
    permission_classes = [DenySuperAdmin]
    keycloak_scopes = {
        "GET": "team:read",  # get free team admins
    }

    @swagger_auto_schema(
        operation_summary="List available team admin candidates",
        operation_description="Returns all users with the `team_admin` role who are not yet assigned to any team.",
        tags=["Teams"],
        responses={200: openapi.Response(description="List of eligible team admins")},
    )
    def get(self, request):
        try:
            admin = get_keycloak_admin()
            users = admin.get_users()
            free_team_admins = []
            all_team_admins_ids = {admin_user["id"] for admin_user in get_all_teams_admins()}
            for user in users:
                user_id = user["id"]
                realm_roles = admin.get_realm_roles_of_user(user_id)
                roles = {role["name"] for role in realm_roles}
                if UserRole.TEAM_ADMIN.value in roles and user_id not in all_team_admins_ids:
                    free_team_admins.append(user)
            return JsonResponse({"users": free_team_admins})
        except Exception as e:
            return JsonResponse(
                {"error": f"error when listing users with organization, super admin and team admin roles/ {e}"},
                status=500,
            )


class CurrentUserTeamsView(APIView):
    # super_admin_policy only => so DenySuperAdmin is still required here.
    permission_classes = [DenySuperAdmin]
    # Subject-bound: this only ever returns the caller's own memberships, so
    # it only needs the self-service scope every authenticated role holds —
    # not the administrative "team:read" scope, which standard_user and
    # team_admin are never granted (SPEED-821).
    keycloak_scopes = {
        "GET": "user:read",
    }

    @swagger_auto_schema(
        operation_summary="Get current user's teams",
        operation_description="Returns all Keycloak groups (teams) the current user is a member of.",
        tags=["Teams"],
        responses={200: openapi.Response(description="List of teams")},
    )
    def get(self, request):
        """
        Retrieve the list of teams that the current user is a part of
        """
        current_user_id = retrieve_current_user_id(request)
        if not current_user_id:
            return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)

        try:
            user_teams = get_current_user_teams(current_user_id)
            return Response({"teams": user_teams}, status=status.HTTP_200_OK)

        except Exception as e:
            return Response({"error": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


TEAM_MEMBER_UNKNOWN_USER = "unknown_user"
TEAM_MEMBER_DISABLED = "disabled_account"
TEAM_MEMBER_NOT_A_STANDARD_USER = "not_a_standard_user"
TEAM_MEMBER_ALREADY_IN_A_TEAM = "already_in_a_team"
TEAM_MEMBER_OTHER_ORGANIZATION = "other_organization"
TEAM_MEMBER_RECORDED_TEAM_ADMIN = "recorded_team_admin"
TEAM_MEMBER_ADD_FAILED = "keycloak_add_failed"

# A standard user holds standard_user and no administrative role next to it.
ADMIN_ROLES = frozenset(role.value for role in UserRole if role is not UserRole.STANDARD_USER)


def _organization_of(path):
    """The organization a group path sits under: its top-level segment.

    ``/organization`` and ``/organization/team`` both give ``organization``. The
    Governance Group is a top-level group that is not an organization, so it
    gives ``None``, like a missing path.
    """
    parts = str(path or "").split("/")
    if len(parts) < 2 or not parts[1] or parts[1] == GOVERNANCE_GROUP:
        return None
    return parts[1]


def _sibling_teams(admin, team):
    """The teams of the team's organization, the team itself included."""
    if team.get("parentId"):
        return admin.get_group(team["parentId"]).get("subGroups") or []
    organization = _organization_of(team.get("path"))
    parent = admin.get_group_by_path(f"/{organization}") if organization else None
    return admin.get_group_children(parent["id"]) if parent else []


def _team_organization(admin, team_id):
    """The organization the team sits under, read from Keycloak.

    Raises when it cannot be told, so callers fail closed rather than letting
    anyone in because the team's organization is unknown.
    """
    organization = _organization_of(admin.get_group(team_id).get("path"))
    if organization is None:
        raise ValueError(f"team {team_id} sits under no organization")
    return organization


def _may_become_team_admin_in(admin, user_id, organization, user):
    """Whether this person may be made admin of a team of ``organization``.

    The appointment adds the person to the team, enables the account and
    grants the ``team_admin`` realm role, so it has to stay inside the
    organization whose team it is. The route guard proves the caller
    administers that organization; it says nothing about the person named in
    the body, so an organization admin could otherwise pick any user of
    another tenant, including an archived one, re-enable them and hand them a
    role that reaches their own tenant's teams and accounts.

    Someone already in this organization qualifies, and so does an enabled
    account in no organization yet (a team admin who has not been placed).
    Anyone in another organization, directly or through one of its teams,
    does not. Nor does a disabled account outside this organization: a
    replaced team admin is taken out of the team and disabled, and so belongs
    to no group at all, which must not make them fair game for every tenant's
    admin. ``user`` is the person's Keycloak representation the caller already
    read. A team that sits under no organization fails closed.
    """
    if organization is None:
        return False
    organizations = {_organization_of(group.get("path")) for group in admin.get_user_groups(user_id=user_id)} - {None}
    if organizations - {organization}:
        return False
    if organization in organizations:
        return True
    return user.get("enabled") is True


TEAM_ADMIN_OTHER_ORGANIZATION_ERROR = "the team admin must belong to this team's organization"


class _RecordedTeamAdmins:
    """The user ids recorded as ``team_admin`` on any team, read on first use.

    Reading them takes one lookup per team, so a request that refuses everyone
    on cheaper grounds never pays for it, and one request pays at most once.
    """

    def __init__(self, admin):
        self._admin = admin
        self._ids = None

    def __contains__(self, user_id):
        if self._ids is None:
            recorded = (get_recorded_team_admin_id(self._admin.get_group(team["id"])) for team in get_all_teams())
            self._ids = {admin_id for admin_id in recorded if admin_id}
        return user_id in self._ids


def _team_member_refusal(admin, user_id, recorded_team_admins, organization=None, user=None):
    """Why this person may not be added to a team, or ``None`` when they may.

    A team member is an enabled standard user, with no administrative role, who
    is in no other team and in no other organization than the team's own. The
    picker (``AddTeamMembers.post``) offers only people this accepts, and the add
    (``AddTeamMembers.put``) asks the same question again, because the add
    takes ids from the request body and the picker never sees them (SPEED-1473).
    Team membership is authority: a team admin gives and removes
    ``dataspace_user`` for their own team's members, so another team's admin
    pulled into the team would put that admin's role in the wrong hands.

    ``organization`` is the team's organization (see ``_team_organization``);
    without one, the organization rule cannot be applied. ``user`` is the
    person's Keycloak representation when the caller already has it, so the
    picker does not read each person again.

    The checks run cheapest first. A Keycloak failure raises, so callers fail
    closed rather than treating an unreadable person as eligible.
    """
    try:
        if user is None:
            user = admin.get_user(user_id)
        if user.get("enabled") is not True:
            return TEAM_MEMBER_DISABLED
        role_names = {role["name"] for role in admin.get_realm_roles_of_user(user_id)}
    except KeycloakGetError as error:
        if error.response_code == status.HTTP_404_NOT_FOUND:
            return TEAM_MEMBER_UNKNOWN_USER
        raise

    if UserRole.STANDARD_USER.value not in role_names or role_names & ADMIN_ROLES:
        return TEAM_MEMBER_NOT_A_STANDARD_USER

    groups = admin.get_user_groups(user_id=user_id)
    if any(group.get("path", "").count("/") > 1 for group in groups):
        return TEAM_MEMBER_ALREADY_IN_A_TEAM

    if organization is not None and {_organization_of(group.get("path")) for group in groups} - {None, organization}:
        return TEAM_MEMBER_OTHER_ORGANIZATION

    if user_id in recorded_team_admins:
        return TEAM_MEMBER_RECORDED_TEAM_ADMIN

    return None


def _undo_team_adds(admin, team_id, user_ids):
    """Take people a failed request already added out of the team again.

    Best effort, last added first: one removal that fails is logged and does not
    stop the others. Returns the ids Keycloak still holds in the team.
    """
    still_in_the_team = []
    for user_id in reversed(user_ids):
        try:
            admin.group_user_remove(user_id=user_id, group_id=team_id)
        except Exception:
            logger.exception("team add rollback FAILED: team=%s target=%s is still in the team", team_id, user_id)
            still_in_the_team.append(user_id)
    return still_in_the_team[::-1]


class AddTeamMembers(APIView):
    permission_classes = [DenySuperAdmin]
    keycloak_scopes = {
        "POST": "user:read",
        "PUT": "user:add",
    }

    @swagger_auto_schema(
        operation_summary="Search users available to add to a team",
        operation_description=(
            "Returns the enabled standard users, with no administrative role and in no team, whom the add request "
            "accepts for the team named in `team_id`: people of the team's own organization, or of none yet. The "
            "caller must administer that team. Supports an optional `search` to filter by username or email."
        ),
        tags=["Teams"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["team_id"],
            properties={
                "search": openapi.Schema(type=openapi.TYPE_STRING, description="Filter by username or email"),
                "team_id": openapi.Schema(
                    type=openapi.TYPE_STRING, description="The team the people are for; the caller must administer it"
                ),
            },
        ),
        responses={
            200: openapi.Response(description="List of available users"),
            400: "No `team_id`",
            403: "The caller does not administer the team in `team_id`",
        },
    )
    def post(self, request):
        try:
            search_query = request.data.get("search", "").strip().lower()
            team_id = request.data.get("team_id")
            # Without a team there is no organization to scope the list to, and
            # the scope every signed-in user holds would list the whole realm.
            if not team_id:
                return JsonResponse({"error": "team_id is required"}, status=400)
            try:
                allowed = may_administer_team(request)
            except Exception:
                logger.exception("Object authorization check failed for the team member picker; denying")
                allowed = False
            if allowed is not True:
                return Response({"error": "Unauthorized"}, status=status.HTTP_403_FORBIDDEN)
            valid_users = []
            keycloak_admin = get_keycloak_admin()
            organization = _team_organization(keycloak_admin, team_id)
            users = keycloak_admin.get_users()
            recorded_team_admins = _RecordedTeamAdmins(keycloak_admin)
            for user in users:
                if _team_member_refusal(keycloak_admin, user["id"], recorded_team_admins, organization, user):
                    continue

                username = user.get("username", "").lower()
                email = user.get("email", "").lower()

                if search_query:
                    if search_query in username or search_query in email:
                        valid_users.append(user)
                else:
                    valid_users.append(user)

            return JsonResponse({"users": valid_users})
        except Exception as e:
            return JsonResponse({"error": f"{e}"}, status=500)

    @swagger_auto_schema(
        operation_summary="Add members to a team",
        operation_description=(
            "Adds a list of users to the specified Keycloak team group. Only enabled standard users, with no "
            "administrative role, who are in no team and in no other organization than the team's can be added, the "
            "same people the search endpoint lists for that team. If any user id does not qualify, nobody is added "
            "and each refusal is audited. If Keycloak fails while adding, the users already added are removed again "
            "and the failure is audited."
        ),
        tags=["Teams"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["user_ids", "team_id"],
            properties={
                "user_ids": openapi.Schema(type=openapi.TYPE_ARRAY, items=openapi.Schema(type=openapi.TYPE_STRING)),
                "team_id": openapi.Schema(type=openapi.TYPE_STRING),
            },
        ),
        responses={
            200: "Users added to team",
            400: "A user id is unknown, is not an enabled standard user, is already in a team, belongs to another organization or administers a team; nobody was added",
            503: "Keycloak failed while adding; the users already added were removed again (the answer names any that could not be)",
            500: "Internal server error",
        },
    )
    @object_access_required(may_administer_team)
    def put(self, request):
        keycloak_admin = get_keycloak_admin()
        try:
            user_ids = request.data.get("user_ids", [])
            team_id = request.data.get("team_id", "")

            if not isinstance(user_ids, list) or not all(isinstance(user_id, str) and user_id for user_id in user_ids):
                return JsonResponse({"error": "user_ids must be a list of user ids"}, status=400)

            # Everyone is checked before anyone is added, so a refused request
            # changes nothing. The reason goes to the audit log only: the
            # answer is the same for every refusal, so it cannot be used to
            # find out which ids are admins or already placed.
            user_ids = list(dict.fromkeys(user_ids))
            organization = _team_organization(keycloak_admin, team_id) if user_ids else None
            recorded_team_admins = _RecordedTeamAdmins(keycloak_admin)
            refused = {}
            for user_id in user_ids:
                reason = _team_member_refusal(keycloak_admin, user_id, recorded_team_admins, organization)
                if reason:
                    refused[user_id] = reason

            if refused:
                actor_id = retrieve_current_user_id(request)
                for user_id, reason in refused.items():
                    logger.warning(
                        "team add DENIED: actor=%s team=%s target=%s reason=%s", actor_id, team_id, user_id, reason
                    )
                    audit_logger.log_event(
                        event_type="TEAM_MEMBER_ADD_DENIED",
                        resource_type="team",
                        resource_id=team_id,
                        request=request,
                        metadata={"team_id": str(team_id), "target_user_id": user_id, "reason": reason},
                    )
                return JsonResponse(
                    {
                        "error": "only standard users who are in no team and in no other organization can be added",
                        "user_ids": list(refused),
                    },
                    status=400,
                )

            # The checks cannot make the writes all-or-nothing: Keycloak can still
            # fail on the second add. Take the first one out again then, as far as
            # Keycloak lets us, and answer with a fixed error that says only
            # whether anyone is left in the team; the cause goes to the log and
            # the audit log.
            added = []
            try:
                for user_id in user_ids:
                    keycloak_admin.group_user_add(user_id=user_id, group_id=team_id)
                    added.append(user_id)
            except Exception:
                actor_id = retrieve_current_user_id(request)
                logger.exception(
                    "team add FAILED: actor=%s team=%s target=%s; removing the %s already added",
                    actor_id,
                    team_id,
                    user_id,
                    len(added),
                )
                still_in_the_team = _undo_team_adds(keycloak_admin, team_id, added)
                audit_logger.log_event(
                    event_type="TEAM_MEMBER_ADD_DENIED",
                    resource_type="team",
                    resource_id=team_id,
                    request=request,
                    metadata={
                        "team_id": str(team_id),
                        "target_user_id": user_id,
                        "reason": TEAM_MEMBER_ADD_FAILED,
                        "removed_again": [added_id for added_id in added if added_id not in still_in_the_team],
                        "still_in_the_team": still_in_the_team,
                    },
                )
                if still_in_the_team:
                    return JsonResponse(
                        {
                            "error": "the members could not be added to the team and some already added could not "
                            "be removed again",
                            "user_ids": still_in_the_team,
                        },
                        status=503,
                    )
                return JsonResponse(
                    {"error": "the members could not be added to the team; nobody was added"}, status=503
                )
            finally:
                # Whoever is still a member in Keycloak, after the undo or without a failure, is mirrored.
                if user_ids and team_id:
                    _mirror_team(keycloak_admin, team_id)

            # Every add went through (a failed one returned above), so each member gets one row.
            for user_id in user_ids:
                audit_logger.log_event(
                    event_type="TEAM_MEMBER_ADDED",
                    resource_type="team",
                    resource_id=team_id,
                    request=request,
                    metadata={"team_id": str(team_id), "target_user_id": user_id},
                )

            return JsonResponse({"success": "users added to the team"}, status=200)
        except Exception as e:
            return JsonResponse({"error": f"{e}"}, status=500)

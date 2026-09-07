from enum import Enum

from django.http import JsonResponse
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from invitations.models import UserInvitation
from utils.audit_logger import audit_logger
from utils.decorators import DenySuperAdmin, object_access_required
from utils.keycloak_auth import (
    get_all_teams_admins,
    get_current_user,
    get_current_user_organizations,
    get_current_user_teams,
    get_keycloak_admin,
    get_recorded_organization_admin_id,
    retrieve_current_user_id,
)
from utils.policy_team_manager import can_remove_from_group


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

    recorded_admin = (group.get("attributes") or {}).get("team_admin") or []
    if len(recorded_admin) >= 4 and recorded_admin[3] == actor_id:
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
        def list_subgroups(group_id):
            """recursively list all subgroups of a given group"""
            group = keycloak_admin.get_group(group_id)
            subgroups = []

            def traverse_subgroups(current_group):
                if "subGroups" in current_group and current_group["subGroups"]:
                    for subgroup in current_group["subGroups"]:
                        subgroups.append(subgroup)
                        traverse_subgroups(subgroup)

            traverse_subgroups(group)
            return subgroups

        if id is None:
            try:
                keycloak_admin = get_keycloak_admin()
                user_id = retrieve_current_user_id(request)
                user_groups = keycloak_admin.get_user_groups(user_id=user_id)
                user = keycloak_admin.get_user(user_id)

                most_parent_group = None
                for group in user_groups:
                    if "path" in group and group["path"].count("/") == 1:  # organization group
                        most_parent_group = group
                        break

                if not most_parent_group:
                    return JsonResponse({"error": "No organization group found for the user."}, status=404)

                subgroups = list_subgroups(most_parent_group["id"])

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
                    "organization_name": most_parent_group["name"],
                    "user": user_info,
                    "teams_count": len(subgroups),
                    "teams": subgroups,
                }
                return Response(data)

            except Exception as e:
                return JsonResponse({"error": str(e)}, status=500)

        else:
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

            new_group_id = admin.create_group(payload={"name": team_name}, parent=organization["id"])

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

            admin.delete_group(id)

            return JsonResponse({"success": "team deleted succesffuly"}, status=200)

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

            new_team_name = request.data.get("new_team_name")
            new_admin_id = request.data.get("new_admin_id") or None

            if not new_team_name or len(new_team_name) < 3:
                return JsonResponse({"error": "new team name not given or too short"}, status=400)

            admin = get_keycloak_admin()

            try:
                group = admin.get_group(id)
            except Exception:
                return JsonResponse({"error": "team not found"}, status=404)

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

            # rename the team
            try:
                admin.update_group(group_id=id, payload={"name": new_team_name})
            except Exception as e:
                msg = str(e)
                if "already exists" in msg or "Sibling group named" in msg or "409" in msg:
                    return JsonResponse({"error": "team name already exists"}, status=400)
                raise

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

            updated_group = admin.get_group(id)
            return JsonResponse({"updated_group": updated_group}, status=200)

        except Exception as e:
            return JsonResponse({"error": str(e)}, status=500)


class UserRole(Enum):
    SUPER_ADMIN = "super_admin"
    ORGANIZATION_ADMIN = "organization_admin"
    TEAM_ADMIN = "team_admin"
    STANDARD_USER = "standard_user"


# What a team administrator may hand out when creating a member. The endpoint is
# reached by administering one team, so anything above team level would let the
# caller create an account more powerful than their own.
GRANTABLE_TEAM_ROLES = frozenset(
    {
        UserRole.TEAM_ADMIN.value,
        UserRole.STANDARD_USER.value,
    }
)


class TeamMemberManagement(APIView):
    permission_classes = [DenySuperAdmin]
    keycloak_scopes = {"GET": "user:read", "POST": "user:add", "DELETE": "users:delete"}

    @swagger_auto_schema(
        operation_summary="Get team members",
        operation_description="Returns all members of a specific team with their roles, or lists all team groups.",
        tags=["Teams"],
        responses={
            200: openapi.Response(description="Team members or team list"),
            500: "Internal server error",
        },
    )
    def get(self, request, id=None):
        try:
            admin = get_keycloak_admin()

            if id:
                team = admin.get_group(id)
                allowed_role_names = {role.value for role in UserRole}
                members = admin.get_group_members(id)

                members_with_roles = []
                for member in members:
                    user_id = member["id"]
                    realm_roles = admin.get_realm_roles_of_user(user_id)

                    filtered_roles = [
                        {"name": role["name"]} for role in realm_roles if role["name"] in allowed_role_names
                    ]

                    member_info = {**member, "realm_roles": filtered_roles}
                    members_with_roles.append(member_info)

                return Response({"team": team, "members": members_with_roles})

            else:
                user_id = retrieve_current_user_id(request)
                orgs = admin.get_groups()

                # Filter out the Governance Group as it's not a real organization
                organization_groups = [org for org in orgs if org.get("name") != "Governance Group"]

                teams_ids = []
                for org in organization_groups:
                    teams_ids.append(org["id"])

                all_teams = []
                for org in organization_groups:
                    if org.get("subGroups"):
                        for subgroup in org["subGroups"]:
                            all_teams.append(subgroup)

                true_team = None
                for team in all_teams:
                    team_admin = team.get("attributes", {}).get("team_admin", [])
                    if len(team_admin) > 3 and team_admin[3] == user_id:
                        true_team = team
                        break

                if true_team is None:
                    return Response({"error": "User is not a team admin"}, status=403)

                allowed_role_names = {role.value for role in UserRole}
                members = admin.get_group_members(true_team["id"])
                members_with_roles = []
                for member in members:
                    user_id = member["id"]
                    realm_roles = admin.get_realm_roles_of_user(user_id)
                    filtered_roles = [
                        {"name": role["name"]} for role in realm_roles if role["name"] in allowed_role_names
                    ]
                    member_info = {**member, "realm_roles": filtered_roles}
                    members_with_roles.append(member_info)

                return Response({"team": true_team, "members": members_with_roles})

        except Exception as e:
            return JsonResponse(
                {"error": f"internal server error while retreiving users with realm roles, {e}"}, status=500
            )

    @swagger_auto_schema(
        operation_summary="Add a user to a team",
        operation_description="Adds the specified user to the specified Keycloak group (team).",
        tags=["Teams"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["user_id"],
            properties={
                "user_id": openapi.Schema(type=openapi.TYPE_STRING),
            },
        ),
        responses={
            200: "User added to team",
            400: "User ID required",
            500: "Internal server error",
        },
    )
    @object_access_required(may_administer_team)
    def post(self, request, id):
        """completely create user with roles and realm roles and assign it to the current team (as a member)"""
        try:
            if not id:
                return JsonResponse({"error": "team id is required"}, status=400)

            required_fields = ["username", "firstName", "lastName", "email", "password", "realm_role"]
            if not all(field in request.data for field in required_fields):
                return JsonResponse({"error": "missing required fields"}, status=400)

            requested_role = request.data["realm_role"]
            if requested_role not in GRANTABLE_TEAM_ROLES:
                # The caller reached this endpoint by administering one team. A
                # role above team level is not theirs to hand out, and granting
                # it here was a way to mint an account more powerful than the
                # account doing the minting.
                return JsonResponse(
                    {"error": "realm_role is not grantable from a team"},
                    status=403,
                )

            admin = get_keycloak_admin()
            realm_roles = {role["name"]: role for role in admin.get_realm_roles()}

            role_to_assign = realm_roles.get(requested_role)
            if role_to_assign is None:
                # The realm does not carry the role. Refuse before creating
                # anything: the old order created the account first and then
                # skipped the assignment, leaving a roleless user behind and
                # still answering 200.
                return JsonResponse({"error": "realm_role does not exist in this realm"}, status=400)

            clients = {client["clientId"]: client["id"] for client in admin.get_clients()}
            client_roles = {  # noqa: F841
                cid: {role["name"]: role for role in admin.get_client_roles(client_id=cid)} for cid in clients.values()
            }

            user_id = admin.create_user(
                {
                    "username": request.data["username"],
                    "firstName": request.data["firstName"],
                    "lastName": request.data["lastName"],
                    "email": request.data["email"],
                    "enabled": True,
                    "credentials": [{"type": "password", "value": request.data["password"], "temporary": False}],
                }
            )

            admin.assign_realm_roles(user_id, [role_to_assign])

            admin.group_user_add(user_id, id)

            return JsonResponse({"user_id": id})
        except Exception as e:
            return JsonResponse({"error": f"internal server error while creating user, {e}"}, status=500)

    @swagger_auto_schema(
        operation_summary="Remove a user from a team",
        operation_description="Removes the specified user from a Keycloak team group. Respects policy team protection rules.",
        tags=["Teams"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["user_id"],
            properties={
                "user_id": openapi.Schema(type=openapi.TYPE_STRING),
            },
        ),
        responses={
            200: "User removed from team",
            400: "User ID required",
            403: "Removal not allowed",
            500: "Internal server error",
        },
    )
    @object_access_required(may_administer_team)
    def delete(self, request, team_id=None):
        try:
            keycloak_admin = get_keycloak_admin()

            user_id = request.data.get("user_id")

            if not user_id:
                return JsonResponse({"error": "user id is required"}, status=400)

            # Check if removal is allowed (policy team protection)
            current_user_id = retrieve_current_user_id(request)
            removal_check = can_remove_from_group(user_id, team_id, current_user_id)

            if not removal_check["allowed"]:
                return JsonResponse({"error": removal_check["reason"]}, status=403)

            keycloak_admin.group_user_remove(user_id=user_id, group_id=team_id)

            return JsonResponse({"success": f"user {user_id} left the team"}, status=200)

        except Exception as e:
            return JsonResponse({"error": f"{str(e)}"}, status=500)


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


class AddTeamMembers(APIView):
    permission_classes = [DenySuperAdmin]
    keycloak_scopes = {
        "POST": "user:read",
        "PUT": "user:add",
    }

    @swagger_auto_schema(
        operation_summary="Search users available to add to a team",
        operation_description="Returns standard users not already in any team. Supports optional `search` query param to filter by username or email.",
        tags=["Teams"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            properties={"search": openapi.Schema(type=openapi.TYPE_STRING, description="Filter by username or email")},
        ),
        responses={200: openapi.Response(description="List of available users")},
    )
    def post(self, request):
        try:
            search_query = request.data.get("search", "").strip().lower()
            valid_users = []
            keycloak_admin = get_keycloak_admin()
            users = keycloak_admin.get_users()
            standard_users = []
            for user in users:
                id = user["id"]
                roles_per_user = keycloak_admin.get_realm_roles_of_user(id)
                role_names = [role["name"] for role in roles_per_user]
                if "standard_user" in role_names:
                    standard_users.append(user)
            users = standard_users
            for user in users:
                user_id = user["id"]
                groups = keycloak_admin.get_user_groups(user_id=user_id)

                if any(group.get("path", "").count("/") > 1 for group in groups):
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
        operation_description="Adds a list of users to the specified Keycloak team group.",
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
            500: "Internal server error",
        },
    )
    @object_access_required(may_administer_team)
    def put(self, request):
        keycloak_admin = get_keycloak_admin()
        try:
            user_ids = request.data.get("user_ids", [])
            team_id = request.data.get("team_id", "")

            for user_id in user_ids:
                keycloak_admin.group_user_add(user_id=user_id, group_id=team_id)

            return JsonResponse({"success": "users added to the team"}, status=200)
        except Exception as e:
            return JsonResponse({"error": f"{e}"}, status=500)

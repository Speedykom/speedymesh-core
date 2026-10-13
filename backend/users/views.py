import logging

from django.http import JsonResponse
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework.views import APIView

from core.roles import UserRole
from utils.keycloak_auth import get_keycloak_admin, retrieve_current_user_id

logger = logging.getLogger(__name__)


def _apply_search(users_list, search):
    """Filter a list of Keycloak user dicts by a case-insensitive match
    against email, full name, or username."""
    if not search:
        return users_list
    search_lower = search.lower()
    return [
        u
        for u in users_list
        if search_lower in u.get("email", "").lower()
        or search_lower in f"{u.get('firstName', '')} {u.get('lastName', '')}".strip().lower()
        or search_lower in u.get("username", "").lower()
    ]


def _build_user_org_team_map(keycloak_admin):
    """Build {user_id: {organization, team}} by fetching all groups once."""
    mapping = {}
    all_groups = keycloak_admin.get_groups()
    for org in all_groups:
        if org.get("name") == "Governance Group" or org["path"].count("/") != 1:
            continue
        org_info = {"id": org["id"], "name": org["name"]}
        for member in keycloak_admin.get_group_members(org["id"]):
            mapping[member["id"]] = {"organization": org_info, "team": None}
        for team in org.get("subGroups", []):
            team_info = {"id": team["id"], "name": team["name"]}
            for member in keycloak_admin.get_group_members(team["id"]):
                mapping[member["id"]] = {"organization": org_info, "team": team_info}
    return mapping


def _parse_role_filter(role, valid_roles):
    """Parse and validate a comma-separated role filter.

    An empty role means no role filter. If any requested role is invalid,
    treat the entire filter as invalid and return an empty list.
    """
    if not role:
        return []

    requested_roles = [value.strip() for value in role.split(",") if value.strip()]

    if not requested_roles or not all(value in valid_roles for value in requested_roles):
        return []

    return requested_roles


class UsersView(APIView):
    keycloak_scopes = {
        "GET": "user:read",
    }

    @swagger_auto_schema(
        operation_summary="List users",
        operation_description="Returns users visible to the current user. Super admins see all; organization admins see their org members. Supports `search` and `role` query params.",
        tags=["Users"],
        manual_parameters=[
            openapi.Parameter(
                "search",
                openapi.IN_QUERY,
                type=openapi.TYPE_STRING,
                description="Filter by username, email, or full name",
            ),
            openapi.Parameter("role", openapi.IN_QUERY, type=openapi.TYPE_STRING, description="Filter by realm role"),
        ],
        responses={200: openapi.Response(description="List of users")},
    )
    def get(self, request):
        search = request.GET.get("search")
        role = request.GET.get("role")
        filter_org = request.GET.get("org")
        filter_team = request.GET.get("team")

        try:
            keycloak_admin = get_keycloak_admin()
            users = keycloak_admin.get_users({})
            current_user_id = retrieve_current_user_id(request)

            valid_roles = [r.value for r in UserRole]
            requested_roles = _parse_role_filter(role, valid_roles)

            current_user_roles = keycloak_admin.get_realm_roles_of_user(current_user_id)
            super_admin_exists = any(r["name"] == UserRole.SUPER_ADMIN.value for r in current_user_roles)
            organization_admin_exists = any(r["name"] == UserRole.ORGANIZATION_ADMIN.value for r in current_user_roles)
            team_admin_exists = any(r["name"] == UserRole.TEAM_ADMIN.value for r in current_user_roles)

            # ── Super admin ────────────────────────────────────────────────
            if super_admin_exists:
                # Management list, not a directory — a super admin managing
                # other users has no reason to see/act on their own account here.
                users = [u for u in users if u["id"] != current_user_id]

                for user in users:
                    all_realm_roles = keycloak_admin.get_realm_roles_of_user(user["id"])
                    user["realm_role"] = [r["name"] for r in all_realm_roles if r["name"] in valid_roles]

                users = _apply_search(users, search)

                # Enrich with org/team
                org_team_map = _build_user_org_team_map(keycloak_admin)
                for user in users:
                    ctx = org_team_map.get(user["id"], {"organization": None, "team": None})
                    user["organization"] = ctx["organization"]
                    user["team"] = ctx["team"]

                if filter_org:
                    users = [u for u in users if u.get("organization") and u["organization"]["name"] == filter_org]

                if filter_team:
                    users = [u for u in users if u.get("team") and u["team"]["name"] == filter_team]

                # Facet counts must be calculated before applying the
                # selected role filter, otherwise every other role can show 0.
                role_counts = {
                    "all": len(users),
                    **{
                        role_name: sum(role_name in u.get("realm_role", []) for u in users) for role_name in valid_roles
                    },
                }

                if requested_roles:
                    users = [
                        u for u in users if any(role_name in u.get("realm_role", []) for role_name in requested_roles)
                    ]

                return JsonResponse(
                    {"users": users, "role_counts": role_counts},
                    status=200,
                )

            # ── Organization admin ─────────────────────────────────────────
            if organization_admin_exists:
                groups = keycloak_admin.get_user_groups(current_user_id)
                org_groups = [g for g in groups if g["path"].count("/") == 1 and g.get("name") != "Governance Group"]
                if not org_groups:
                    return JsonResponse({"users": []}, status=200)

                group_id = org_groups[0]["id"]
                organization = keycloak_admin.get_group(group_id)
                org_info = {"id": organization["id"], "name": organization["name"]}

                sub_groups = organization.get("subGroups", [])
                all_group_ids = [organization["id"]] + [sg["id"] for sg in sub_groups]

                members = []
                seen_ids = set()
                for gid in all_group_ids:
                    is_team = gid != organization["id"]
                    team_info = None
                    if is_team:
                        sg = next((s for s in sub_groups if s["id"] == gid), None)
                        if sg:
                            team_info = {"id": sg["id"], "name": sg["name"]}

                    for m in keycloak_admin.get_group_members(gid):
                        if m["id"] not in seen_ids:
                            seen_ids.add(m["id"])
                            all_roles = keycloak_admin.get_realm_roles_of_user(m["id"])
                            m["realm_role"] = [r["name"] for r in all_roles if r["name"] in valid_roles]
                            m["organization"] = org_info
                            m["team"] = team_info
                            members.append(m)

                # Organisation Admins only see Team Admins in their own organisation; a
                # requested role is ignored so a crafted URL cannot expose other tiers.
                filtered_users = [u for u in members if UserRole.TEAM_ADMIN.value in u.get("realm_role", [])]
                filtered_users = _apply_search(filtered_users, search)
                return JsonResponse({"users": filtered_users}, status=200)

            # ── Team admin ─────────────────────────────────────────────────
            if team_admin_exists:
                groups = keycloak_admin.get_user_groups(current_user_id)
                team_groups = [g for g in groups if g["path"].count("/") > 1]
                if not team_groups:
                    return JsonResponse({"users": []}, status=200)

                team_group = team_groups[0]
                org_name = team_group["path"].split("/")[1]
                members = keycloak_admin.get_group_members(team_group["id"])

                for m in members:
                    all_roles = keycloak_admin.get_realm_roles_of_user(m["id"])
                    m["realm_role"] = [r["name"] for r in all_roles if r["name"] in valid_roles]
                    m["organization"] = {"id": None, "name": org_name}
                    m["team"] = {
                        "id": team_group["id"],
                        "name": team_group["name"],
                    }

                # Team Admins only see Standard Users in their own team; a requested role is ignored.
                users = [m for m in members if UserRole.STANDARD_USER.value in m.get("realm_role", [])]
                users = _apply_search(users, search)
                return JsonResponse({"users": users}, status=200)

            return JsonResponse({"users": []}, status=200)

        except Exception as e:
            return JsonResponse({"error": f"{e}"}, status=500)

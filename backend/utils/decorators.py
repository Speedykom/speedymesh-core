from functools import wraps

import jwt
from rest_framework import status
from rest_framework.permissions import BasePermission
from rest_framework.response import Response

from utils.keycloak_auth import get_current_user_id, get_current_user_organizations, get_current_user_teams

SUPER_ADMIN_ROLE = "super_admin"


def _is_super_admin(request) -> bool:
    """
    return True if the authenticated user has the super_admin realm role.
    """
    current_user = getattr(request, "current_user", None)
    if current_user is not None:
        return SUPER_ADMIN_ROLE in current_user.get("roles", [])

    try:
        auth_header = request.META.get("HTTP_AUTHORIZATION", "")
        parts = auth_header.split()
        if len(parts) != 2 or parts[0].lower() != "bearer":
            return False
        decoded = jwt.decode(parts[1], options={"verify_signature": False})
        realm_roles = decoded.get("realm_access", {}).get("roles", [])
        return SUPER_ADMIN_ROLE in realm_roles
    except Exception:
        return False


class DenySuperAdmin(BasePermission):
    """
    denies access to users with the super_admin realm role.
    """
    message = "Super admin users are not authorized to access this resource."

    def has_permission(self, request, view):
        return not _is_super_admin(request)


def team_org_membership_required(func):
    """
    Decorator to check if user is assigned to a team or an organization.

    This decorator checks if the user has at least one team or organization membership.
    If the user doesn't have any team/org membership, access is denied.
    """

    @wraps(func)
    def wrapper(self, request, *args, **kwargs):
        try:
            # Get current user ID from the request
            current_user_id = get_current_user_id(request)
            if not current_user_id:
                return Response({"error": "Could not determine current user"}, status=status.HTTP_401_UNAUTHORIZED)

            # Get user's organization and team memberships
            organizations = get_current_user_organizations(current_user_id)
            teams = get_current_user_teams(current_user_id)

            # If user has no teams and no organization, deny access
            if not teams and not organizations:
                return Response(
                    {"error": "Access denied: User not assigned to any organization or team!"},
                    status=status.HTTP_403_FORBIDDEN,
                )

            # User has at least one team/org, allow access
            return func(self, request, *args, **kwargs)

        except Exception as e:
            # Log the error for debugging
            print(f"Error in team_org_membership_required decorator: {str(e)}")
            return Response(
                {"error": "An error occurred while verifying team/organization membership"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    return wrapper

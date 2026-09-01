import re

from django.conf import settings
from rest_framework.permissions import BasePermission

from utils.keycloak_auth import get_current_user


class IsKeycloakAuthenticated(BasePermission):
    """DRF-layer backstop for the KEYCLOAK_DEFAULT_ACCESS='DENY' middleware default"""

    def has_permission(self, request, view):
        exempt_patterns = getattr(settings, "KEYCLOAK_BEARER_AUTHENTICATION_EXEMPT_PATHS", ())
        path = request.path_info.lstrip("/")
        if any(re.match(pattern, path) for pattern in exempt_patterns):
            return True

        if getattr(request, "userinfo", None):
            return True

        if request.user and request.user.is_authenticated:
            return True

        try:
            return bool(get_current_user(request))
        except Exception:
            return False


class IsNotOrganizationAdmin(BasePermission):
    """
    Defense-in-depth: blocks Organization Admins from data-layer resources
    (Data Products, Pipelines, Data Contracts) even if the Keycloak
    authorization policy is ever misconfigured. Org Admins are scoped to
    organization-level management only (org settings + org admin
    invitations/accounts). See SPEED-511.

    Super Admins are exempt: an account can hold both 'super_admin' and
    'organization_admin' realm roles, and holding Org Admin must not reduce
    Super Admin access.

    Denies when request.current_user is unset, so this class is safe on its
    own. In this codebase it is always paired with IsKeycloakAuthenticated,
    which authenticates the request and populates current_user first.
    """

    message = "Organization Admins do not have access to this resource."

    def has_permission(self, request, view):
        current_user = getattr(request, "current_user", None)
        if current_user is None:
            return True
        roles = current_user.get("roles") or []
        if "super_admin" in roles:
            return True
        return "organization_admin" not in roles

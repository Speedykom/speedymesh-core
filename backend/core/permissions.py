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

    Fails closed (denies) when request.current_user is unset. IsKeycloakAuthenticated
    can return True without guaranteeing current_user was populated
    (e.g. via userinfo/session paths), and CurrentUserMiddleware sets current_user to
    None on any exception while building the context. Since this class exists specifically to
    catch cases where the primary Keycloak authorization policy might be misconfigured, an
    unresolved role must be treated as a denial, not as "not an Org Admin". Otherwise, it would let a
    request through with the uncertainty this guard is meant to close.
    """

    message = "Organization Admins do not have access to this resource."

    def has_permission(self, request, view):
        current_user = getattr(request, "current_user", None)
        if current_user is None:
            return False
        roles = current_user.get("roles") or []
        if "super_admin" in roles:
            return True
        return "organization_admin" not in roles


class IsNotOrganizationAdminUnlessTokenAuthenticated(IsNotOrganizationAdmin):
    """IsNotOrganizationAdmin for the endpoints the DataLens bridge also calls.

    The bridge authenticates with the portal-signed DataLens token in the
    body/header rather than with a browser session, so request.current_user is
    unset and the parent class — which fails closed on an unresolved role, on
    purpose (SPEED-511) — answered DRF's 403 before the view could look at the
    token at all (SPEED-1010 review).

    Only actions that verify their own credential may use this class, and they
    must re-check the token's user against the resource themselves. A request
    that does carry a signed-in user keeps the parent's org-admin exclusion, so
    the browser path is unchanged.
    """

    def has_permission(self, request, view):
        if getattr(request, "current_user", None) is None:
            return True
        return super().has_permission(request, view)

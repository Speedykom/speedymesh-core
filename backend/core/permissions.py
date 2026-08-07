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

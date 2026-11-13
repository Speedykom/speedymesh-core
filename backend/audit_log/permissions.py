from rest_framework import permissions

from audit_log.scoping import _caller_tier
from utils.keycloak_auth import get_current_user


class IsAuditLogReader(permissions.BasePermission):
    """Gate: does this caller hold any of the four recognized realm roles.

    Does not itself decide WHICH rows the caller may see — that's
    audit_log.scoping.scope_queryset_for_user, applied by each view. This
    class only rejects callers with no recognized role at all, fails closed
    on any lookup error.
    """

    def has_permission(self, request, view):
        try:
            user = get_current_user(request)
            if user is None:
                return False
            return _caller_tier(user) is not None
        except Exception:
            return False

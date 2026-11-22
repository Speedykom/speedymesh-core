"""Short-lived cache for the org and team membership that scoping reads.

Scoping resolves who belongs to the caller's org or team from Keycloak: one
call per team plus one per member list, on every list, export and stats
request. This keeps the result for a few seconds per caller instead.

Membership decides which rows a caller sees, so the window is deliberately
short: someone removed from an org can stay in an org admin's scope for up to
MEMBERSHIP_CACHE_SECONDS. There is no invalidation. This wraps the shared
helpers in utils.org_context rather than changing them, because the dashboard
and other apps call those and expect current data.
"""

from django.core.cache import cache

from utils.org_context import resolve_org_context, resolve_team_context

MEMBERSHIP_CACHE_SECONDS = 30


def _cached(kind, resolve, keycloak_admin, user_id):
    key = f"audit_log:{kind}:{user_id}"
    cached = cache.get(key)
    if cached is not None:
        return cached
    resolved = resolve(keycloak_admin, user_id)
    cache.set(key, resolved, MEMBERSHIP_CACHE_SECONDS)
    return resolved


def cached_org_context(keycloak_admin, user_id):
    """resolve_org_context, reused for MEMBERSHIP_CACHE_SECONDS per caller."""
    return _cached("org_context", resolve_org_context, keycloak_admin, user_id)


def cached_organization(keycloak_admin, user_id, org_id):
    """keycloak_admin.get_group(org_id), reused for MEMBERSHIP_CACHE_SECONDS per caller.

    The dataspace rows of an organization admin's scope need the organization's
    group to find its tenant. Keyed by caller and organization, like the other
    entries, so no caller reads another's.
    """
    key = f"audit_log:organization:{user_id}:{org_id}"
    cached = cache.get(key)
    if cached is not None:
        return cached
    organization = keycloak_admin.get_group(org_id)
    cache.set(key, organization, MEMBERSHIP_CACHE_SECONDS)
    return organization


def cached_team_context(keycloak_admin, user_id):
    """resolve_team_context, reused for MEMBERSHIP_CACHE_SECONDS per caller."""
    return _cached("team_context", resolve_team_context, keycloak_admin, user_id)

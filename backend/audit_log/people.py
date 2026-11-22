"""Names for the people an audit event or a statistic refers to.

An AuditLog row holds a user id. The page shows a name ("Lukas Weber invited
..."), and that lives in Keycloak. Names are kept per user for a few minutes,
and someone Keycloak does not know (a deleted account) is simply left out so
the caller can fall back to showing the id. So is someone with no first or last
name set: their email and username are never used as a name.
"""

import logging

from django.core.cache import cache

logger = logging.getLogger(__name__)

NAME_CACHE_SECONDS = 300
# A miss is kept much shorter so an outage, or an account created a moment
# ago, does not hide the name for minutes.
UNKNOWN_CACHE_SECONDS = 30


def _lookup(user_id, keycloak_admin):
    try:
        user = keycloak_admin.get_user(user_id) or {}
    except Exception:
        logger.debug("Audit trail: no Keycloak user for %s", user_id, exc_info=True)
        return ""
    # The name only. Falling back to the email or username could show an
    # approver from outside the viewer's team by their address, and many
    # realms use the email as the username.
    return " ".join(part for part in (user.get("firstName"), user.get("lastName")) if part)


def display_names(user_ids, keycloak_admin):
    """{user id as str: name} for the ids Keycloak knows."""
    names = {}
    for user_id in {str(user_id) for user_id in user_ids}:
        key = f"audit_log:name:{user_id}"
        name = cache.get(key)
        if name is None:
            name = _lookup(user_id, keycloak_admin)
            cache.set(key, name, NAME_CACHE_SECONDS if name else UNKNOWN_CACHE_SECONDS)
        if name:
            names[user_id] = name
    return names


# The roles a person can hold on the platform, highest first. The detail view
# shows the highest one they hold.
ROLE_TIERS = ("super_admin", "organization_admin", "team_admin", "standard_user")


def _profile_lookup(user_id, keycloak_admin):
    profile = {"role": None, "organization": None}
    try:
        roles = {role.get("name") for role in keycloak_admin.get_realm_roles_of_user(user_id) or []}
        profile["role"] = next((tier for tier in ROLE_TIERS if tier in roles), None)
    except Exception:
        logger.debug("Audit trail: no Keycloak roles for %s", user_id, exc_info=True)
    try:
        # A person's organization is their top-level group; a team is a
        # subgroup ("/Organization/Team"), so its path names the organization too.
        for group in keycloak_admin.get_user_groups(user_id) or []:
            parts = [part for part in group.get("path", "").split("/") if part]
            if parts:
                profile["organization"] = parts[0]
                break
    except Exception:
        logger.debug("Audit trail: no Keycloak groups for %s", user_id, exc_info=True)
    return profile


def actor_profile(user_id, keycloak_admin):
    """{"role": highest platform role or None, "organization": name or None} of
    the person who did an event, kept for a few minutes like their name."""
    key = f"audit_log:profile:{user_id}"
    profile = cache.get(key)
    if profile is None:
        profile = _profile_lookup(str(user_id), keycloak_admin)
        known = profile["role"] or profile["organization"]
        cache.set(key, profile, NAME_CACHE_SECONDS if known else UNKNOWN_CACHE_SECONDS)
    return profile

"""Search over the audit trail.

An AuditLog row holds the actor's id, not their name, and no organization, so
the people and organizations a search text names are looked up in Keycloak and
turned into user ids. Rows are scoped to the caller before this runs, so a
match can never reach outside what the caller may see.

Resource names are matched only in the metadata keys that EVENT_MESSAGE_PARAMS
(and, for older rows, LEGACY_EVENT_MESSAGE_PARAMS) let out with the list.
Searching the rest of the metadata would let a caller probe values the page
deliberately hides.
"""

import hashlib
import logging

from django.core.cache import cache
from django.db.models import Q

from audit_log.classification import CATEGORY_EVENT_TYPES
from audit_log.models import AuditLog
from audit_log.serializers import EVENT_MESSAGE_PARAMS, message_metadata_keys

logger = logging.getLogger(__name__)

SEARCH_CACHE_SECONDS = 30
MAX_PEOPLE_MATCHED = 25
# Expanding an organization costs a Keycloak call for it and one per team, so a
# short text such as "a" must not match hundreds of them.
MIN_ORGANIZATION_TEXT_LENGTH = 3
MAX_ORGANIZATIONS_MATCHED = 10
_KNOWN_EVENT_TYPES = frozenset(event_type for event_type, _ in AuditLog.EVENT_TYPES)


def _people_ids(text, keycloak_admin):
    try:
        people = keycloak_admin.get_users({"search": text, "max": MAX_PEOPLE_MATCHED}) or []
    except Exception:
        logger.warning("Audit search: Keycloak user lookup failed", exc_info=True)
        return set()
    return {str(person["id"]) for person in people}


def _organization_member_ids(text, keycloak_admin):
    """Everyone in the first few organizations, by name, whose name contains
    `text`, teams included. Text shorter than MIN_ORGANIZATION_TEXT_LENGTH
    matches no organization."""
    needle = text.lower()
    member_ids = set()
    if len(needle) < MIN_ORGANIZATION_TEXT_LENGTH:
        return member_ids
    try:
        groups = keycloak_admin.get_groups({"search": text}) or []
        organizations = sorted(
            (
                group
                for group in groups
                if group.get("path", "").count("/") == 1 and needle in group.get("name", "").lower()
            ),
            key=lambda group: (group.get("name", "").lower(), str(group.get("id", ""))),
        )[:MAX_ORGANIZATIONS_MATCHED]
        for organization in organizations:
            group_ids = [organization["id"]]
            group_ids += [team["id"] for team in keycloak_admin.get_group(organization["id"]).get("subGroups", [])]
            for group_id in group_ids:
                member_ids.update(str(member["id"]) for member in keycloak_admin.get_group_members(group_id) or [])
    except Exception:
        logger.warning("Audit search: Keycloak organization lookup failed", exc_info=True)
    return member_ids


def _matching_user_ids(text, keycloak_admin):
    """Ids of the people and organization members `text` names, kept for a few
    seconds. They are only ids, narrowed afterwards by the caller's scope, so
    callers can share an entry."""
    key = "audit_log:search:" + hashlib.sha1(text.lower().encode("utf-8")).hexdigest()
    cached = cache.get(key)
    if cached is not None:
        return cached
    found = sorted(_people_ids(text, keycloak_admin) | _organization_member_ids(text, keycloak_admin))
    cache.set(key, found, SEARCH_CACHE_SECONDS)
    return found


def people_named(text, keycloak_admin):
    """Ids of the people `text` names, by their name or their organization's, for
    another feed's search. Narrow them by that feed's own scope."""
    return _matching_user_ids(text, keycloak_admin)


def search_audit_logs(queryset, text, keycloak_admin, event_types=(), categories=()):
    """Narrow `queryset` to the rows `text` matches by event, actor, resource or organization.

    `event_types` and `categories` are the ones whose words on the page (an
    event's title, a category's name) contain the text. Those words are
    translated in the browser, so the page names them; without them "data
    product" or "published" found nothing, as only the codes are stored. Codes
    the backend does not know are ignored.
    """
    text = (text or "").strip()
    if not text:
        return queryset

    match = Q(event_type__icontains=text) | Q(resource_type__icontains=text) | Q(user_id__icontains=text)
    named_types = {event_type for event_type in event_types if event_type in _KNOWN_EVENT_TYPES}
    for category in categories:
        named_types |= CATEGORY_EVENT_TYPES.get(category, frozenset())
    if named_types:
        match |= Q(event_type__in=named_types)
    for event_type in EVENT_MESSAGE_PARAMS:
        for metadata_key in message_metadata_keys(event_type):
            match |= Q(event_type=event_type, **{f"metadata__{metadata_key}__icontains": text})

    user_ids = _matching_user_ids(text, keycloak_admin)
    if user_ids:
        match |= Q(user_id__in=user_ids)
    return queryset.filter(match)


def search_from_request(queryset, query_params, keycloak_admin):
    """search_audit_logs with what a list, stats or export request asks for."""
    return search_audit_logs(
        queryset,
        query_params.get("search"),
        keycloak_admin,
        event_types=query_params.getlist("search_event_type"),
        categories=query_params.getlist("search_category"),
    )

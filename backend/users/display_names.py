import uuid

from .models import User


def display_names(user_ids):
    """The display name of each of ``user_ids`` that has a ``User`` row, in one query.

    A display name is the user's first and last name, or their username when
    Keycloak has no name for them. It is for showing only: anything that
    decides who someone is compares user ids, never names (ADR 2026-09-24 §4).

    The result is keyed by the ids exactly as given. An id with no row (not
    synced yet, or removed from Keycloak), a blank one or one that is not a
    UUID is left out, so the caller decides how to show an unknown user.

    Names are personal data: do not log them.
    """
    wanted = {}
    for user_id in user_ids:
        try:
            wanted[user_id] = uuid.UUID(str(user_id))
        except (TypeError, ValueError):
            continue
    if not wanted:
        return {}

    names = {}
    for pk, username, first_name, last_name in User.objects.filter(pk__in=set(wanted.values())).values_list(
        "pk", "username", "first_name", "last_name"
    ):
        names[pk] = " ".join(part for part in (first_name.strip(), last_name.strip()) if part) or username
    return {user_id: names[pk] for user_id, pk in wanted.items() if names.get(pk)}

import re
import unicodedata

RESERVED_USERNAMES = frozenset({"datahub", "__datahub_system"})


def is_reserved_username(username: str) -> bool:
    """Compatibility-normalised, trimmed and case-folded, so lookalikes cannot slip past."""
    return unicodedata.normalize("NFKC", username).strip().casefold() in RESERVED_USERNAMES


_UUID_SHAPED = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.IGNORECASE)


def is_uuid_shaped_username(username: str) -> bool:
    """Whether the whole username has the shape of a user id.

    Keycloak resolves a requested token-exchange subject as a username before a
    user id, so a user named like somebody else's id would capture an exchange
    made with that id. Compatibility-normalised and trimmed, like the reserved
    check, so a full-width or padded lookalike cannot slip past.
    """
    return _UUID_SHAPED.fullmatch(unicodedata.normalize("NFKC", username).strip()) is not None

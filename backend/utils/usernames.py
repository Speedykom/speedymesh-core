import unicodedata

RESERVED_USERNAMES = frozenset({"datahub", "__datahub_system"})


def is_reserved_username(username: str) -> bool:
    """Compatibility-normalised, trimmed and case-folded, so lookalikes cannot slip past."""
    return unicodedata.normalize("NFKC", username).strip().casefold() in RESERVED_USERNAMES

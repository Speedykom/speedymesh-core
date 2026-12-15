"""Organization and team names are unique in any case."""

from typing import Iterable, Optional

from utils.keycloak_auth import GOVERNANCE_GROUP


def name_key(name) -> str:
    return str(name or "").strip().casefold()


def is_reserved_organization_name(name) -> bool:
    return name_key(name) == name_key(GOVERNANCE_GROUP)


def clashing_name(name, groups: Optional[Iterable[dict]], exclude_id=None) -> Optional[str]:
    """The name of another group with this name in any case, or None."""
    key = name_key(name)
    for group in groups or []:
        if exclude_id is not None and str(group.get("id")) == str(exclude_id):
            continue
        if name_key(group.get("name")) == key:
            return group.get("name")
    return None

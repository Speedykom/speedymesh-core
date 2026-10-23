"""The name of a data product's Superset consumer role, as Superset names it.

A copy of superset/config/auth/consumer_roles.py (the backend can't import
Superset's config): ``{product}_consumer``, shortened with a hash of the
product name when it would exceed Flask-AppBuilder's 64-character role name.
Both implementations must use the same role-name contract.
"""

import hashlib

CONSUMER_ROLE_SUFFIX = "_consumer"
ROLE_NAME_MAX = 64
HASH_LENGTH = 8


def consumer_role_name(product_name: str) -> str:
    """The Superset role of the users who may consume ``product_name``."""
    name = f"{product_name}{CONSUMER_ROLE_SUFFIX}"
    if len(name) <= ROLE_NAME_MAX:
        return name
    digest = hashlib.sha256(product_name.encode("utf-8")).hexdigest()[:HASH_LENGTH]
    keep = ROLE_NAME_MAX - len(CONSUMER_ROLE_SUFFIX) - 1 - HASH_LENGTH
    return f"{product_name[:keep]}_{digest}{CONSUMER_ROLE_SUFFIX}"

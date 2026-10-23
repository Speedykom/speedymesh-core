"""The name of a data product's Superset consumer role.

The role is ``{product}_consumer``. Flask-AppBuilder keeps role names in a
64-character column, and a product name may be up to 64 characters, so a
longer role name could never be created: a 57-character product's dataset
link failed with "Unable to grant dataset access" (production, 2026-10-23).
A name that doesn't fit keeps its first characters and gains a hash of the
whole product name, so it stays unique and still ends in ``_consumer``.
Names that fit are unchanged, so existing roles keep their names.

backend/utils/consumer_roles.py holds the same function for the backend;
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

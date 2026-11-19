"""Pipeline owners that have no row in the Keycloak user mirror."""

import logging
from collections import defaultdict

from django.db import connection

from users.models import User
from utils.keycloak_auth import get_keycloak_admin
from utils.keycloak_directory_sync import upsert_user

logger = logging.getLogger(__name__)


def owners_missing_from_the_mirror():
    """``{owner_id: [pipeline names]}`` for every pipeline whose owner is not in ``users_user``.

    Reads the ``owner_id`` column directly, so it works before and after it becomes a link."""
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT p.owner_id, p.name FROM pipeline_pipeline p "
            "LEFT JOIN users_user u ON u.id = p.owner_id WHERE u.id IS NULL ORDER BY p.owner_id, p.name"
        )
        rows = cursor.fetchall()
    missing = defaultdict(list)
    for owner_id, name in rows:
        missing[owner_id].append(name)
    return dict(missing)


def ensure_owner(user_id) -> bool:
    """Whether ``user_id`` has a ``User`` row, mirroring the account from Keycloak first if the
    directory sync has not caught up (an account created since its last run). A failure is
    logged and returns False, so the create view can refuse instead of hitting the foreign key."""
    if not user_id:
        return False
    try:
        if User.objects.filter(pk=user_id).exists():
            return True
        upsert_user(get_keycloak_admin().get_user(str(user_id)))
    except Exception as error:
        logger.warning("Could not mirror pipeline owner %s: %s", user_id, type(error).__name__)
        return False
    return User.objects.filter(pk=user_id).exists()

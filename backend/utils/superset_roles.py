"""Tell Superset when data product access changed.

Superset derives each user's data product roles from Keycloak. After the
backend grants or revokes access, it asks Superset to re-check the affected
users on their next request instead of waiting for a new Superset login.
Superset also re-checks on its own within a minute, so a failed call here only
delays the change; it never blocks or fails the access change itself.
"""

import logging
import os
import threading

import requests
from django.db import transaction

from utils.keycloak_auth import get_keycloak_admin, get_keycloak_openid

logger = logging.getLogger(__name__)

INVALIDATE_PATH = "/custom/consumer-roles/invalidate"
TIMEOUT = (3.05, 10)


def refresh_superset_roles(user_ids=(), everyone=False):
    """Once the current transaction commits, ask Superset to re-sync the roles
    of the given Keycloak user ids, or of every user when ``everyone`` is set
    (team grants and access type changes)."""
    user_ids = [str(user_id) for user_id in user_ids if user_id]
    if not everyone and not user_ids:
        return
    try:
        transaction.on_commit(
            lambda: threading.Thread(
                target=_send_invalidation,
                args=(user_ids, everyone),
                daemon=True,
            ).start()
        )
    except Exception:
        # the access change itself already succeeded; Superset's periodic re-check covers this
        logger.warning("Could not schedule the Superset role refresh", exc_info=True)


def _superset_root_url():
    # SUPERSET_BASE_URL points at the REST API (…/api/v1); the custom API sits at the root.
    base_url = (os.getenv("SUPERSET_BASE_URL") or "").rstrip("/")
    return base_url.removesuffix("/api/v1")


def _usernames(user_ids):
    keycloak_admin = get_keycloak_admin()
    return [keycloak_admin.get_user(user_id)["username"] for user_id in user_ids]


def _send_invalidation(user_ids, everyone):
    root_url = _superset_root_url()
    if not root_url:
        logger.debug("SUPERSET_BASE_URL is not set; skipping the Superset role refresh")
        return
    try:
        if everyone:
            body = {"all": True}
        else:
            try:
                body = {"usernames": _usernames(user_ids)}
            except Exception:
                # unknown names: re-check everyone rather than nobody
                logger.warning("Could not resolve usernames for the Superset role refresh", exc_info=True)
                body = {"all": True}
        token = get_keycloak_openid().token(grant_type="client_credentials")["access_token"]
        response = requests.post(
            f"{root_url}{INVALIDATE_PATH}",
            json=body,
            headers={"Authorization": f"Bearer {token}"},
            timeout=TIMEOUT,
        )
        response.raise_for_status()
        logger.info("Asked Superset to refresh data product roles scope=%s", "all" if "all" in body else "users")
    except Exception:
        logger.warning(
            "Superset role refresh failed; Superset will pick the change up on its next periodic re-check",
            exc_info=True,
        )

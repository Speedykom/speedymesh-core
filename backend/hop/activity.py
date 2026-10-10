import logging
import os
import threading
import time

import docker

from hop import manager
from utils.keycloak_auth import get_active_session_user_ids, get_user_id_by_username

logger = logging.getLogger(__name__)

SESSION_LOST_PREFIX = "hop_session_lost:"

HOP_INSTANCE_PREFIX = "hop_instance_of_"

_cleanup_started = False
_cleanup_lock = threading.Lock()


def get_inactivity_timeout() -> int:
    """Grace window (seconds) a container is kept after its owner's Keycloak
    session disappears, before the container is stopped and removed."""
    return int(os.getenv("HOP_INACTIVITY_TIMEOUT_SECONDS", "10"))


def get_poll_interval() -> int:
    """How often (seconds) the cleanup loop checks Keycloak sessions vs running
    containers. Lower = faster removal but more frequent Keycloak admin calls."""
    return int(os.getenv("HOP_CLEANUP_POLL_INTERVAL_SECONDS", "15"))


def _strip_hop_instance_prefix(hop_label: str) -> str:
    """Extract the username from a ``hop_instance_of_<username>`` label.

    Uses a fixed-prefix strip rather than ``split('_')[-1]`` so usernames that
    themselves contain underscores resolve correctly.
    """
    if hop_label.startswith(HOP_INSTANCE_PREFIX):
        return hop_label[len(HOP_INSTANCE_PREFIX) :]
    return hop_label


def _resolve_owner_user_id(container):
    """Best-effort resolution of the Keycloak user id owning a hop container.

    Prefers the explicit ``user_id`` label; falls back to deriving the username
    from the ``hop_instance`` label and looking the id up. Returns None when the
    owner cannot be determined (caller must then leave the container alone)."""
    user_id = container.labels.get("user_id")
    if user_id:
        return user_id

    hop_label = container.labels.get("hop_instance", "")
    if not hop_label:
        return None

    username = _strip_hop_instance_prefix(hop_label)
    if not username:
        return None
    return get_user_id_by_username(username)


def clear_hop_proxy_session(username):
    """Revoke an editor cookie without importing ``hop.views`` at startup.

    ``hop.views`` starts this reaper during its module initialization, so a
    module-level import in the other direction would be circular.  Cleanup
    runs later in its background thread, after the views module is ready.
    """
    from hop.views import clear_hop_proxy_session as clear_session

    clear_session(username)


def _run_cleanup(redis_client) -> None:
    while True:
        time.sleep(get_poll_interval())
        try:
            active_user_ids = get_active_session_user_ids()
            if active_user_ids is None:
                logger.warning("Hop cleanup session query failed; skipping cycle")
                continue

            grace = get_inactivity_timeout()
            now = time.time()

            client = manager.get_client()
            containers = manager.list_hop_containers(client, running_only=True)

            for container in containers:
                hop_label = container.labels.get("hop_instance", "")
                if not hop_label:
                    continue

                owner_id = _resolve_owner_user_id(container)
                if owner_id is None:
                    logger.warning("Hop cleanup could not resolve container owner; skipping")
                    continue

                key = SESSION_LOST_PREFIX + hop_label

                if owner_id in active_user_ids:
                    redis_client.delete(key)
                    continue

                # Owner has no active session: start or continue the grace timer.
                raw = redis_client.get(key)
                if raw is None:
                    redis_client.set(key, str(now), ex=grace * 2 + 120)
                    logger.info(f"[hop cleanup] {container.name} owner has no session; grace started ({grace}s)")
                    continue

                sessionless_for = now - float(raw)
                if sessionless_for >= grace:
                    logger.info(
                        f"[hop cleanup] removing {container.name} (sessionless {sessionless_for:.0f}s >= {grace}s)"
                    )
                    try:
                        # Revoke before releasing the slot.  The proxy cookie
                        # outlives the normal inactivity grace period, and a
                        # later allocation may reuse this port for another
                        # user.  Do not let a stale iframe reach that workspace.
                        username = _strip_hop_instance_prefix(hop_label)
                        if not username:
                            raise ValueError("Hop cleanup could not determine the workspace owner")
                        clear_hop_proxy_session(username)
                        manager.stop_container(container, remove=True)
                        redis_client.delete(key)
                        logger.info(f"[hop cleanup] removed container {container.name}")
                    except docker.errors.NotFound:
                        redis_client.delete(key)
                    except Exception:
                        logger.exception("Hop cleanup failed to remove container")
        except Exception:
            logger.exception("Hop cleanup cycle failed")


def cleanup_enabled() -> bool:
    """False only when HOP_INACTIVITY_CLEANUP_ENABLED says so. It may be disabled:
    importing hop.views starts the reaper, so without this every test process
    ran a thread that polled Keycloak every few seconds and, had a session
    query ever succeeded, would have listed and stopped real hop containers
    on the runner's Docker."""
    return os.getenv("HOP_INACTIVITY_CLEANUP_ENABLED", "true").strip().lower() not in ("0", "false", "no", "off")


def start_inactivity_cleanup(redis_client) -> None:
    global _cleanup_started
    if not cleanup_enabled():
        logger.info("[hop cleanup] disabled by HOP_INACTIVITY_CLEANUP_ENABLED")
        return
    with _cleanup_lock:
        if _cleanup_started:
            return
        _cleanup_started = True

    t = threading.Thread(target=_run_cleanup, args=(redis_client,), daemon=True, name="hop-inactivity-cleanup")
    t.start()
    logger.info(
        f"[hop cleanup] session-based cleanup thread started (poll={get_poll_interval()}s, grace={get_inactivity_timeout()}s)"
    )

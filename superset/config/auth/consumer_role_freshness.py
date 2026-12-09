"""When each user's data-product consumer roles were last synced from Keycloak.

A user's Superset roles are recomputed from Keycloak when their stamp is
missing or older than the current generation. The backend clears a user's
stamp (or bumps the generation for everyone) after an access change, so the
next request picks the change up without a new login.

Each process also keeps its own expiry per user, used while Redis is
unreachable, so roles are still re-checked at least every SYNC_TTL_SECONDS.
"""
import logging
import os
import time

import redis

logger = logging.getLogger(__name__)

# How long a successful sync is trusted when nothing invalidates it.
SYNC_TTL_SECONDS = 60
# A failed sync is retried after this delay instead of on every request.
RETRY_TTL_SECONDS = 15

_GENERATION_KEY = "speedymesh:consumer_roles:generation"
_STAMP_PREFIX = "speedymesh:consumer_roles:synced:"
_WARN_INTERVAL_SECONDS = 60

_client = None
_last_warning = 0.0
# username -> time.monotonic() deadline, consulted only when Redis is down
_local_expiry = {}


def _redis():
    global _client
    if _client is None:
        _client = redis.Redis(
            host=os.getenv("REDIS_HOST", "superset_cache"),
            port=int(os.getenv("REDIS_PORT", "6379")),
            # The same values cache.py checks at start; a missing one is a redis error, not a KeyError.
            username=os.getenv("REDIS_USERNAME") or None,
            password=os.getenv("REDIS_PASSWORD") or None,
            db=0,
            socket_timeout=2,
            socket_connect_timeout=2,
        )
    return _client


def _name(username):
    # Keycloak usernames are lowercase.
    return str(username).lower()


def _stamp_key(username):
    return f"{_STAMP_PREFIX}{_name(username)}"


def _warn_unavailable(error):
    global _last_warning
    now = time.monotonic()
    if now - _last_warning >= _WARN_INTERVAL_SECONDS:
        _last_warning = now
        logger.warning("Consumer role freshness store unavailable error_type=%s", type(error).__name__)


def current_generation():
    try:
        return _redis().get(_GENERATION_KEY) or b"0"
    except redis.RedisError as error:
        _warn_unavailable(error)
        return None


def is_fresh(username):
    """True when the user's roles need no sync. While Redis is unreachable this
    process's own expiry decides, so the re-check interval still holds."""
    try:
        generation, stamp = _redis().mget(_GENERATION_KEY, _stamp_key(username))
    except redis.RedisError as error:
        _warn_unavailable(error)
        return _local_expiry.get(_name(username), 0.0) > time.monotonic()
    return stamp is not None and stamp == (generation or b"0")


def mark_synced(username, generation, ttl_seconds):
    _local_expiry[_name(username)] = time.monotonic() + ttl_seconds
    if generation is None:
        return
    try:
        _redis().set(_stamp_key(username), generation, ex=ttl_seconds)
    except redis.RedisError as error:
        _warn_unavailable(error)


def invalidate(usernames):
    keys = [_stamp_key(name) for name in usernames]
    if keys:
        _redis().delete(*keys)


def invalidate_all():
    _redis().incr(_GENERATION_KEY)

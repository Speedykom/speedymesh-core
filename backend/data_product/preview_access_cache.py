"""Short-lived cache of a caller's data product scopes for the preview view.

The preview grid fires many requests in quick succession (page, sort,
search), and the Keycloak UMA permission check is the slowest part of each
one, so preview() keeps the granted scopes per (user, data product) for a few
seconds. A cached entry must not outlive a grant change, though: a consumer
whose access was just revoked must not keep reading the full data (SPEED-1969).

Entries are keyed by a per-product generation. Every helper that changes who
can read a product calls invalidate_preview_access(), which swaps the
generation and so orphans every user's entry for that product at once,
including all members of a team whose grant was revoked. A missing generation
(never set, expired or evicted) gets a fresh one, so losing it only costs a
Keycloak round trip and never revives an old entry.

Changes made directly in Keycloak (team membership, roles) do not go through
these helpers and are bounded by PREVIEW_ACCESS_CACHE_TTL alone, which is why
the CSV download does not read this cache at all.
"""

import logging
import uuid

from django.core.cache import cache

logger = logging.getLogger(__name__)

PREVIEW_ACCESS_CACHE_TTL = 25


def _generation_key(data_product_id):
    # Callers pass a URL string or a UUID field; both must hit the same key.
    return f"preview_dp_view_perm_gen:{str(data_product_id).strip().lower()}"


def _current_generation(data_product_id):
    key = _generation_key(data_product_id)
    generation = cache.get(key)
    if generation is None:
        generation = uuid.uuid4().hex
        if not cache.add(key, generation, timeout=None):
            # Another request set it first; use theirs so both share entries.
            generation = cache.get(key) or generation
    return generation


def preview_scope_cache_key(user_id, data_product_id):
    """Cache key for this user's scopes on this product, under its current generation.

    Read it once per request, before asking Keycloak, and use the same key to
    read and to store: if a grant change lands while the lookup is in flight,
    the stale answer is stored under the old generation and never read.
    """
    generation = _current_generation(data_product_id)
    return f"preview_dp_view_perm:{generation}:{user_id}:{data_product_id}"


def invalidate_preview_access(data_product_id):
    """Drop every cached preview scope entry for this data product.

    Never raises: a cache failure must not fail the grant change that called it.
    """
    try:
        cache.set(_generation_key(data_product_id), uuid.uuid4().hex, timeout=None)
    except Exception:
        logger.exception("Failed to invalidate the preview access cache for data product %s", data_product_id)

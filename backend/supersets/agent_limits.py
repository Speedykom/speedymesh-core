"""Chart-data calls in flight per grant (SPEED-1993, RFC 0013: at most two at once).

A counter per grant in the grant store's Redis (``mcp.store.redis_client``, the store the query budget uses). A call takes
a slot before it asks Superset and gives it back when it ends; the counter expires after
``MCP_CHART_DATA_SLOT_SECONDS`` so a crashed process cannot hold a slot for ever. Fail closed: a counter that cannot
be reached refuses the call.
"""

import logging
from contextlib import contextmanager

from django.conf import settings

logger = logging.getLogger(__name__)

KEY_PREFIX = "speedymesh:supersetchartdata:inflight:"


class Busy(Exception):
    """The grant already has its limit of chart-data calls in flight."""


class SlotsUnavailable(Exception):
    """The counter store cannot be reached."""


def _redis():
    from mcp import store

    return store.redis_client()


@contextmanager
def chart_data_slot(grant: str, *, client=None):
    """Hold one in-flight slot of ``grant`` for the duration of the block, or raise ``Busy`` / ``SlotsUnavailable``."""
    name = f"{KEY_PREFIX}{grant}"
    try:
        redis = client if client is not None else _redis()
        count = int(redis.incr(name))
        redis.expire(name, settings.MCP_CHART_DATA_SLOT_SECONDS)
    except Exception as exc:
        logger.warning("the chart data slot counter is unavailable: %s", type(exc).__name__)
        raise SlotsUnavailable() from exc
    if count > settings.MCP_CHART_DATA_CONCURRENCY:
        try:
            redis.decr(name)
        except Exception:
            logger.warning("could not give back a chart data slot")
        raise Busy()
    try:
        yield
    finally:
        try:
            redis.decr(name)
        except Exception:
            logger.warning("could not release a chart data slot; it expires on its own")

"""Rate limit of refused MCP claims, checked before their audit row (SPEED-1444).

The session resolver runs before DRF, so neither the DRF throttles nor nginx's
``/api/mcp`` zones limit a request that only claims to be an MCP call: the
grant header, an ``smcp_`` bearer or a JWT naming the MCP principal is enough
to make Core refuse it and write an audit row (ADR 2026-10-09 §6). Without a
limit a caller without any valid credential could make Core write one
``audit_log`` row per request.

Every refusal is still audited, up to ``MCP_REFUSAL_RATE`` per caller address
and fixed window. The first refusal over the limit writes one summary row
(reason ``refusals_rate_limited``) instead of its own; it and every further
refusal in the window is answered 429 with no row of its own. The window then
ends and auditing per request resumes.

Only refusals without a verified MCP service credential count: an accepted
call never touches the limiter, and a refusal of a call that carries the MCP
server's own credential (an ended grant, a missing scope, a switched-off gate)
is audited as before, so the server is never slowed by a flood from anybody
else.

The counter lives in the grant store's Redis. Fixed windows keep it to one
``INCR`` per refusal and make "one summary row per caller per window" exact.
Redis, not an nginx zone on the grant header: nginx would cover only the
header (not the bearer shapes), could not tell a verified MCP server from a
forged one, and could not write the summary row. When Redis cannot count, a
refusal is treated as over the limit: still refused, with 429 and no row, so
an outage of Redis cannot turn into a flood of the database.
"""

import ipaddress
import logging
import time
import uuid
from dataclasses import dataclass

from django.conf import settings
from redis.exceptions import RedisError
from rest_framework.throttling import SimpleRateThrottle

from audit_log.models import AuditLog

from . import store
from .audit import _NAMESPACE, RESOURCE_TYPE, TOOL_CALL_DENIED, _uuid

logger = logging.getLogger(__name__)

RATE_LIMITED = "refusals_rate_limited"
KEY_PREFIX = "speedymesh:mcp:refusals:"


@dataclass(frozen=True)
class Admission:
    """What to do with one refused claim."""

    audit: bool  # write the refusal's own audit row and answer the refusal
    summary: bool = False  # the first refusal over the limit: write the summary row
    retry_after: int = 0  # seconds until the window ends, for the 429


def parse_rate(rate: str) -> tuple[int, int]:
    """``MCP_REFUSAL_RATE`` (DRF notation, ``60/min``) as (refusals, window seconds)."""
    try:
        limit, window = SimpleRateThrottle.parse_rate(None, rate)
    except (ValueError, KeyError, IndexError, TypeError):
        raise ValueError(f"MCP_REFUSAL_RATE must look like 60/min, not {rate!r}") from None
    if limit is None or limit < 1:
        raise ValueError(f"MCP_REFUSAL_RATE must allow at least one refusal, not {rate!r}")
    return limit, window


def caller_address(request) -> str:
    """The caller's address, as the ``/api/mcp`` nginx zones key it.

    nginx always overwrites ``MCP_CALLER_ADDR_HEADER`` on its way to Core: with
    the last X-Forwarded-For hop behind Traefik (the address Traefik saw, the
    rule of the ``/api/mcp`` zones), with ``$remote_addr``
    elsewhere. Without a valid header, ``REMOTE_ADDR``. An IPv6 caller is
    keyed by its /64, the smallest network one host is usually given.
    """
    for raw in (request.META.get(settings.MCP_CALLER_ADDR_HEADER), request.META.get("REMOTE_ADDR")):
        try:
            address = ipaddress.ip_address((raw or "").strip())
        except ValueError:
            continue
        if address.version == 6:
            if address.ipv4_mapped is not None:
                return str(address.ipv4_mapped)
            return str(ipaddress.ip_network(f"{address}/64", strict=False))
        return str(address)
    return "unknown"


def _now() -> float:
    return time.time()


def admit(address: str, *, now: float | None = None) -> Admission:
    """Count one refused claim of ``address`` in the current window."""
    limit, window = parse_rate(settings.MCP_REFUSAL_RATE)
    now = _now() if now is None else now
    window_index = int(now // window)
    retry_after = max(int((window_index + 1) * window - now), 1)
    key = f"{KEY_PREFIX}{address}:{window_index}"
    try:
        pipe = store.redis_client().pipeline(transaction=True)
        pipe.incr(key)
        pipe.expire(key, window + 1)
        count = int(pipe.execute()[0])
    except (RedisError, OSError, ValueError, TypeError):
        logger.warning("cannot count refused MCP claims; refusing without an audit row (fail closed)")
        return Admission(audit=False, retry_after=retry_after)
    if count <= limit:
        return Admission(audit=True)
    return Admission(audit=False, summary=count == limit + 1, retry_after=retry_after)


def audit_rate_limited(*, request, address: str, retry_after: int) -> None:
    """The one summary row of a caller's window: MCP_TOOL_CALL_DENIED, reason refusals_rate_limited.

    Raises on a failed write, like every MCP audit write (ADR §6).
    """
    limit, window = parse_rate(settings.MCP_REFUSAL_RATE)
    AuditLog.objects.create(
        event_type=TOOL_CALL_DENIED,
        user_id=_uuid("principal:unknown"),
        resource_type=RESOURCE_TYPE,
        resource_id=uuid.uuid5(_NAMESPACE, f"refusals:{address}"),
        metadata={
            "via": "mcp",
            "outcome": "rate_limited",
            "reason": RATE_LIMITED,
            "caller": address,
            # Refusals of this caller counted in the window when the limit tripped:
            # ``limit`` audited one by one, then this one. The rest of the window
            # is answered 429 without rows (see the module docstring).
            "count": limit + 1,
            "limit": limit,
            "window_seconds": window,
            "window_ends_in_seconds": retry_after,
            "method": request.method,
            "path": request.path_info,
            "request_id": getattr(request, "request_id", None),
        },
    )

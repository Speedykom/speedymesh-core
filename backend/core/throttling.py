"""Keycloak-aware DRF throttles (SPEED-659).

DRF's stock throttles key authenticated users off ``request.user``. Our API is
authenticated with Keycloak bearer tokens, which never populate ``request.user``
— DRF still sees ``AnonymousUser``. With the stock throttles every token request
therefore falls back to the client IP, so all users behind one NAT share a
single bucket and a few polling browser tabs can trip the scoped limits.

``CurrentUserMiddleware`` already resolves the verified token subject onto
``request.current_user['id']`` (see ``retrieve_current_user_id``, which decodes
and validates the bearer token). These throttles key off that subject when it is
present and only fall back to the IP for genuinely anonymous callers.

``TooManyRequestsWatcher`` middleware logs a warning once per window when 429 
responses exceed the threshold.
"""

import asyncio
import logging
from time import monotonic

from django.conf import settings
from django.utils.decorators import sync_and_async_middleware
from rest_framework.throttling import (
    AnonRateThrottle,
    ScopedRateThrottle,
    UserRateThrottle,
)

logger = logging.getLogger(__name__)


def _keycloak_ident(request):
    """Return the verified Keycloak subject id for this request, or None."""
    current_user = getattr(request, "current_user", None)
    if current_user and current_user.get("id"):
        return current_user["id"]
    return None


class KeycloakAnonRateThrottle(AnonRateThrottle):
    """Per-IP anon limit that does not apply once a subject is identified."""

    def get_cache_key(self, request, view):
        if _keycloak_ident(request) is not None:
            # A verified subject is throttled per-user below, not per-IP; do not
            # also count it against the shared anonymous bucket.
            return None
        return super().get_cache_key(request, view)


class KeycloakUserRateThrottle(UserRateThrottle):
    """Per-user limit keyed to the verified subject, IP fallback for anon."""

    def get_cache_key(self, request, view):
        ident = _keycloak_ident(request)
        if ident is None:
            return super().get_cache_key(request, view)
        return self.cache_format % {"scope": self.scope, "ident": ident}


class KeycloakScopedRateThrottle(ScopedRateThrottle):
    """Scoped limit keyed to the verified subject, IP fallback for anon."""

    def get_cache_key(self, request, view):
        ident = _keycloak_ident(request)
        if ident is None:
            return super().get_cache_key(request, view)
        return self.cache_format % {"scope": self.scope, "ident": ident}


@sync_and_async_middleware
def TooManyRequestsWatcher(get_response):
    """Log a warning once per window when 429 responses exceed the threshold.

    The count is an in-memory variable, and it stores the count per-process. 
    TODO: If we want to count across all processes, we could use a cache/store.
    """
    warn_after = settings.TOO_MANY_REQUESTS_WARN_AFTER
    window = settings.TOO_MANY_REQUESTS_WARN_WINDOW_SECONDS

    window_start = 0.0
    count = 0

    def handle_429(response):
        nonlocal window_start, count
        if response.status_code != 429:
            return
        now = monotonic()
        if now - window_start > window:
            window_start, count = now, 0
        count += 1
        # equality, so the window is itself the log rate limit
        if count == warn_after:
            logger.warning(
                "High 429 rate: %d throttled responses within %.0fs "
                "(clients exceeding rate limits).",
                count, window,
            )

    async def async_middleware(request):
        response = await get_response(request)
        handle_429(response)
        return response

    def sync_middleware(request):
        response = get_response(request)
        handle_429(response)
        return response

    if asyncio.iscoroutinefunction(get_response):
        return async_middleware
    return sync_middleware

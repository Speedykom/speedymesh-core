"""Startup checks of the MCP OAuth facade (SPEED-1326).

With ``MCP_ENABLED`` on, Core refuses to start rather than serve agents from a
configuration that cannot protect their tokens: the issuer must be an https
origin (http only on a loopback host, for local runs), and ``AEAD_KEY`` must
be a valid key, because the Keycloak tokens of every grant are encrypted with
it. Off, the default, only ``MCP_REFUSAL_RATE`` is checked (SPEED-1444): the
resolver limits refused MCP claims whether or not MCP is on. The tool catalogue
(``tool_catalogue.json``) is validated against its schema in both cases (SPEED-1990):
the resolver and the allow-list read it whether or not MCP is on.
"""

from urllib.parse import urlsplit

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured

from utils.aead import key_is_valid

from . import catalogue
from .oauth import LOOPBACK_HOSTS
from .refusal_limit import parse_rate

#: The largest group fetch Core may make: max_result_rows of the agent profile (1001) minus the extra row.
PROFILE_MAX_FETCH = 1000


def check_settings() -> None:
    try:
        # Checked even while MCP is off: the resolver refuses MCP claims then too.
        parse_rate(settings.MCP_REFUSAL_RATE)
    except ValueError as exc:
        raise ImproperlyConfigured(str(exc)) from None
    if problems := catalogue.validate(catalogue.catalogue()):
        raise ImproperlyConfigured("The MCP tool catalogue breaks its schema: " + "; ".join(problems))
    if settings.MCP_DATA_QUERY_ENABLED:
        _check_data_query()
    if settings.MCP_DASHBOARD_DATA_ENABLED and not settings.MCP_ENABLED:
        raise ImproperlyConfigured("MCP_DASHBOARD_DATA_ENABLED needs MCP_ENABLED: chart data is an MCP tool.")
    for name in ("MCP_DASHBOARD_LIST_SCAN", "MCP_CHART_DATA_CONCURRENCY", "MCP_CHART_DATA_SLOT_SECONDS"):
        value = getattr(settings, name)
        if not isinstance(value, int) or value < 1:
            raise ImproperlyConfigured(f"{name} must be a positive whole number.")
    if not settings.MCP_ENABLED:
        return
    if not settings.MCP_PUBLIC_URL:
        raise ImproperlyConfigured("MCP_ENABLED is set but MCP_PUBLIC_URL is not configured.")
    url = urlsplit(settings.MCP_PUBLIC_URL)
    secure = url.scheme == "https" or (url.scheme == "http" and url.hostname in LOOPBACK_HOSTS)
    if not url.hostname or not secure:
        raise ImproperlyConfigured(
            "MCP_PUBLIC_URL must be an https:// origin (http:// only on localhost) while MCP_ENABLED is set."
        )
    if not key_is_valid():
        raise ImproperlyConfigured(
            "MCP_ENABLED is set but AEAD_KEY is missing or invalid; "
            "the MCP facade encrypts the Keycloak tokens of every grant with it."
        )


def _check_data_query() -> None:
    """With the data query switch on (SPEED-1992), Core refuses to start without a usable ClickHouse identity.

    The identity must be the read-only agent user, never the admin account the
    pipelines use; what proves that is ClickHouse's own profile
    (``clickhouse/users.d/agent_query.xml``), not anything Core can see here.
    """
    config = settings.CLICKHOUSE_AGENT
    missing = [name for name in ("URL", "USER", "PASSWORD", "DATABASE") if not config.get(name)]
    if missing:
        raise ImproperlyConfigured(
            "MCP_DATA_QUERY_ENABLED is set but CLICKHOUSE_AGENT_"
            + ", CLICKHOUSE_AGENT_".join(missing)
            + " is not configured."
        )
    if not settings.MCP_ENABLED:
        raise ImproperlyConfigured("MCP_DATA_QUERY_ENABLED needs MCP_ENABLED: the query tools are MCP tools.")
    url = urlsplit(config["URL"])
    if url.scheme not in ("http", "https") or not url.hostname:
        raise ImproperlyConfigured("CLICKHOUSE_AGENT_URL must be an http:// or https:// URL.")
    for name in ("MAX_ROWS", "MAX_GROUPS", "MAX_RESPONSE_BYTES", "FETCH_LIMIT", "DAILY_ROWS", "DAILY_CALLS"):
        value = getattr(settings, f"MCP_QUERY_{name}")
        if not isinstance(value, int) or value < 1:
            raise ImproperlyConfigured(f"MCP_QUERY_{name} must be a positive whole number.")
    # The profile stops a result over 1001 rows (clickhouse/users.d/agent_query.xml); a fetch is limit + 1.
    if settings.MCP_QUERY_FETCH_LIMIT > PROFILE_MAX_FETCH:
        raise ImproperlyConfigured(
            f"MCP_QUERY_FETCH_LIMIT must not exceed {PROFILE_MAX_FETCH}, the result row cap of the agent profile."
        )
    if settings.MCP_QUERY_CONCURRENCY < 1 or settings.MCP_QUERY_QUEUE_SECONDS < 0:
        raise ImproperlyConfigured("MCP_QUERY_CONCURRENCY must be at least 1 and MCP_QUERY_QUEUE_SECONDS not negative.")

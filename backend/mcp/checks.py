"""Startup checks of the MCP OAuth facade (SPEED-1326).

With ``MCP_ENABLED`` on, Core refuses to start rather than serve agents from a
configuration that cannot protect their tokens: the issuer must be an https
origin (http only on a loopback host, for local runs), and ``AEAD_KEY`` must
be a valid key, because the Keycloak tokens of every grant are encrypted with
it. Off, the default, nothing is checked.
"""

from urllib.parse import urlsplit

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured

from utils.aead import key_is_valid

from .oauth import LOOPBACK_HOSTS


def check_settings() -> None:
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

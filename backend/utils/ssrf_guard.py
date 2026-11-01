"""
shared helpers to stop server-side proxy endpoints being used for SSRF
"""

import ipaddress
import socket
from urllib.parse import urlparse


class UnsafeURLError(ValueError):
    """raised when a candidate outbound URL is not safe to request"""


class HostResolutionError(UnsafeURLError):
    """the host could not be resolved at all, which says nothing about where it points"""


# allowlist entry meaning "any host that resolves to a public address"
ALLOW_ANY_PUBLIC_HOST = "*"


def _is_disallowed_ip(ip_obj):
    return (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_reserved
        or ip_obj.is_multicast
        or ip_obj.is_unspecified
    )


def assert_hostname_resolves_publicly(hostname):
    try:
        addr_infos = socket.getaddrinfo(hostname, None)
    except socket.gaierror as e:
        raise HostResolutionError(f"Could not resolve host '{hostname}': {e}") from e

    if not addr_infos:
        raise UnsafeURLError(f"Host '{hostname}' did not resolve to any address")

    for _family, _type, _proto, _canonname, sockaddr in addr_infos:
        ip_obj = ipaddress.ip_address(sockaddr[0])
        if _is_disallowed_ip(ip_obj):
            raise UnsafeURLError(f"Host '{hostname}' resolves to a disallowed address: {sockaddr[0]}")


def validate_allowlisted_https_url(url, allowed_hosts):
    """
    Validate an outbound URL before a proxy endpoint requests it.

    allowed_hosts semantics:
      []          -> deny everything (fail closed)
      ["*"]       -> allow any host that resolves to a public address
      ["a", "b"]  -> allow only these exact hostnames

    "*" is for connectors where the destination is chosen per user/tenant and
    cannot be enumerated centrally (e.g. each tenant's own DHIS2 instance). The
    public-address check below is the control that stops SSRF in that mode; the
    hostname allowlist is an additional restriction, not the primary defence.

    Residual risk: the hostname is resolved here and again by the HTTP client at
    request time, so a rebinding DNS record can change the answer in between.
    With "*" this window is not covered by an allowlist - see SPEED-533 follow-up
    for pinning the validated address onto the outbound connection.
    """
    if not url:
        raise UnsafeURLError("URL is required")

    parsed = urlparse(url)

    if parsed.scheme != "https":
        raise UnsafeURLError("Only HTTPS destinations are allowed")

    hostname = parsed.hostname
    if not hostname:
        raise UnsafeURLError("URL is missing a host")

    if not allowed_hosts:
        raise UnsafeURLError("No outbound hosts are allowed (allowlist is empty)")

    normalized = [host.lower() for host in allowed_hosts]
    if ALLOW_ANY_PUBLIC_HOST not in normalized and hostname.lower() not in normalized:
        raise UnsafeURLError(f"Host '{hostname}' is not in the allowlist")

    assert_hostname_resolves_publicly(hostname)

    return parsed

"""
    shared helpers to stop server-side proxy endpoints being used for SSRF
"""
import ipaddress
import socket
from urllib.parse import urlparse


class UnsafeURLError(ValueError):
    """raised when a candidate outbound URL is not safe to request"""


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
        raise UnsafeURLError(f"Could not resolve host '{hostname}': {e}")

    if not addr_infos:
        raise UnsafeURLError(f"Host '{hostname}' did not resolve to any address")

    for family, _type, _proto, _canonname, sockaddr in addr_infos:
        ip_obj = ipaddress.ip_address(sockaddr[0])
        if _is_disallowed_ip(ip_obj):
            raise UnsafeURLError(
                f"Host '{hostname}' resolves to a disallowed address: {sockaddr[0]}"
            )


def validate_allowlisted_https_url(url, allowed_hosts):
    if not url:
        raise UnsafeURLError("URL is required")

    parsed = urlparse(url)

    if parsed.scheme != "https":
        raise UnsafeURLError("Only HTTPS destinations are allowed")

    hostname = parsed.hostname
    if not hostname:
        raise UnsafeURLError("URL is missing a host")

    if hostname not in allowed_hosts:
        raise UnsafeURLError(f"Host '{hostname}' is not in the allowlist")

    assert_hostname_resolves_publicly(hostname)

    return parsed

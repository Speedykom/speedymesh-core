"""Checks on where an HTTP-PUSH transfer may send data.

Two separate steps, because they run at different times:

- `validate_endpoint_scheme` runs when the transfer is requested and needs no network.
- `resolve_checked_target` runs in the worker right before the first byte. It resolves the host once,
  refuses internal addresses (SSRF, server-side request forgery) and returns the address that was
  checked, so the caller connects to that address and never does a second DNS lookup.
"""

import ipaddress
import socket
from dataclasses import dataclass
from urllib.parse import urlsplit


class InvalidTarget(ValueError):
    """The endpoint is not a usable target URL (request-time refusal, 422 invalid-target)."""


class TargetNotAllowed(Exception):
    """The endpoint resolves to an address the worker must not send to (transfer error TARGET_NOT_ALLOWED)."""


@dataclass(frozen=True)
class CheckedTarget:
    scheme: str
    host: str
    port: int
    address: str


def validate_endpoint_scheme(endpoint, *, allow_insecure=False):
    """Return the parsed URL, or raise InvalidTarget when it is not https (http only if allowed)."""
    if not isinstance(endpoint, str) or not endpoint.strip():
        raise InvalidTarget("target.endpoint is required")
    try:
        parts = urlsplit(endpoint.strip())
        parts.port  # noqa: B018  (raises ValueError on a malformed port)
    except ValueError as exc:
        raise InvalidTarget("target.endpoint is not a valid URL") from exc
    allowed_schemes = {"https", "http"} if allow_insecure else {"https"}
    if parts.scheme not in allowed_schemes:
        raise InvalidTarget("target.endpoint must use https")
    if not parts.hostname:
        raise InvalidTarget("target.endpoint has no host")
    if parts.username or parts.password:
        raise InvalidTarget("target.endpoint must not carry credentials")
    return parts


def _is_public(address):
    ip = ipaddress.ip_address(address)
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    if ip.is_unspecified or ip.is_loopback or ip.is_link_local or ip.is_multicast:
        return False
    if ip.is_private or ip.is_reserved:
        return False
    return ip.is_global


def resolve_checked_target(endpoint, *, allow_insecure=False, private_hosts=()):
    """Resolve `endpoint` and return the address to connect to, or raise TargetNotAllowed.

    Every address the host resolves to must be public, so a host that mixes a public and an internal
    address is refused. Hosts listed in `private_hosts` (the local connector demo) skip the address
    class check but are still resolved and returned.
    """
    try:
        parts = validate_endpoint_scheme(endpoint, allow_insecure=allow_insecure)
    except InvalidTarget as exc:
        raise TargetNotAllowed(str(exc)) from exc

    host = parts.hostname.lower()
    port = parts.port or (443 if parts.scheme == "https" else 80)
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise TargetNotAllowed("target host does not resolve") from exc

    addresses = []
    for info in infos:
        address = info[4][0].split("%", 1)[0]
        if address not in addresses:
            addresses.append(address)
    if not addresses:
        raise TargetNotAllowed("target host does not resolve")

    if host not in {h.lower() for h in private_hosts}:
        for address in addresses:
            if not _is_public(address):
                raise TargetNotAllowed("target resolves to an internal address")

    return CheckedTarget(scheme=parts.scheme, host=host, port=port, address=addresses[0])

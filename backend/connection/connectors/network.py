"""Where a saved connection is allowed to point.

A connection makes the platform open a socket to a host a user typed, so every
test and run goes through the platform's HTTPS allowlist check first
(``utils.ssrf_guard.validate_allowlisted_https_url``): "*" admits any host that
resolves to public addresses, an explicit list admits only those hosts, an
empty list admits nothing.
"""

from utils.ssrf_guard import UnsafeURLError, validate_allowlisted_https_url


class UnsafeHostError(ValueError):
    pass


def check_https_url(url, allowed_hosts):
    try:
        return validate_allowlisted_https_url(url, allowed_hosts)
    except UnsafeURLError as refused:
        raise UnsafeHostError(str(refused)) from refused

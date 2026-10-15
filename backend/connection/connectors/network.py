"""Where a saved connection is allowed to point.

A connection makes the platform open a socket to a host a user typed, so every
test and run goes through the platform's HTTPS allowlist check first
(``utils.ssrf_guard.validate_allowlisted_https_url``): "*" admits any host that
resolves to public addresses, an explicit list admits only those hosts, an
empty list admits nothing.
"""

from urllib.parse import urljoin, urlsplit

from utils.ssrf_guard import UnsafeURLError, validate_allowlisted_https_url


class UnsafeHostError(ValueError):
    pass


def check_https_url(url, allowed_hosts):
    try:
        return validate_allowlisted_https_url(url, allowed_hosts)
    except UnsafeURLError as refused:
        raise UnsafeHostError(str(refused)) from refused


MAX_REDIRECTS = 5


def get_following_redirects(url, allowed_hosts, max_bytes, timeout, headers=None, params=None, auth=None):
    """GET ``url``, following up to MAX_REDIRECTS redirects, each one checked.

    The first address must be allowed by ``allowed_hosts``; an address it
    redirects to only has to be a public https host, since files are often
    served from another host (Google Sheets, GitHub). The login is only sent
    to the first address's own host. Returns ``(response, body)`` with at most
    ``max_bytes + 1`` bytes of the body.
    """
    import requests

    first = urlsplit(url).netloc.lower()
    check_https_url(url, allowed_hosts)
    for hop in range(MAX_REDIRECTS + 1):
        same_host = urlsplit(url).netloc.lower() == first
        response = requests.get(
            url,
            headers=headers if same_host else None,
            params=params if hop == 0 else None,
            auth=auth if same_host else None,
            timeout=timeout,
            allow_redirects=False,
            stream=True,
        )
        location = response.headers.get("Location")
        if 300 <= response.status_code < 400 and location:
            response.close()
            url = urljoin(url, location)
            check_https_url(url, ["*"])
            continue
        body = response.raw.read(max_bytes + 1, decode_content=True)
        response.close()
        return response, body
    raise UnsafeHostError(f"The address redirects more than {MAX_REDIRECTS} times.")

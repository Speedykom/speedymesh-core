"""Send one transfer payload to a target the address guard has already checked.

The connection goes to the checked IP address, so there is no second DNS lookup that could return an
internal address. For https the certificate is still verified against the original host name (SNI and
host name check use `target.host`), and the Host header carries it. Redirects are never followed, and the
response body is discarded unread, so nothing the remote answers is stored or logged.
"""

from dataclasses import dataclass
from urllib.parse import urlsplit

import urllib3
from urllib3.exceptions import HTTPError

CONNECT_TIMEOUT_SECONDS = 10
TOTAL_TIMEOUT_SECONDS = 120

DELIVERED = "delivered"
REJECTED = "rejected"
RETRY = "retry"


class DeliveryError(Exception):
    """The request did not get an HTTP answer (connection, TLS or timeout problem). It may be retried."""


@dataclass(frozen=True)
class SendResult:
    status: int


def classify_status(status):
    """2xx is delivered; 408, 429 and 5xx are worth retrying; anything else is a final refusal."""
    if 200 <= status < 300:
        return DELIVERED
    if status in (408, 429) or status >= 500:
        return RETRY
    return REJECTED


def _request_target(endpoint):
    parts = urlsplit(endpoint)
    path = parts.path or "/"
    return f"{path}?{parts.query}" if parts.query else path


def send(target, endpoint, body, headers, *, ca_certs=None):
    """POST `body` to `endpoint` through the checked `target`; return the HTTP status.

    Raises DeliveryError when no HTTP answer came back.
    """
    host_header = target.host if target.port in (80, 443) else f"{target.host}:{target.port}"
    request_headers = {**headers, "Host": host_header}
    timeout = urllib3.Timeout(connect=CONNECT_TIMEOUT_SECONDS, total=TOTAL_TIMEOUT_SECONDS)

    if target.scheme == "https":
        pool = urllib3.HTTPSConnectionPool(
            target.address,
            port=target.port,
            timeout=timeout,
            retries=False,
            cert_reqs="CERT_REQUIRED",
            ca_certs=ca_certs,
            server_hostname=target.host,
            assert_hostname=target.host,
        )
    else:
        pool = urllib3.HTTPConnectionPool(target.address, port=target.port, timeout=timeout, retries=False)

    try:
        response = pool.urlopen(
            "POST",
            _request_target(endpoint),
            body=body,
            headers=request_headers,
            redirect=False,
            retries=False,
            preload_content=False,
        )
    except (HTTPError, OSError) as exc:
        # Only the exception type goes up: its text can contain the address or parts of the request.
        raise DeliveryError(exc.__class__.__name__) from None
    else:
        status = response.status
        response.close()
        return SendResult(status=status)
    finally:
        pool.close()

"""Request-ID correlation + structured error logging (SPEED-662).

A single id ties the frontend report, the nginx line and the Django logs of one
request together. The id is read from an incoming ``X-Request-ID`` header (so a
value set by nginx / the client is preserved) or generated, held in a contextvar
for the duration of the request, echoed back on the response, and injected into
every log record via ``RequestIDLogFilter``.
"""

import logging
import re
import uuid
from contextvars import ContextVar

_request_id: ContextVar[str] = ContextVar("request_id", default="-")

REQUEST_ID_HEADER = "HTTP_X_REQUEST_ID"
RESPONSE_HEADER = "X-Request-ID"

# an incoming id is only trusted if it is short and well-formed; anything else
# (control characters, oversized values, collision attempts) is replaced with a
# fresh id so it can neither poison correlation nor be injected into log lines.
_VALID_REQUEST_ID = re.compile(r"^[A-Za-z0-9._-]{1,64}$")

logger = logging.getLogger("request")


def get_request_id() -> str:
    return _request_id.get()


class RequestIDLogFilter(logging.Filter):
    """Adds ``request_id`` to every log record so a formatter can print it."""

    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = _request_id.get()
        return True


class RequestIDMiddleware:
    """Assigns/propagates a request id and logs unhandled exceptions with it.

    Kept off the hot path: no DB writes, only a contextvar set/reset and one
    response header. Exceptions are logged once with id + method + path (never
    request bodies, headers or tokens — security invariant #7).
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        incoming = request.META.get(REQUEST_ID_HEADER)
        if incoming and _VALID_REQUEST_ID.match(incoming):
            request_id = incoming
        else:
            request_id = uuid.uuid4().hex
        token = _request_id.set(request_id)
        request.request_id = request_id
        try:
            response = self.get_response(request)
            response[RESPONSE_HEADER] = request_id
            return response
        finally:
            _request_id.reset(token)

    def process_exception(self, request, exception):
        # log the failure once, correlated, with no request payload/PII
        logger.error(
            "unhandled exception on %s %s: %s",
            request.method,
            request.path,
            exception.__class__.__name__,
        )
        return None  # let Django's normal 500 handling proceed

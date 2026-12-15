"""Request-ID correlation + structured error logging (SPEED-662).

A single id ties the frontend report, the nginx line and the Django logs of one
request together. The id is read from an incoming ``X-Request-ID`` header (so a
value set by nginx / the client is preserved) or generated, held in a contextvar
for the duration of the request, echoed back on the response, and injected into
every log record via ``RequestIDLogFilter``.
"""

import logging
import os
import re
import uuid
from contextvars import ContextVar

from django.http import JsonResponse

_request_id: ContextVar[str] = ContextVar("request_id", default="-")

REQUEST_ID_HEADER = "HTTP_X_REQUEST_ID"
RESPONSE_HEADER = "X-Request-ID"

# an incoming id is only trusted if it is short and well-formed; anything else
# (control characters, oversized values, collision attempts) is replaced with a
# fresh id so it can neither poison correlation nor be injected into log lines.
_VALID_REQUEST_ID = re.compile(r"^[A-Za-z0-9._-]{1,64}$")


def get_request_id() -> str:
    return _request_id.get()


def is_valid_request_id(value: object) -> bool:
    """Whether an incoming ``X-Request-ID`` is one Core keeps rather than replaces."""
    return isinstance(value, str) and bool(_VALID_REQUEST_ID.fullmatch(value))


def log_privacy_mode() -> str:
    """Per-deployment log privacy profile.

    ``operational`` (default): request failures carry the route template,
    its resolved parameters (masked by name and by value shape where they
    can carry secrets) and the authenticated subject — the beta/debugging
    profile. The raw path and the query string never appear.
    ``strict``: route template only, no parameters, no subject — the
    sovereign profile a deployment can switch to at any redeploy.
    Unknown values fail closed to ``strict``.
    """
    mode = os.getenv("LOG_PRIVACY", "operational").lower()
    return mode if mode in ("operational", "strict") else "strict"


_SECRET_PARAM_NAME = re.compile(r"token|key|secret|password|signature|credential|query", re.IGNORECASE)

# Values that look like credentials are masked regardless of the parameter
# name: JWT-shaped (eyJ header or three long dotted segments), long hex
# blobs, or any value of 40+ characters. The platform's own capability
# tokens are secrets.token_urlsafe(32), 43 characters, so they fall under
# the length rule; UUIDs are 36 characters and stay visible.
_SECRET_VALUE_SHAPE = re.compile(
    r"^eyJ[A-Za-z0-9_-]*"
    r"|^[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}$"
    r"|^[0-9a-fA-F]{32,}$"
)
_SECRET_VALUE_MAX_LENGTH = 40


def is_secret_parameter(name: str) -> bool:
    """Whether a parameter name can carry a credential or user content."""
    return bool(_SECRET_PARAM_NAME.search(name))


def is_secret_value(value) -> bool:
    """Whether a parameter value is shaped like a credential."""
    text = str(value)
    return len(text) >= _SECRET_VALUE_MAX_LENGTH or bool(_SECRET_VALUE_SHAPE.match(text))


def _safe_param_value(name: str, value) -> str:
    if is_secret_parameter(name):
        return "<masked>"
    if is_secret_value(value):
        return "<masked>"
    return re.sub(r"[^A-Za-z0-9._-]", "_", str(value)[:64])


# Credential-shaped text that must not reach the log stream from ANY logger:
# bearer tokens, JWTs, key=value pairs whose name looks secret-bearing, and long
# hex blobs (session ids, API keys). The masked prefix keeps the line readable
# ("Bearer <masked>", "password=<masked>") so the event stays diagnosable.
_SECRET_IN_TEXT = re.compile(
    r"(?P<bearer>[Bb]earer\s+)[A-Za-z0-9._~+/=-]{16,}"
    r"|(?P<jwt>eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*)"
    r"|(?P<kv>\b(?:token|access_token|refresh_token|id_token|password|passwd|secret|api[_-]?key"
    r"|client_secret|authorization|signature|credential)s?\b\s*[=:]\s*[\"']?)[^\s\"'&,;]{4,}"
    r"|(?P<hex>\b[0-9a-fA-F]{32,}\b)",
    re.IGNORECASE,
)


def scrub_secrets(text: str) -> str:
    """Mask credential-shaped substrings in free text (messages, tracebacks)."""

    def _mask(match):
        prefix = match.group("bearer") or match.group("kv")
        return f"{prefix}<masked>" if prefix else "<masked>"

    return _SECRET_IN_TEXT.sub(_mask, text)


def safe_route_params(request) -> str:
    """Resolved route parameters with secret-bearing values masked."""
    resolver_match = getattr(request, "resolver_match", None)
    kwargs = getattr(resolver_match, "kwargs", None) or {}
    if not kwargs:
        return "-"
    parts = [f"{name}={_safe_param_value(name, kwargs[name])}" for name in sorted(kwargs)]
    return ",".join(parts)[:256]


def safe_request_route(request) -> str:
    resolver_match = getattr(request, "resolver_match", None)
    return getattr(resolver_match, "route", None) or "<unresolved>"


def safe_exception_frames(exception, limit=8) -> str:
    """Return code locations without exception text, source lines or locals."""
    frames = []
    traceback = getattr(exception, "__traceback__", None)
    while traceback is not None:
        frame = traceback.tb_frame
        module = frame.f_globals.get("__name__", "<unknown>")
        function = frame.f_code.co_name
        location = f"{module}.{function}:{traceback.tb_lineno}"
        frames.append(re.sub(r"[^A-Za-z0-9_.:<>=-]", "_", location)[:256])
        traceback = traceback.tb_next
    return ">".join(frames[-limit:]) or "-"


class RequestIDLogFilter(logging.Filter):
    """Add correlation and remove request secrets from Django error records."""

    def filter(self, record: logging.LogRecord) -> bool:
        request = getattr(record, "request", None)
        if record.name == "django.request":
            # Rewrite EVERY django.request record, including the ones Django
            # emits with request=None: their raw message can still carry the
            # attacker-controlled path and query string.
            request_id = getattr(request, "request_id", None) or _request_id.get()
            exception = record.exc_info[1] if record.exc_info else None
            exception_type = getattr(request, "_safe_log_exception_type", "-")
            frames = getattr(request, "_safe_log_exception_frames", "-")
            if exception is not None:
                exception_type = exception.__class__.__name__
                frames = safe_exception_frames(exception)
            if log_privacy_mode() == "operational":
                # Beta/debugging profile: route template plus its resolved
                # parameters, so "where, when, who" is one line. Parameter
                # VALUES are included unless the NAME looks secret-bearing
                # (exposure URLs carry capability tokens as path segments,
                # search routes carry user content in <str:query>) or the
                # VALUE is shaped like a credential; the raw path and query
                # never appear.
                userinfo = getattr(request, "userinfo", None) or {}
                record.msg = (
                    "request failed status=%s method=%s route=%s params=%s "
                    "user=%s request_id=%s exception_type=%s frames=%s"
                )
                record.args = (
                    getattr(record, "status_code", "-"),
                    getattr(request, "method", "-"),
                    safe_request_route(request),
                    safe_route_params(request),
                    userinfo.get("sub", "-") if isinstance(userinfo, dict) else "-",
                    request_id,
                    exception_type,
                    frames,
                )
            else:
                record.msg = "request failed status=%s method=%s route=%s request_id=%s exception_type=%s frames=%s"
                record.args = (
                    getattr(record, "status_code", "-"),
                    getattr(request, "method", "-"),
                    safe_request_route(request),
                    request_id,
                    exception_type,
                    frames,
                )
            record.exc_info = None
            record.exc_text = None
            record.stack_info = None
            record.request = None
            record.request_id = request_id
        else:
            record.request_id = _request_id.get()
            self._scrub_record(record)
        return True

    @staticmethod
    def _scrub_record(record: logging.LogRecord) -> None:
        """Every logger other than django.request: no credential-shaped text.

        The rendered message is scrubbed in both privacy modes. Exception text
        is scrubbed in operational mode and dropped in strict mode, where only
        the exception type and the frame locations remain: a traceback quotes
        exception messages, which can carry user content and upstream URLs.
        """
        try:
            message = record.getMessage()
        except Exception:
            message = str(record.msg)
        scrubbed = scrub_secrets(message)
        if scrubbed != message:
            record.msg = scrubbed
            record.args = None
        if not record.exc_info:
            return
        exception = record.exc_info[1]
        if log_privacy_mode() == "strict":
            record.msg = (
                f"{record.getMessage()} exception_type={exception.__class__.__name__} "
                f"frames={safe_exception_frames(exception)}"
            )
            record.args = None
            record.exc_info = None
            record.exc_text = None
            record.stack_info = None
        else:
            # logging.Formatter caches the rendered traceback in exc_text and
            # uses it instead of rendering exc_info again
            record.exc_text = scrub_secrets(logging.Formatter().formatException(record.exc_info))


class RequestIDMiddleware:
    """Assigns/propagates a request id and logs unhandled exceptions with it.

    Kept off the hot path: no DB writes, only a contextvar set/reset and one
    response header. Django's request logger records exceptions once; the log
    filter keeps only the id, method, resolved route, type and safe frames.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        incoming = request.META.get(REQUEST_ID_HEADER)
        if is_valid_request_id(incoming):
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
        # Django logs the returned 500 once; RequestIDLogFilter replaces its
        # raw request/traceback with the safe route, type and frame locations.
        request._safe_log_exception_type = exception.__class__.__name__
        request._safe_log_exception_frames = safe_exception_frames(exception)
        # Fail safely: return a minimal, generic 500 instead of None. Returning
        # None lets Django's default handling take over, which under DEBUG=True
        # renders the technical 500 page — whose traceback frames can expose
        # local variables (passwords, tokens). We short-circuit with a body that
        # carries only the correlation id, so nothing sensitive is emitted.
        return JsonResponse(
            {"detail": "Internal server error", "request_id": getattr(request, "request_id", "-")},
            status=500,
        )

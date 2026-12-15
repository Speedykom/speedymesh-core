"""One request to an app on behalf of the signed-in admin, with no memory of it.

The destination and the path come from the registry, never from the request;
the only things taken from a request are the numeric id of a grant to revoke
and the two fields of a grant to create. The tenant is not sent at all: the
app derives it from the exchanged token's groups.
"""

import json
import logging
import re
from dataclasses import dataclass, field

import requests
from django.conf import settings

from .exchange import ExchangeFailed, exchange_for_app

logger = logging.getLogger(__name__)

MAX_RESPONSE_BYTES = 1024 * 1024
# Only a short machine code of the app's own is passed on; its sentences are not.
CODE = re.compile(r"[a-z][a-z0-9_]{0,63}\Z")
REFUSAL_CODES = {400: "invalid", 401: "forbidden", 403: "forbidden", 404: "not_found", 409: "conflict", 422: "invalid"}

OK = "ok"
REFUSED = "refused"
UNKNOWN = "unknown"
NOT_SENT = "not_sent"


@dataclass
class Outcome:
    """What the relay can say about one call.

    ok: the app answered 2xx (body is its JSON, or None for 204).
    refused: the app answered with a refusal that says nothing was changed.
    unknown: the call was sent and no clear answer came back (timeout, network
        error, 5xx, an answer that is not JSON): the caller must read again.
    not_sent: the exchange failed, so the app was never called.
    """

    kind: str
    status: int = 0
    body: object = None
    code: str = ""
    extra: dict = field(default_factory=dict)


def _refusal_code(status, body):
    code = body.get("code") if isinstance(body, dict) else None
    if isinstance(code, str) and CODE.match(code):
        return code
    return REFUSAL_CODES.get(status, "refused")


class ReadFailed(Exception):
    """The answer's body could not be read off the wire (timeout or cut connection after the headers)."""


def _read_json(response):
    try:
        raw = response.raw.read(MAX_RESPONSE_BYTES + 1, decode_content=True)
    except Exception as error:  # urllib3 errors are not requests errors; the text may carry the call
        raise ReadFailed(type(error).__name__) from None
    finally:
        response.close()
    if len(raw) > MAX_RESPONSE_BYTES:
        raise ValueError("response too large")
    return json.loads(raw) if raw else None


def call_app(app, route_name, *, subject_token, expected_subject, path_id=None, body=None):
    route = app.routes[route_name]
    try:
        token = exchange_for_app(subject_token, app, expected_subject)
    except ExchangeFailed:
        return Outcome(NOT_SENT)
    path = route.path.format(id=int(path_id)) if path_id is not None else route.path
    url = f"{app.base_url}/{path}"
    try:
        response = requests.request(
            route.method,
            url,
            headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
            json=body,
            timeout=settings.APP_ACCESS_TIMEOUT_SECONDS,
            allow_redirects=False,
            stream=True,
        )
    except requests.RequestException as error:
        logger.warning("App access call failed app=%s route=%s error=%s", app.app_id, route_name, type(error).__name__)
        return Outcome(UNKNOWN)
    finally:
        del token
    status = response.status_code
    if 200 <= status < 300:
        try:
            return Outcome(OK, status, _read_json(response) if status != 204 else None)
        except (ValueError, ReadFailed) as error:
            # It answered 2xx but what came back cannot be read: it may well have written.
            logger.warning(
                "App access answer unreadable app=%s route=%s status=%s error=%s",
                app.app_id,
                route_name,
                status,
                error if isinstance(error, ReadFailed) else type(error).__name__,
            )
            return Outcome(UNKNOWN)
    try:
        refusal_body = _read_json(response)
    except ReadFailed as error:
        logger.warning(
            "App access answer unreadable app=%s route=%s status=%s error=%s",
            app.app_id,
            route_name,
            status,
            error,
        )
        return Outcome(UNKNOWN, status)
    except ValueError:
        refusal_body = None
    if status in REFUSAL_CODES:
        logger.info("App access refused app=%s route=%s status=%s", app.app_id, route_name, status)
        return Outcome(REFUSED, status, code=_refusal_code(status, refusal_body))
    logger.warning("App access unclear answer app=%s route=%s status=%s", app.app_id, route_name, status)
    return Outcome(UNKNOWN, status)

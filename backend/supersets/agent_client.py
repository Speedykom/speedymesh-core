"""The only way the assistant endpoints talk to Superset (SPEED-1993, RFC 0013).

Every call is a GET made with the signed-in user's own exchanged token, so Superset applies its own role and
dataset checks (the second security model of RFC 0013: never a guest token). The token is the caller's
(``SupersetAPI.caller_token``) and is released when the request ends.

Two rules live here so no endpoint can break them by accident:

* an allow-list of Superset paths. Anything else (guest token, SQL Lab, exports, thumbnails, screenshots,
  dataset or database administration, the model-facing ``/chart/data`` that takes a query) raises
  ``ForbiddenPath`` before a request is made;
* ids are whole numbers. An id that is not a plain integer never reaches a URL.

An answer is read with a size cap and a timeout, and is never passed on as it is: the endpoints pick fields.
"""

import json
import logging
import os
import re
from typing import Any

import requests
from django.conf import settings

logger = logging.getLogger(__name__)

#: Superset ids are database integers; nine digits is far beyond any real deployment and keeps URLs short.
MAX_ID_DIGITS = 9
_ID = rf"[0-9]{{1,{MAX_ID_DIGITS}}}"
#: The Superset REST paths (below ``SUPERSET_BASE_URL``) the assistant endpoints may read, GET only.
ALLOWED_PATHS = tuple(
    re.compile(pattern)
    for pattern in (
        r"/dashboard/",  # listing, with a q filter
        rf"/dashboard/{_ID}",
        rf"/dashboard/{_ID}/datasets",
        rf"/dashboard/{_ID}/charts",
        r"/dashboard/favorite_status/",
        rf"/chart/{_ID}",
        rf"/chart/{_ID}/data/",  # runs the query saved with the chart; the caller supplies none
    )
)


class SupersetReadError(Exception):
    """A read that did not give an answer; ``kind`` is what the endpoint reacts to."""

    NOT_FOUND = "not_found"  # Superset says there is no such object, or none for this user
    UNAVAILABLE = "unavailable"  # unreachable, timed out, a server error: retryable
    BAD_ANSWER = "bad_answer"  # not JSON, not the shape this code reads, or too large: nothing is trusted

    def __init__(self, kind: str, path: str = ""):
        super().__init__(f"{kind}: {path}")
        self.kind = kind
        self.path = path


class ForbiddenPath(Exception):
    """A path outside the allow-list: a programming error, never reachable from a request."""


def is_id(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and 0 < value < 10**MAX_ID_DIGITS


def parse_id(value: object) -> int | None:
    """A Superset id from a URL segment or a JSON value, or None when it is not a plain positive integer."""
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value if is_id(value) else None
    if isinstance(value, str) and re.fullmatch(_ID, value):
        number = int(value)
        return number if is_id(number) else None
    return None


def list_query(*, filters: list[dict], columns: list[str], page: int, page_size: int) -> dict[str, str]:
    """The ``q`` parameter of a Superset listing, built as one object and serialised once.

    The search text is a JSON string value inside it, so a quote, brace or backslash in it is data
    (the SPEED-1576 rule of ``supersets.views``).
    """
    spec = {"filters": filters, "columns": columns, "page": page, "page_size": page_size}
    return {"q": json.dumps(spec, separators=(",", ":"))}


class SupersetReader:
    """Reads Superset as one user. ``headers`` carry that user's exchanged bearer token."""

    def __init__(self, headers: dict[str, str]):
        self._headers = headers

    def get(self, path: str, params: dict[str, Any] | None = None, *, timeout: float | None = None) -> dict:
        if not any(pattern.fullmatch(path) for pattern in ALLOWED_PATHS):
            raise ForbiddenPath(path)
        base = os.getenv("SUPERSET_BASE_URL")
        if not base:
            raise SupersetReadError(SupersetReadError.UNAVAILABLE, path)
        try:
            response = requests.get(
                f"{base}{path}",
                headers=self._headers,
                params=params,
                timeout=timeout or settings.MCP_SUPERSET_TIMEOUT_SECONDS,
                stream=True,
            )
        except requests.RequestException as exc:
            logger.warning("Superset %s is not reachable: %s", path, type(exc).__name__)
            raise SupersetReadError(SupersetReadError.UNAVAILABLE, path) from None
        try:
            return self._body(response, path)
        finally:
            response.close()

    @staticmethod
    def _body(response, path: str) -> dict:
        status = response.status_code
        if status in (401, 403, 404):
            # Superset refused or has no such object for this user: either way it is not the assistant's to see.
            raise SupersetReadError(SupersetReadError.NOT_FOUND, path)
        if status != 200:
            logger.warning("Superset %s answered %s", path, status)
            kind = SupersetReadError.UNAVAILABLE if status >= 500 or status == 429 else SupersetReadError.BAD_ANSWER
            raise SupersetReadError(kind, path)
        limit = settings.MCP_SUPERSET_MAX_BYTES
        chunks, size = [], 0
        try:
            for chunk in response.iter_content(chunk_size=64 * 1024):
                size += len(chunk)
                if size > limit:
                    logger.warning("Superset %s answered more than %s bytes; nothing is used", path, limit)
                    raise SupersetReadError(SupersetReadError.BAD_ANSWER, path)
                chunks.append(chunk)
        except requests.RequestException as exc:
            logger.warning("Superset %s was cut short: %s", path, type(exc).__name__)
            raise SupersetReadError(SupersetReadError.UNAVAILABLE, path) from None
        try:
            body = json.loads(b"".join(chunks))
        except ValueError:
            logger.warning("Superset %s answered no JSON", path)
            raise SupersetReadError(SupersetReadError.BAD_ANSWER, path) from None
        if not isinstance(body, dict):
            raise SupersetReadError(SupersetReadError.BAD_ANSWER, path)
        return body


def result_list(body: dict, path: str = "") -> list[dict]:
    """``body["result"]`` as a list of objects; any other shape is a bad answer, never an empty one."""
    result = body.get("result")
    if not isinstance(result, list) or not all(isinstance(item, dict) for item in result):
        raise SupersetReadError(SupersetReadError.BAD_ANSWER, path)
    return result


def result_object(body: dict, path: str = "") -> dict:
    result = body.get("result")
    if not isinstance(result, dict):
        raise SupersetReadError(SupersetReadError.BAD_ANSWER, path)
    return result

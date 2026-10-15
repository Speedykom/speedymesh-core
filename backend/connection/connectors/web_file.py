from urllib.parse import urlsplit

import requests
from django.conf import settings

from utils.update_hpl_file import WEB_FILE_DELIMITERS, check_web_file_url

from .. import csv_shape
from . import signin
from .base import Connector, Field, TestResult
from .network import UnsafeHostError, get_following_redirects

TIMEOUT_SECONDS = 30
# The test reads the start of the file; a preview reads at most this much.
TEST_BYTES = 64 * 1024
MAX_PREVIEW_BYTES = 5 * 1024 * 1024
WEB_PAGE_HINT = (
    "The address answered with a web page, not a CSV file. For a Google Sheet, use File > Share > "
    "Publish to web, choose the sheet and Comma-separated values (.csv), and paste that link."
)


class WebFileConnector(Connector):
    type = "web_file"
    label = "CSV file at a web address"
    category = "files"
    description = "Read a CSV file from a link: a Google Sheet published as CSV, an open data portal, a file on GitHub."
    fields = (
        Field(
            "url",
            "File address",
            kind="url",
            placeholder="https://docs.google.com/spreadsheets/d/e/…/pub?output=csv",
            help="The link that downloads the CSV file. Redirects to other public https hosts are followed.",
        ),
        *signin.fields((signin.AUTH_NONE, signin.AUTH_API_KEY, signin.AUTH_BEARER, signin.AUTH_BASIC)),
    )

    def validate(self, config, secrets):
        try:
            check_web_file_url(config.get("url"))
        except ValueError as invalid:
            return {"url": str(invalid)}
        return {}

    def summary(self, config):
        parts = urlsplit(config.get("url", ""))
        name = parts.path.rstrip("/").rsplit("/", 1)[-1]
        return f"{parts.netloc} · {name}" if name else parts.netloc

    def _download(self, values, max_bytes):
        """``(text, complete, None)``, or ``(None, None, TestResult)`` explaining a refusal."""
        try:
            headers, params, auth = signin.request_auth(values, settings.WEB_FILE_ALLOWED_HOSTS)
            response, body = get_following_redirects(
                values["url"],
                settings.WEB_FILE_ALLOWED_HOSTS,
                max_bytes,
                TIMEOUT_SECONDS,
                headers={"Accept": "text/csv, text/plain, */*", **headers},
                params=params,
                auth=auth,
            )
        except UnsafeHostError as refused:
            return None, None, TestResult(False, str(refused))
        except requests.Timeout:
            return None, None, TestResult(False, f"The file did not arrive within {TIMEOUT_SECONDS} seconds.")
        except requests.RequestException:
            return None, None, TestResult(False, "Could not reach the file's address. Check the link.")
        if response.status_code in (401, 403):
            return (
                None,
                None,
                TestResult(False, f"The address refused the sign-in details (HTTP {response.status_code})."),
            )
        if not 200 <= response.status_code < 300:
            return None, None, TestResult(False, f"The file's address answered HTTP {response.status_code}.")
        text = body[:max_bytes].decode("utf-8", errors="replace")
        content_type = (response.headers.get("Content-Type") or "").lower()
        if content_type.startswith("text/html") or text.lstrip()[:1] == "<":
            return None, None, TestResult(False, WEB_PAGE_HINT)
        return text, len(body) <= max_bytes, None

    def test(self, values):
        text, complete, refusal = self._download(values, TEST_BYTES)
        if refusal:
            return refusal
        shape = csv_shape.describe(text, complete=complete)
        if not shape["header"]:
            return TestResult(False, "The file is empty.")
        shown = ", ".join(shape["header"][:6]) + ("…" if len(shape["header"]) > 6 else "")
        return TestResult(True, f"Connected. A CSV file with {len(shape['header'])} columns: {shown}.")

    def sample(self, values, delimiter="auto"):
        """Read the start of the file and describe it, for the pipeline wizard."""
        if delimiter not in WEB_FILE_DELIMITERS:
            return TestResult(False, "Choose a delimiter: auto, comma, semicolon, tab or pipe.")
        text, complete, refusal = self._download(values, MAX_PREVIEW_BYTES)
        if refusal:
            return refusal
        shape = csv_shape.describe(text, delimiter, complete=complete)
        if not shape["columns"]:
            return TestResult(False, "No columns were found in the file's first line.")
        rows = f"{shape['rowCount']} rows" if complete else f"more than {shape['rowCount']} rows"
        return TestResult(True, f"Found {len(shape['columns'])} columns and {rows}.", shape)

    def hop_variables(self, values):
        """What the web CSV template's download step signs in with (SM_CONN_<key>_...)."""
        return signin.hop_variables({**values, "base_url": values["url"]})

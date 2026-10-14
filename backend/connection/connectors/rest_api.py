import json
from urllib.parse import urlsplit

import requests
from django.conf import settings

from utils.update_hpl_file import API_FIELD_PATH, check_api_request

from .. import json_shape
from . import signin
from .base import Connector, Field, TestResult
from .network import UnsafeHostError, check_https_url

TIMEOUT_SECONDS = signin.TIMEOUT_SECONDS
# A preview reads at most this much of an answer; the pipeline reads it all.
MAX_PREVIEW_BYTES = 5 * 1024 * 1024


class RestApiConnector(Connector):
    type = "rest_api"
    label = "REST API"
    category = "api"
    description = "Read rows from any JSON API, such as WHO GHO, KoboToolbox or your own services."
    fields = (
        Field(
            "base_url",
            "Base URL",
            kind="url",
            placeholder="https://ghoapi.azureedge.net/api/",
            help="The address every path of this API starts with.",
        ),
        *signin.fields(
            (signin.AUTH_NONE, signin.AUTH_API_KEY, signin.AUTH_BEARER, signin.AUTH_BASIC, signin.AUTH_OAUTH)
        ),
        Field(
            "test_path",
            "Path to test",
            required=False,
            placeholder="health",
            help="A cheap path under the base URL that answers when the sign-in works. Empty tests the base URL.",
        ),
    )

    def validate(self, config, secrets):
        errors = {}
        for key in ("base_url", "token_url"):
            value = config.get(key)
            if value and urlsplit(value).scheme != "https":
                errors[key] = "The URL must start with https://."
        base = urlsplit(config.get("base_url", ""))
        if base.query or base.fragment:
            errors["base_url"] = "The base URL cannot hold ? or #; queries belong to each pipeline."
        try:
            check_api_request(config.get("test_path"), "")
        except ValueError as invalid:
            errors["test_path"] = str(invalid)
        return errors

    def summary(self, config):
        return urlsplit(config.get("base_url", "")).netloc

    def _url(self, values, path, query=""):
        base = values["base_url"]
        url = (base if base.endswith("/") else base + "/") + path
        return f"{url}?{query}" if query else url

    def _get(self, values, path, query=""):
        """``(response, body, None)``, or ``(None, None, TestResult)`` explaining a refusal."""
        try:
            check_https_url(values["base_url"], settings.REST_API_ALLOWED_HOSTS)
            headers, params, auth = signin.request_auth(values, settings.REST_API_ALLOWED_HOSTS)
        except (UnsafeHostError, PermissionError) as refused:
            return None, None, TestResult(False, str(refused))
        except requests.RequestException:
            return None, None, TestResult(False, "Could not reach the token URL.")
        try:
            response = requests.get(
                self._url(values, path, query),
                headers={"Accept": "application/json", **headers},
                params=params,
                auth=auth,
                timeout=TIMEOUT_SECONDS,
                allow_redirects=False,
                stream=True,
            )
            body = response.raw.read(MAX_PREVIEW_BYTES + 1, decode_content=True)
            response.close()
        except requests.Timeout:
            return None, None, TestResult(False, f"The API did not answer within {TIMEOUT_SECONDS} seconds.")
        except requests.RequestException:
            return None, None, TestResult(False, "Could not reach the API. Check the URL.")
        if response.status_code in (401, 403):
            return None, None, TestResult(False, f"The API refused the sign-in details (HTTP {response.status_code}).")
        if 300 <= response.status_code < 400:
            return (
                None,
                None,
                TestResult(False, f"The API redirects (HTTP {response.status_code}); use the final address."),
            )
        if not 200 <= response.status_code < 300:
            return None, None, TestResult(False, f"The API answered HTTP {response.status_code}.")
        return response, body, None

    def test(self, values):
        path = values.get("test_path") or ""
        response, body, refusal = self._get(values, path)
        if refusal:
            return refusal
        kind = (response.headers.get("Content-Type") or "").split(";")[0].strip() or "unknown content"
        return TestResult(True, f"Connected. /{path} answered HTTP {response.status_code} ({kind}).")

    def sample(self, values, path, query, rows_path=None):
        """Read one answer and describe it, for the pipeline wizard.

        ``rows_path`` picks another list of the answer than the longest.
        """
        try:
            path, query = check_api_request(path, query)
        except ValueError as invalid:
            return TestResult(False, str(invalid))
        if rows_path and not API_FIELD_PATH.match(rows_path):
            return TestResult(False, "The rows path must look like data.items.")
        _, body, refusal = self._get(values, path, query)
        if refusal:
            return refusal
        if len(body) > MAX_PREVIEW_BYTES:
            return TestResult(
                False, "The answer is larger than 5 MB, too large to preview. Add a filter or a page size to the query."
            )
        try:
            answer = json.loads(body)
        except ValueError:
            return TestResult(False, "The API answered, but not with JSON.")
        shape = json_shape.describe(answer, rows_path or None)
        if shape["rowLists"] and shape["rowCount"]:
            where = f"at {shape['rowsPath']}" if shape["rowsPath"] else "at the top of the answer"
            message = f"Found {shape['rowCount']} rows {where}."
        else:
            message = "The API answered, but no list of rows was found."
        return TestResult(True, message, shape)

    def hop_variables(self, values):
        """What the API template's fetch step signs in with (SM_CONN_<key>_...)."""
        return signin.hop_variables(values)

from urllib.parse import urljoin, urlsplit

import requests
from django.conf import settings

from utils.update_hpl_file import dhis2_api_root

from .base import Connector, Field, TestResult
from .network import UnsafeHostError, check_https_url

TIMEOUT_SECONDS = 15

# The names a generated pipeline reads the login through. The Hop REST
# transform resolves variables in its login and password, so the .hpl keeps
# only these references and the values arrive with each run.
USERNAME_VARIABLE = "SM_CONN_USERNAME"
PASSWORD_VARIABLE = "SM_CONN_PASSWORD"


class DHIS2Connector(Connector):
    type = "dhis2"
    label = "DHIS2"
    category = "health"
    description = "Read aggregate data from a DHIS2 server through its analytics API."
    fields = (
        Field(
            "base_url",
            "Server URL",
            kind="url",
            placeholder="https://dhis2.example.org",
            help="The address you open DHIS2 at. A trailing /api/ is fine.",
        ),
        Field("username", "Username"),
        Field("password", "Password", kind="password", secret=True),
    )

    def validate(self, config, secrets):
        try:
            dhis2_api_root(config["base_url"])
        except ValueError as invalid:
            return {"base_url": str(invalid)}
        if urlsplit(config["base_url"]).scheme != "https":
            return {"base_url": "The server URL must start with https://."}
        return {}

    def summary(self, config):
        return urlsplit(config.get("base_url", "")).netloc

    def test(self, values):
        base_url = values["base_url"]
        try:
            check_https_url(base_url, settings.DHIS2_ALLOWED_HOSTS)
        except UnsafeHostError as refused:
            return TestResult(False, str(refused))

        url = urljoin(dhis2_api_root(base_url), "api/system/info.json")
        try:
            response = requests.get(
                url,
                auth=(values["username"], values["password"]),
                timeout=TIMEOUT_SECONDS,
                allow_redirects=False,
                headers={"Accept": "application/json"},
            )
        except requests.Timeout:
            return TestResult(False, f"DHIS2 did not answer within {TIMEOUT_SECONDS} seconds.")
        except requests.RequestException:
            return TestResult(False, "Could not reach the DHIS2 server. Check the URL.")

        if response.status_code in (401, 403):
            return TestResult(False, "DHIS2 rejected the username or password.")
        if 300 <= response.status_code < 400:
            return TestResult(False, "DHIS2 redirected the request. Use the server's final https address.")
        if response.status_code != 200:
            return TestResult(False, f"DHIS2 answered with HTTP {response.status_code}.")
        try:
            info = response.json()
        except ValueError:
            return TestResult(False, "The server answered, but not like a DHIS2 server.")

        version = info.get("version") or "unknown version"
        system_name = info.get("systemName")
        message = f"Connected to DHIS2 {version}"
        if system_name:
            message += f" ({system_name})"
        return TestResult(True, message + ".", {"version": version, "systemName": system_name})

    def hop_variables(self, values):
        return {USERNAME_VARIABLE: values["username"], PASSWORD_VARIABLE: values["password"]}

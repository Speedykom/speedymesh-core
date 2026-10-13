from urllib.parse import urljoin, urlsplit

import requests
from django.conf import settings

from .base import Connector, Field, TestResult
from .network import UnsafeHostError, check_https_url

TIMEOUT_SECONDS = 15

AUTH_NONE = "none"
AUTH_BASIC = "basic"
AUTH_BEARER = "bearer"
AUTH_OAUTH = "oauth_client_credentials"


class FHIRConnector(Connector):
    type = "fhir"
    label = "FHIR server"
    category = "health"
    description = "Read resources from a FHIR R4 server."
    fields = (
        Field(
            "base_url",
            "Server base URL",
            kind="url",
            placeholder="https://hapi.fhir.org/baseR4",
            help="The FHIR base, the address that /metadata is under.",
        ),
        Field(
            "auth_type",
            "Sign-in method",
            kind="select",
            default=AUTH_NONE,
            options=(
                (AUTH_NONE, "No sign-in"),
                (AUTH_BASIC, "Username and password"),
                (AUTH_BEARER, "Access token"),
                (AUTH_OAUTH, "OAuth client credentials"),
            ),
        ),
        Field("username", "Username", show_if={"auth_type": (AUTH_BASIC,)}),
        Field("password", "Password", kind="password", secret=True, show_if={"auth_type": (AUTH_BASIC,)}),
        Field("token", "Access token", kind="password", secret=True, show_if={"auth_type": (AUTH_BEARER,)}),
        Field(
            "token_url",
            "Token URL",
            kind="url",
            placeholder="https://auth.example.org/oauth2/token",
            show_if={"auth_type": (AUTH_OAUTH,)},
        ),
        Field("client_id", "Client ID", show_if={"auth_type": (AUTH_OAUTH,)}),
        Field("client_secret", "Client secret", kind="password", secret=True, show_if={"auth_type": (AUTH_OAUTH,)}),
        Field("scope", "Scope", required=False, placeholder="system/*.read", show_if={"auth_type": (AUTH_OAUTH,)}),
    )

    def validate(self, config, secrets):
        errors = {}
        for key in ("base_url", "token_url"):
            value = config.get(key)
            if value and urlsplit(value).scheme != "https":
                errors[key] = "The URL must start with https://."
        return errors

    def summary(self, config):
        return urlsplit(config.get("base_url", "")).netloc

    def _base(self, values):
        base = values["base_url"]
        return base if base.endswith("/") else base + "/"

    def auth_headers(self, values):
        """Headers that authenticate a request, fetching an OAuth token if needed."""
        auth_type = values.get("auth_type", AUTH_NONE)
        if auth_type == AUTH_BEARER:
            return {"Authorization": f"Bearer {values['token']}"}
        if auth_type == AUTH_OAUTH:
            check_https_url(values["token_url"], settings.FHIR_ALLOWED_HOSTS)
            data = {"grant_type": "client_credentials"}
            if values.get("scope"):
                data["scope"] = values["scope"]
            response = requests.post(
                values["token_url"],
                data=data,
                auth=(values["client_id"], values["client_secret"]),
                timeout=TIMEOUT_SECONDS,
                allow_redirects=False,
            )
            if response.status_code != 200:
                raise PermissionError("The token URL refused the client ID or secret.")
            token = (response.json() or {}).get("access_token")
            if not token:
                raise PermissionError("The token URL answered without an access token.")
            return {"Authorization": f"Bearer {token}"}
        return {}

    def test(self, values):
        try:
            check_https_url(values["base_url"], settings.FHIR_ALLOWED_HOSTS)
            headers = {"Accept": "application/fhir+json", **self.auth_headers(values)}
        except UnsafeHostError as refused:
            return TestResult(False, str(refused))
        except PermissionError as refused:
            return TestResult(False, str(refused))
        except requests.RequestException:
            return TestResult(False, "Could not reach the token URL.")

        auth = None
        if values.get("auth_type") == AUTH_BASIC:
            auth = (values["username"], values["password"])
        try:
            response = requests.get(
                urljoin(self._base(values), "metadata"),
                headers=headers,
                auth=auth,
                timeout=TIMEOUT_SECONDS,
                allow_redirects=False,
            )
        except requests.Timeout:
            return TestResult(False, f"The FHIR server did not answer within {TIMEOUT_SECONDS} seconds.")
        except requests.RequestException:
            return TestResult(False, "Could not reach the FHIR server. Check the URL.")

        if response.status_code in (401, 403):
            return TestResult(False, "The FHIR server refused the sign-in details.")
        if response.status_code != 200:
            return TestResult(False, f"The FHIR server answered /metadata with HTTP {response.status_code}.")
        try:
            statement = response.json()
        except ValueError:
            return TestResult(False, "The server answered, but not with a FHIR CapabilityStatement.")
        if statement.get("resourceType") != "CapabilityStatement":
            return TestResult(False, "The server answered, but not with a FHIR CapabilityStatement.")

        version = statement.get("fhirVersion") or "unknown version"
        software = (statement.get("software") or {}).get("name")
        resource_types = sorted(
            {r.get("type") for rest in statement.get("rest") or [] for r in rest.get("resource") or [] if r.get("type")}
        )
        message = f"Connected to FHIR {version}"
        if software:
            message += f" ({software})"
        message += f". {len(resource_types)} resource types available."
        return TestResult(
            True, message, {"fhirVersion": version, "software": software, "resourceTypes": resource_types}
        )

    def hop_variables(self, values):
        """What the FHIR template's fetch step signs in with (SM_CONN_<key>_...)."""
        auth_type = values.get("auth_type", AUTH_NONE)
        variables = {"SM_CONN_BASE_URL": values["base_url"], "SM_CONN_AUTH_TYPE": auth_type}
        if auth_type == AUTH_BASIC:
            variables.update(SM_CONN_USERNAME=values["username"], SM_CONN_PASSWORD=values["password"])
        elif auth_type == AUTH_BEARER:
            variables["SM_CONN_TOKEN"] = values["token"]
        elif auth_type == AUTH_OAUTH:
            variables.update(
                SM_CONN_TOKEN_URL=values["token_url"],
                SM_CONN_CLIENT_ID=values["client_id"],
                SM_CONN_CLIENT_SECRET=values["client_secret"],
                SM_CONN_SCOPE=values.get("scope") or "",
            )
        return variables

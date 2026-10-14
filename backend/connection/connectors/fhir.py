from urllib.parse import urljoin, urlsplit

import requests
from django.conf import settings

from . import signin
from .base import Connector, Field, TestResult
from .network import UnsafeHostError, check_https_url

TIMEOUT_SECONDS = signin.TIMEOUT_SECONDS

AUTH_NONE = signin.AUTH_NONE
AUTH_BASIC = signin.AUTH_BASIC
AUTH_BEARER = signin.AUTH_BEARER
AUTH_OAUTH = signin.AUTH_OAUTH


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
        *signin.fields((AUTH_NONE, AUTH_BASIC, AUTH_BEARER, AUTH_OAUTH), scope_placeholder="system/*.read"),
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

    def test(self, values):
        try:
            check_https_url(values["base_url"], settings.FHIR_ALLOWED_HOSTS)
            headers, params, auth = signin.request_auth(values, settings.FHIR_ALLOWED_HOSTS)
        except UnsafeHostError as refused:
            return TestResult(False, str(refused))
        except PermissionError as refused:
            return TestResult(False, str(refused))
        except requests.RequestException:
            return TestResult(False, "Could not reach the token URL.")

        try:
            response = requests.get(
                urljoin(self._base(values), "metadata"),
                headers={"Accept": "application/fhir+json", **headers},
                params=params,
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
        return signin.hop_variables(values)

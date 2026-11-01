import json
import time
from urllib.parse import urlsplit

import requests
import urllib3
from django.conf import settings

from . import signin
from .base import Connector, Field, TestResult
from .network import UnsafeHostError, check_https_url

TIMEOUT_SECONDS = signin.TIMEOUT_SECONDS
MAX_SNAPSHOT_PAGE_BYTES = 5 * 1024 * 1024
SUPPORTED_SCHEMA_VERSIONS = frozenset({1})


def standard_https_port(url):
    """Whether ``url`` uses https's own port: the allowlist names hosts, not ports."""
    try:
        return urlsplit(url).port in (None, 443)
    except ValueError:
        return False


def normalized_base_url(url):
    """``url`` as it is compared: trimmed, without trailing slashes."""
    return str(url or "").strip().rstrip("/")


def check_adhmat_https_url(url, allowed_hosts):
    """Validate an ADHMAT publisher against an explicit-host allowlist."""
    if "*" in {str(host).strip().lower() for host in allowed_hosts}:
        raise UnsafeHostError("ADHMAT_ALLOWED_HOSTS requires explicit publisher hostnames; '*' is refused.")
    if not standard_https_port(url):
        raise UnsafeHostError("The ADHMAT address must use the standard https port 443.")
    return check_https_url(url, allowed_hosts)


def read_body(response, max_bytes, deadline_seconds):
    """At most ``max_bytes + 1`` bytes of the body, or None once the deadline passes.

    ``read1`` returns as soon as any bytes arrive, so the overall deadline is
    checked between reads and a publisher cannot trickle a page for longer;
    a single read is still bounded by the request's socket timeout. The body
    is requested without content encoding, so nothing is decoded here.
    """
    deadline = time.monotonic() + deadline_seconds
    body = bytearray()
    while len(body) <= max_bytes:
        if time.monotonic() > deadline:
            return None
        chunk = response.raw.read1(64 * 1024)
        if not chunk:
            break
        body.extend(chunk[: max_bytes + 1 - len(body)])
    if time.monotonic() > deadline:
        return None
    return bytes(body)


def supported_schema_version(value):
    """A JSON number equal to a supported version; ``true`` is not a number here."""
    return isinstance(value, (int, float)) and not isinstance(value, bool) and value in SUPPORTED_SCHEMA_VERSIONS


class ADHMATConnector(Connector):
    type = "adhmat"
    label = "ADHMAT"
    category = "health"
    description = "Read published maturity assessment snapshots from ADHMAT."
    fields = (
        Field(
            "base_url",
            "ADHMAT address",
            kind="url",
            placeholder="https://adhmat.example.org",
            help="The address of the ADHMAT deployment that issued the share.",
        ),
        Field(
            "share_credential",
            "Share credential",
            kind="password",
            secret=True,
            placeholder="shr_...",
            help="The credential issued by the publishing ADHMAT tenant.",
        ),
        Field(
            "publisher_id",
            "Expected publisher ID",
            help="The stable publisher ID shown by the publishing ADHMAT deployment.",
        ),
        Field(
            "tenant_code",
            "Expected tenant code",
            help="The tenant code whose published results this connection accepts.",
        ),
    )

    def validate(self, config, secrets):
        errors = {}
        base_url = config.get("base_url", "")
        parsed = urlsplit(base_url)
        if parsed.scheme != "https":
            errors["base_url"] = "The URL must start with https://."
            return errors
        if parsed.query or parsed.fragment:
            errors["base_url"] = "The ADHMAT address cannot hold ? or #."
            return errors
        if parsed.username or parsed.password:
            errors["base_url"] = "Put the share credential in its own field, not in the address."
            return errors
        if not standard_https_port(base_url):
            errors["base_url"] = "The ADHMAT address must use the standard https port 443."
            return errors
        try:
            check_adhmat_https_url(base_url, settings.ADHMAT_ALLOWED_HOSTS)
        except UnsafeHostError as refused:
            errors["base_url"] = str(refused)
        return errors

    def summary(self, config):
        return urlsplit(config.get("base_url", "")).netloc

    @staticmethod
    def _snapshot_url(base_url):
        return f"{base_url.rstrip('/')}/api/shared/v1/snapshot"

    def test(self, values):
        try:
            check_adhmat_https_url(values["base_url"], settings.ADHMAT_ALLOWED_HOSTS)
        except UnsafeHostError as refused:
            return TestResult(False, str(refused))

        try:
            response = requests.get(
                self._snapshot_url(values["base_url"]),
                headers={
                    "Accept": "application/json",
                    "Accept-Encoding": "identity",
                    "Authorization": f"Bearer {values['share_credential']}",
                },
                params={"format": "json"},
                timeout=TIMEOUT_SECONDS,
                allow_redirects=False,
                stream=True,
            )
            try:
                body = read_body(response, MAX_SNAPSHOT_PAGE_BYTES, TIMEOUT_SECONDS)
            finally:
                response.close()
        except (requests.Timeout, urllib3.exceptions.TimeoutError):
            return TestResult(False, f"ADHMAT did not answer within {TIMEOUT_SECONDS} seconds.")
        except (requests.RequestException, urllib3.exceptions.HTTPError):
            # read1 raises urllib3's own errors, which requests does not wrap.
            return TestResult(False, "Could not reach ADHMAT. Check the address.")
        if body is None:
            return TestResult(False, f"ADHMAT did not send the first page within {TIMEOUT_SECONDS} seconds.")

        if response.status_code in (401, 403):
            return TestResult(False, "ADHMAT refused the share credential.")
        if 300 <= response.status_code < 400:
            return TestResult(False, f"ADHMAT redirects (HTTP {response.status_code}); use the final address.")
        if not 200 <= response.status_code < 300:
            return TestResult(False, f"ADHMAT answered HTTP {response.status_code}.")
        if len(body) > MAX_SNAPSHOT_PAGE_BYTES:
            return TestResult(False, "The first snapshot page is larger than 5 MB.")
        try:
            page = json.loads(body)
        except (TypeError, ValueError):
            return TestResult(False, "ADHMAT answered, but not with a JSON snapshot page.")
        if not isinstance(page, dict):
            return TestResult(False, "ADHMAT answered, but not with a JSON snapshot page.")

        schema_version = page.get("schema_version")
        if not supported_schema_version(schema_version):
            return TestResult(False, f"ADHMAT uses unsupported snapshot schema version {schema_version!r}.")
        schema_version = int(schema_version)
        rows = page.get("rows")
        if not isinstance(rows, list):
            return TestResult(False, "The ADHMAT snapshot page has no rows list.")
        for row in rows:
            if not isinstance(row, dict) or not supported_schema_version(row.get("schema_version")):
                return TestResult(False, "An ADHMAT snapshot row has an unsupported schema version.")
            if row.get("publisher_id") != values["publisher_id"]:
                return TestResult(False, "The ADHMAT snapshot publisher does not match the expected publisher ID.")
            if row.get("tenant_code") != values["tenant_code"]:
                return TestResult(False, "The ADHMAT snapshot tenant does not match the expected tenant code.")

        message = f"Connected to ADHMAT snapshot schema {schema_version}."
        message += f" The first page contains {len(rows)} row(s)." if rows else " The snapshot is empty."
        return TestResult(
            True,
            message,
            {
                "schemaVersion": schema_version,
                "publisherId": values["publisher_id"],
                "tenantCode": values["tenant_code"],
                "rowCount": len(rows),
            },
        )

    def hop_variables(self, values):
        return {
            "SM_CONN_BASE_URL": values["base_url"],
            "SM_CONN_SHARE_CREDENTIAL": values["share_credential"],
            "SM_CONN_PUBLISHER_ID": values["publisher_id"],
            "SM_CONN_TENANT_CODE": values["tenant_code"],
        }

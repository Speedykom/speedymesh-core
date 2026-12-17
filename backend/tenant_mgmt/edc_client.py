import logging
from dataclasses import dataclass

import requests
from django.conf import settings
from tenacity import retry, retry_if_exception_type, stop_after_attempt, wait_exponential

logger = logging.getLogger(__name__)

_RETRYABLE_ERRORS = (requests.ConnectionError, requests.Timeout)
_retry_network_errors = retry(
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=0.5, max=4),
    retry=retry_if_exception_type(_RETRYABLE_ERRORS),
    reraise=True,
)


class EdcClientError(Exception):
    """Raised when a call to IdentityHub or IssuerService fails."""

    def __init__(self, message, status_code=None):
        super().__init__(message)
        self.status_code = status_code


@_retry_network_errors
def provision_tenant(tenant_id: str, org_name: str, claims: dict, did: str | None = None) -> dict:
    """Provisions a DID and requests a Verifiable Credential for a tenant via the
    tenant-provisioning-bridge extension running inside IdentityHub. ``did`` asks for that exact DID (public
    DIDs, SPEED-1827); left out, IdentityHub makes it from its own template.
    """
    url = f"{settings.IDENTITYHUB_BASE_URL}/v1beta/tenant-provisioning"
    headers = {"x-api-key": settings.IDENTITYHUB_ADMIN_API_KEY}
    body = {"tenantId": tenant_id, "tenantName": org_name, "claims": claims}
    if did:
        body["did"] = did
    try:
        response = requests.post(url, json=body, headers=headers, timeout=30)
        response.raise_for_status()
    except requests.RequestException as exc:
        raise EdcClientError(f"Tenant provisioning request failed: {exc}") from exc
    return response.json()


@_retry_network_errors
def get_credential_status(status_url: str, api_key: str) -> dict:
    """Polls IdentityHub's existing credential-request status endpoint."""
    url = status_url if status_url.startswith("http") else f"{settings.IDENTITYHUB_BASE_URL}{status_url}"
    try:
        response = requests.get(url, headers={"x-api-key": api_key}, timeout=15)
        response.raise_for_status()
    except requests.RequestException as exc:
        raise EdcClientError(f"Credential status request failed: {exc}") from exc
    return response.json()


class IssuerNotConfiguredError(EdcClientError):
    """The credential was issued by an issuer this deployment is no longer set up to reach (SPEED-1850)."""

    def __init__(self, issuer_url):
        super().__init__(
            f"The credential was issued by {issuer_url}, which is neither the current nor the previous issuer"
        )
        self.issuer_url = issuer_url


@dataclass(frozen=True)
class Issuer:
    base_url: str
    admin_api_key: str
    participant_id: str


def current_issuer() -> Issuer:
    return Issuer(
        settings.ISSUERSERVICE_BASE_URL,
        settings.ISSUERSERVICE_ADMIN_API_KEY,
        settings.ISSUERSERVICE_PLATFORM_PARTICIPANT_ID,
    )


def previous_issuer() -> Issuer | None:
    """The issuer a deployment is moving away from, kept until its credentials are revoked (SPEED-1850). ``None``
    outside a move."""
    if not settings.ISSUERSERVICE_PREVIOUS_BASE_URL:
        return None
    return Issuer(
        settings.ISSUERSERVICE_PREVIOUS_BASE_URL,
        settings.ISSUERSERVICE_PREVIOUS_ADMIN_API_KEY,
        settings.ISSUERSERVICE_PREVIOUS_PLATFORM_PARTICIPANT_ID,
    )


def _same_address(a: str, b: str) -> bool:
    return a.rstrip("/") == b.rstrip("/")


def issuer_for(issuer_url: str) -> Issuer:
    """The configured issuer at ``issuer_url``: the current one or, during a move, the previous one (SPEED-1850).

    Empty is a credential from before issuers were recorded. It was issued by the issuer this deployment had then: the
    previous one while a move is under way (moving is only possible from this change on), the current one otherwise."""
    current = current_issuer()
    if not issuer_url:
        return previous_issuer() or current
    for issuer in (current, previous_issuer()):
        if issuer is not None and _same_address(issuer.base_url, issuer_url):
            return issuer
    raise IssuerNotConfiguredError(issuer_url)


def is_current_issuer(issuer_url: str) -> bool:
    return bool(issuer_url) and _same_address(issuer_url, settings.ISSUERSERVICE_BASE_URL)


@_retry_network_errors
def find_credential_resource_id(tenant_did: str, issuer_url: str = "") -> str | None:
    """Looks up the VerifiableCredentialResource id IssuerService assigned to a
    tenant's issued credential, needed by revoke_credential().

    ``issuer_url`` is the issuer the credential was requested from (SPEED-1850): during a move to a new issuer, a
    credential requested before the switch is only known to the previous one. Empty: see ``issuer_for``.
    """
    issuer = issuer_for(issuer_url)
    url = f"{issuer.base_url}/v1/participants/{issuer.participant_id}/credentials/query"
    headers = {"x-api-key": issuer.admin_api_key}
    body = {
        "filterExpression": [
            {"operandLeft": "credential.credentialSubject.id", "operator": "=", "operandRight": tenant_did}
        ]
    }
    try:
        response = requests.post(url, json=body, headers=headers, timeout=15)
        response.raise_for_status()
    except requests.RequestException as exc:
        raise EdcClientError(f"Credential lookup failed: {exc}") from exc
    results = response.json()
    return results[0]["id"] if results else None


@_retry_network_errors
def _revoke_at(issuer: Issuer, credential_resource_id: str) -> None:
    url = f"{issuer.base_url}/v1/participants/{issuer.participant_id}/credentials/{credential_resource_id}/revoke"
    try:
        response = requests.post(url, headers={"x-api-key": issuer.admin_api_key}, timeout=15)
        response.raise_for_status()
    except requests.RequestException as exc:
        status_code = exc.response.status_code if exc.response is not None else None
        raise EdcClientError(f"Credential revoke failed: {exc}", status_code=status_code) from exc


def revoke_credential(credential_resource_id: str, issuer_url: str = "") -> None:
    """Revokes an issued credential via IssuerService's existing, fully-implemented
    revoke endpoint. This is what backs the dashboard's "Suspend" action -- suspend/
    resume proper is not implemented upstream, revoke is (see plan decision 1).

    ``issuer_url`` is the issuer that issued the credential. While a deployment moves to a new issuer, members still
    hold credentials from the old one, so the revoke goes to whichever of the current and the previous issuer issued
    it (SPEED-1850). Empty, for a credential from before the issuer was recorded, the issuer it came from is asked first
    (the previous one during a move, see ``issuer_for``), then the current one if the previous one does not know it.
    """
    if issuer_url:
        _revoke_at(issuer_for(issuer_url), credential_resource_id)
        return
    current, previous = current_issuer(), previous_issuer()
    first, then = (previous, current) if previous is not None else (current, None)
    try:
        _revoke_at(first, credential_resource_id)
    except EdcClientError as exc:
        if then is None or exc.status_code not in (400, 404):
            raise
        _revoke_at(then, credential_resource_id)

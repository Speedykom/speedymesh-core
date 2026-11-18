import logging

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


@_retry_network_errors
def find_credential_resource_id(tenant_did: str) -> str | None:
    """Looks up the VerifiableCredentialResource id IssuerService assigned to a
    tenant's issued credential, needed by revoke_credential().
    """
    url = (
        f"{settings.ISSUERSERVICE_BASE_URL}/v1/participants/"
        f"{settings.ISSUERSERVICE_PLATFORM_PARTICIPANT_ID}/credentials/query"
    )
    headers = {"x-api-key": settings.ISSUERSERVICE_ADMIN_API_KEY}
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
def revoke_credential(credential_resource_id: str) -> None:
    """Revokes an issued credential via IssuerService's existing, fully-implemented
    revoke endpoint. This is what backs the dashboard's "Suspend" action -- suspend/
    resume proper is not implemented upstream, revoke is (see plan decision 1)."""
    url = (
        f"{settings.ISSUERSERVICE_BASE_URL}/v1/participants/"
        f"{settings.ISSUERSERVICE_PLATFORM_PARTICIPANT_ID}/credentials/"
        f"{credential_resource_id}/revoke"
    )
    headers = {"x-api-key": settings.ISSUERSERVICE_ADMIN_API_KEY}
    try:
        response = requests.post(url, headers=headers, timeout=15)
        response.raise_for_status()
    except requests.RequestException as exc:
        raise EdcClientError(f"Credential revoke failed: {exc}") from exc

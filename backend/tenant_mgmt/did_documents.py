"""The public DID document endpoint (SPEED-1827).

An outside partner resolves ``did:web:did.mines.example.org`` by fetching ``https://did.mines.example.org/.well-known/did.json``.
The frontend proxy answers that one path on a DID host and nothing else, rewriting it to
``/api/did-resolve/<host>/did.json`` (or ``/api/did-resolve/<host>/<slug>/did.json`` on the fallback domain) here.
The view needs no token: a DID document is public by design. It serves a document only for a DID this host owns.

A tenant's document comes from IdentityHub, which holds its keys, with IdentityHub's own name for the tenant
replaced by the public DID. The host's own document is built from the policy signing key, so the verification
method that policy proofs name (``<OPERATOR_DID>#policy-signing-key``) resolves.
"""

import json
import logging

import requests
from django.conf import settings
from django.core.cache import cache
from django.http import HttpResponse, JsonResponse
from django.views.decorators.http import require_GET

from utils.policy_signing import _load_signing_key

from .dids import did_location, operator_host
from .models import SovereignTenant

logger = logging.getLogger(__name__)

_NOT_FOUND = {"detail": "Not found."}

DID_CONTENT_TYPE = "application/did+json"
DOCUMENT_CACHE_SECONDS = 60
_SERVED_STATUSES = (SovereignTenant.PROVISIONING_ACTIVE, SovereignTenant.PROVISIONING_SUSPENDED)


def operator_document() -> dict | None:
    key = _load_signing_key()
    if key is None:
        return None
    did = settings.OPERATOR_DID
    method = f"{did}#policy-signing-key"
    jwk = key.export_public(as_dict=True)
    jwk.pop("kid", None)
    return {
        "@context": ["https://www.w3.org/ns/did/v1", "https://w3id.org/security/jwk/v1"],
        "id": did,
        "verificationMethod": [{"id": method, "type": "JsonWebKey2020", "controller": did, "publicKeyJwk": jwk}],
        "authentication": [method],
        "assertionMethod": [method],
    }


def _tenant_document(tenant: SovereignTenant) -> dict:
    """The tenant's public document. Kept for a short time so that repeated hits on a known DID do not each cost an
    IdentityHub call; only a document that was fetched is kept, never a failure."""
    key = f"did-document:{tenant.did}:{tenant.identity_hub_participant_id}"
    document = cache.get(key)
    if document is None:
        document = _build_tenant_document(tenant)
        cache.set(key, document, DOCUMENT_CACHE_SECONDS)
    return document


def _build_tenant_document(tenant: SovereignTenant) -> dict:
    url = settings.IDENTITYHUB_DID_DOCUMENT_URL.format(participant_id=tenant.identity_hub_participant_id)
    try:
        response = requests.get(url, timeout=5)
        response.raise_for_status()
        document = response.json()
    except (requests.RequestException, ValueError) as exc:
        logger.error("DID document for tenant %s unavailable from IdentityHub: %s", tenant.id, exc)
        raise
    internal = document.get("id")
    if internal and internal != tenant.did:
        document = json.loads(json.dumps(document).replace(internal, tenant.did))
    # IdentityHub's own CredentialService address is internal: never published. The public one, if the deployment
    # has one, is the only CredentialService a partner sees.
    services = [s for s in document.get("service", []) if s.get("type") != "CredentialService"]
    template = settings.TENANT_DID_CREDENTIAL_SERVICE_TEMPLATE
    if template:
        services.append(
            {
                "id": f"{tenant.did}#credential-service",
                "type": "CredentialService",
                "serviceEndpoint": template.format(
                    participant_id=tenant.identity_hub_participant_id, host=did_location(tenant.did)[0]
                ),
            }
        )
    document["service"] = services
    return document


def _answer(document: dict) -> HttpResponse:
    response = HttpResponse(json.dumps(document), content_type=DID_CONTENT_TYPE)
    response["Cache-Control"] = "public, max-age=300"
    return response


@require_GET
def did_document(request, host, slug=""):
    host = host.lower()
    did = f"did:web:{host}" + (f":{slug}" if slug else "")
    location = did_location(did)
    if location is None:
        return JsonResponse(_NOT_FOUND, status=404)

    if did == settings.OPERATOR_DID and host == operator_host():
        document = operator_document()
        if document is None:
            return JsonResponse(_NOT_FOUND, status=404)
        return _answer(document)

    tenant = SovereignTenant.objects.filter(did=did, provisioning_status__in=_SERVED_STATUSES).first()
    if tenant is None or not tenant.identity_hub_participant_id:
        return JsonResponse(_NOT_FOUND, status=404)
    try:
        return _answer(_tenant_document(tenant))
    except (requests.RequestException, ValueError):
        return JsonResponse({"detail": "DID document temporarily unavailable."}, status=502)

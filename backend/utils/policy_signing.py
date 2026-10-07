"""
ODRL policy building and JWS signing for the Dataspace Adapter API.

Signing uses RS256 (RSA SHA-256) via jwcrypto. The private key is read from
settings.DATASPACE_SIGNING_KEY_PEM (PKCS#8 PEM). If that setting is empty,
policies are returned without a proof block — acceptable for development but
not for production deployments where consumers need to verify publisher identity.

The proof block follows the W3C JsonWebSignature2020 vocabulary:
  https://w3c.github.io/vc-jws-2020/
"""

import hashlib
import json
import logging
from datetime import datetime, timezone
from functools import lru_cache

from django.conf import settings

logger = logging.getLogger(__name__)


@lru_cache(maxsize=4)
def _key_from_pem(pem: str):
    """
    Parse a PEM into a jwcrypto JWK. Cached by PEM value: parsing an RSA key is
    CPU-heavy and the key is stable for the life of the process, so we parse it
    once instead of on every request. Keyed on the PEM (rather than a bare flag)
    so a rotated key is picked up correctly.
    """
    from jwcrypto import jwk

    try:
        return jwk.JWK.from_pem(pem.encode("utf-8"))
    except Exception:
        logger.exception("Failed to load DATASPACE_SIGNING_KEY_PEM — policies will be unsigned")
        return None


def _load_signing_key():
    """Return a jwcrypto JWK from settings.DATASPACE_SIGNING_KEY_PEM, or None."""
    pem = getattr(settings, "DATASPACE_SIGNING_KEY_PEM", "").strip()
    if not pem:
        return None
    return _key_from_pem(pem)


def build_odrl_policy(publication) -> dict:
    """
    Return the ODRL policy dict for a DataspacePublication.

    The document's uid is always the asset's policy URN, whether the policy
    came from storage or is synthesised, so a stored policy_content can never
    disagree with the policy_id the Adapter API derives from the asset
    (Adapter API contract §3.1/§3.3, SPEED-1267 review). Never the template
    ref.
    """
    from dataspace.policy_rules import policy_urn

    uid = policy_urn(publication.asset_id)
    if publication.policy_content:
        return {**publication.policy_content, "uid": uid}

    return {
        "@context": "http://www.w3.org/ns/odrl.jsonld",
        "@type": "Set",
        "uid": uid,
        "permission": [],
        "prohibition": [],
        "obligation": [],
    }


def sign_odrl_policy(policy_doc: dict) -> dict:
    """
    Return the policy document with a JsonWebSignature2020 proof block appended.

    The JWS payload is the canonical (sorted-keys, compact) serialisation of the
    document *without* the proof field, so consumers can re-derive the signed
    bytes and verify against the public key at:
      {OPERATOR_DID}#policy-signing-key

    Returns the document unchanged (no proof) when DATASPACE_SIGNING_KEY_PEM is
    not configured.
    """
    from jwcrypto import jws as jwslib

    key = _load_signing_key()
    if key is None:
        return policy_doc

    operator_did = getattr(settings, "OPERATOR_DID", "did:web:example.org")
    payload = _canonical_bytes(policy_doc)

    token = jwslib.JWS(payload)
    token.add_signature(key, protected=json.dumps({"alg": "RS256"}))
    jws_compact = token.serialize(compact=True)
    header_b64, _payload_b64, signature_b64 = jws_compact.split(".")
    detached_jws = f"{header_b64}..{signature_b64}"

    return {
        **policy_doc,
        "proof": {
            "type": "JsonWebSignature2020",
            "created": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "verificationMethod": f"{operator_did}#policy-signing-key",
            "jws": detached_jws,
        },
    }


def policy_etag(policy_doc: dict) -> str:
    """Strong ETag for a policy document (quoted hex digest of canonical form)."""
    digest = hashlib.sha256(_canonical_bytes(policy_doc)).hexdigest()[:32]
    return f'"{digest}"'


def _canonical_bytes(policy_doc: dict) -> bytes:
    """Stable serialisation of the policy document, excluding any proof field."""
    return json.dumps(
        {k: v for k, v in policy_doc.items() if k != "proof"},
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")

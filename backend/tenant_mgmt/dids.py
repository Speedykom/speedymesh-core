"""How a tenant's DID is named (ADR 2026-07-31 Decision 2, SPEED-1827).

A tenant that controls a domain is ``did:web:did.<domain>`` and resolves at ``https://did.<domain>/.well-known/did.json``
once the organization has pointed ``did.<domain>`` at the host. One that cannot get a DNS record is named under the
host's fallback domain and flagged as not portable. The templates and the fallback domain are per-deployment settings.
"""

import re

from django.conf import settings
from django.utils.text import slugify

from .models import SovereignTenant

# A DNS name with at least two labels, each 1-63 letters, digits or hyphens, none starting or ending with a hyphen.
_LABEL = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
_DOMAIN = re.compile(rf"^{_LABEL}(?:\.{_LABEL})+$")


class InvalidDidDomain(ValueError):
    pass


def normalize_did_domain(value) -> str:
    """The domain an organization controls, lowercased and checked. ``""`` means it has none (fallback tier)."""
    domain = (value or "").strip().lower().rstrip(".")
    if not domain:
        return ""
    if len(domain) > 253 or not _DOMAIN.fullmatch(domain):
        raise InvalidDidDomain("did_domain must be a domain name such as mines.example.org")
    return domain


def public_dids_enabled() -> bool:
    return bool(settings.TENANT_DID_FALLBACK_DOMAIN)


def _fallback_slug(org_name: str, tenant_id) -> str:
    slug = slugify(org_name)[:60].strip("-")
    taken = SovereignTenant.objects.exclude(pk=tenant_id)
    candidate = settings.TENANT_DID_TEMPLATE_FALLBACK.format(
        fallback_domain=settings.TENANT_DID_FALLBACK_DOMAIN, slug=slug
    )
    if not slug or taken.filter(did=candidate).exists():
        slug = f"{slug}-{str(tenant_id)[:8]}".strip("-")
    return slug


def requested_did(org_name: str, tenant_id, did_domain: str) -> str:
    """The DID the host asks IdentityHub to create for this tenant."""
    if did_domain:
        return settings.TENANT_DID_TEMPLATE_OWN_DOMAIN.format(domain=did_domain)
    return settings.TENANT_DID_TEMPLATE_FALLBACK.format(
        fallback_domain=settings.TENANT_DID_FALLBACK_DOMAIN, slug=_fallback_slug(org_name, tenant_id)
    )


def did_location(did: str):
    """``(host, slug)`` of the ``did:web`` DID, ``slug`` empty for a bare domain, or None for any other DID.

    ``did:web:host`` resolves at ``https://host/.well-known/did.json`` and ``did:web:host:slug`` at
    ``https://host/slug/did.json``. Ports and deeper paths are not served here, so they are not a location.
    """
    parts = did.split(":")
    if len(parts) not in (3, 4) or parts[:2] != ["did", "web"] or not parts[2] or "%" in parts[2]:
        return None
    return parts[2].lower(), parts[3] if len(parts) == 4 else ""


def operator_host() -> str | None:
    location = did_location(settings.OPERATOR_DID)
    if location is None or location[1] or location[0] == "example.org":
        return None
    return location[0]


def is_operator_did(did: str) -> bool:
    """Whether ``did`` is the host's own DID, which the endpoint serves from the signing key, never from a tenant."""
    return did.strip().lower() == settings.OPERATOR_DID.strip().lower()

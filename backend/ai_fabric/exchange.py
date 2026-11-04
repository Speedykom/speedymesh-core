"""The product exchange for a governed DataLens workspace session (SPEED-1349).

Turns one product into a short-lived server-side URL, pinned to an object version, for
a subject who may use it right now. The session carries no product: the permission is
checked live, as the subject, on every exchange, so nothing stale (a listing, an
attribute, an earlier decision) can open data. The URL lives at most five minutes and
never past the session. A product whose object changed since DataLens imported it is
refused until DataLens asks for it again on purpose.
"""

import logging
from datetime import timedelta

from django.conf import settings
from django.core.exceptions import ValidationError
from django.utils import timezone

from data_product.datalens_catalogue import (
    data_product_contract_context,
    data_product_object_key,
    datalens_organization_context,
)
from data_product.models import DataProduct
from utils.minio import client as minio_client

from .audit import audit_event
from .client import AIGovernanceError
from .product_policy import current_product_scopes
from .workspace_session import VerifiedWorkspaceSession

logger = logging.getLogger(__name__)

EXCHANGE_URL_TTL = timedelta(minutes=5)
MINIMUM_URL_TTL = timedelta(seconds=1)
_MISSING_OBJECT_CODES = frozenset({"NoSuchKey", "NoSuchObject", "NotFound"})


def _error(code: str, message: str, status_code: int, *, retryable: bool = False) -> AIGovernanceError:
    return AIGovernanceError(code=code, message=message, status_code=status_code, retryable=retryable)


def _unavailable() -> AIGovernanceError:
    return _error("DATA_PRODUCT_EXCHANGE_UNAVAILABLE", "The data product could not be exchanged.", 503, retryable=True)


def _not_ready() -> AIGovernanceError:
    return _error("DATA_PRODUCT_NOT_READY", "The governed data product has no available output.", 404)


def _refused(audit: dict, outcome: str, error: AIGovernanceError, **extra) -> AIGovernanceError:
    """Write the audit line of a refused exchange and hand back the error to raise."""
    audit_event("datalens_product_exchange", outcome=outcome, code=error.code, **extra, **audit)
    return error


def exchange_product(
    *,
    verified: VerifiedWorkspaceSession,
    data_product_id: str,
    client_request_id: str,
    expected_version: str | None,
    request_id: str,
) -> dict:
    audit = {
        "request_id": request_id,
        "client_request_id": client_request_id,
        "ai_session_id": verified.ai_session_id,
        "workspace_id": str(verified.workspace.id),
        "subject": verified.subject,
        "data_product_id": data_product_id,
    }

    try:
        data_product = DataProduct.objects.get(id=data_product_id)
    except DataProduct.DoesNotExist:
        error = _error("DATA_PRODUCT_NOT_FOUND", "Data product not found.", 404)
        raise _refused(audit, "denied", error, reason="not_found") from None

    try:
        access_scope = current_product_scopes(subject=verified.subject, product_ids=[data_product_id]).get(
            data_product_id
        )
    except AIGovernanceError as error:
        outcome = "unavailable" if error.status_code >= 500 else "denied"
        raise _refused(audit, outcome, error, reason="authorization_check") from error
    if not access_scope:
        error = _error(
            "DATA_PRODUCT_SCOPE_REVOKED",
            "The governed user no longer has a DataLens scope on this data product.",
            403,
        )
        raise _refused(audit, "denied", error, reason="no_current_scope")

    bucket_name = settings.AI_GOVERNANCE.get("DATA_PRODUCTS_BUCKET", "data-products")
    try:
        object_key = data_product_object_key(data_product)
    except ValidationError:
        raise _refused(audit, "not_ready", _not_ready(), reason="no_valid_owner") from None
    try:
        object_stat = minio_client.stat_object(bucket_name, object_key)
    except Exception as exc:
        if getattr(exc, "code", "") in _MISSING_OBJECT_CODES:
            raise _refused(audit, "not_ready", _not_ready(), reason="no_object") from None
        logger.error("Governed data-product exchange could not read %s", object_key, exc_info=True)
        raise _refused(audit, "unavailable", _unavailable(), reason="storage_stat") from exc
    if not getattr(object_stat, "size", 0) or object_stat.size <= 0:
        raise _refused(audit, "not_ready", _not_ready(), reason="empty_object")

    version_id = getattr(object_stat, "version_id", None) or None
    etag = str(getattr(object_stat, "etag", "") or "").strip('"') or None
    object_version = version_id or etag
    if expected_version is not None and expected_version != object_version:
        error = _error(
            "DATA_PRODUCT_VERSION_CHANGED",
            "The data product changed since it was imported and needs an explicit reimport.",
            409,
        )
        raise _refused(
            audit, "version_changed", error, object_version=object_version, expected_version=expected_version
        )

    now = timezone.now()
    ttl = min(EXCHANGE_URL_TTL, verified.expires_at_dt - now)
    # The storage client refuses a lifetime under a second, and a session about to end
    # is inactive for all practical purposes, so say so instead of reporting an outage.
    if ttl < MINIMUM_URL_TTL:
        error = _error("AI_SESSION_INACTIVE", "The AI session is not active.", 403)
        raise _refused(audit, "denied", error, reason="session_expired")
    try:
        pinned = {"version_id": version_id} if version_id else {}
        source_url = minio_client.presigned_get_object(bucket_name, object_key, expires=ttl, **pinned)
    except Exception as exc:
        logger.error("Governed data-product exchange could not presign %s", object_key, exc_info=True)
        raise _refused(audit, "unavailable", _unavailable(), reason="presign") from exc

    audit_event("datalens_product_exchange", outcome="exchanged", object_version=object_version, **audit)
    last_modified = getattr(object_stat, "last_modified", None)
    return {
        "data_product": {
            "id": data_product_id,
            "name": data_product.name,
            "organization": str(data_product.organization or ""),
            "object_key": object_key,
            "size": object_stat.size,
            "last_modified": last_modified.isoformat() if last_modified else None,
            "object_version": object_version,
            "etag": etag,
            "version_id": version_id,
        },
        "source_url": source_url,
        "expires_at": (now + ttl).isoformat(),
        "access_scope": access_scope,
        "data_contract": data_product_contract_context(
            data_product,
            product_scopes={data_product_id: [access_scope]},
        ),
        "organization": datalens_organization_context(data_product),
    }

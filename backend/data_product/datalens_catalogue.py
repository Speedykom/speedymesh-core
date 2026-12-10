import base64
import hashlib
import hmac
import json
import logging
import os
import time
from datetime import timedelta
from typing import Any, Iterable
from uuid import UUID

import yaml
from django.core.exceptions import ValidationError
from keycloak.exceptions import KeycloakPostError

from core.keycloak_impersonation import (
    ImpersonationSubjectMismatch,
    get_auth_token,
    release_auth_token,
    unverified_token_subject,
)
from data_contract.models import DataContract
from data_contract.visibility import contract_owner_id
from utils.keycloak_auth import DataProductScope, get_keycloak_admin, get_keycloak_openid
from utils.minio import client

from .datalens_superset import DataLensPublishError
from .models import DataProduct

logger = logging.getLogger(__name__)

DATALENS_CATALOGUE_URL_TTL = timedelta(minutes=15)
_ALLOWED_SCOPES = ("OWN", "EDIT", "CONSUME")
_MISSING_OBJECT_CODES = frozenset({"NoSuchKey", "NoSuchObject", "NotFound"})


def _b64url_decode(value: str) -> bytes:
    padding = "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode((value + padding).encode("ascii"))


def verify_datalens_catalogue_token(token: str, secret: str) -> dict[str, Any]:
    if not isinstance(token, str) or not token.strip():
        raise DataLensPublishError("MISSING_DATALENS_TOKEN", "Missing DataLens catalogue token.", 401)
    token = token.strip()
    if "." not in token:
        raise DataLensPublishError("INVALID_DATALENS_TOKEN", "Malformed DataLens catalogue token.", 401)
    if not secret:
        raise DataLensPublishError("DATALENS_SECRET_MISSING", "DataLens session secret is not configured.", 500)

    payload_part, signature_part = token.split(".", 1)
    try:
        expected = hmac.new(secret.encode("utf-8"), payload_part.encode("ascii"), hashlib.sha256).digest()
        actual = _b64url_decode(signature_part)
    except Exception as exc:
        raise DataLensPublishError(
            "INVALID_DATALENS_TOKEN",
            "Invalid DataLens catalogue token signature.",
            401,
        ) from exc
    if not hmac.compare_digest(expected, actual):
        raise DataLensPublishError("INVALID_DATALENS_TOKEN", "Invalid DataLens catalogue token.", 401)

    try:
        payload = json.loads(_b64url_decode(payload_part).decode("utf-8"))
    except Exception as exc:
        raise DataLensPublishError(
            "INVALID_DATALENS_TOKEN",
            "Invalid DataLens catalogue token payload.",
            401,
        ) from exc
    if not isinstance(payload, dict):
        raise DataLensPublishError("INVALID_DATALENS_TOKEN", "Invalid DataLens catalogue token payload.", 401)
    if payload.get("purpose") != "data_product_catalogue":
        raise DataLensPublishError(
            "INVALID_DATALENS_TOKEN",
            "DataLens token is not valid for the data product catalogue.",
            401,
        )

    try:
        exp = int(payload.get("exp") or 0)
    except (TypeError, ValueError) as exc:
        raise DataLensPublishError("INVALID_DATALENS_TOKEN", "Malformed expiration claim in token.", 401) from exc
    if exp <= int(time.time()):
        raise DataLensPublishError("DATALENS_TOKEN_EXPIRED", "DataLens catalogue token has expired.", 401)

    user = payload.get("user") if isinstance(payload.get("user"), dict) else {}
    user_id = str(payload.get("user_id") or user.get("id") or "").strip()
    username = str(payload.get("username") or user.get("username") or "").strip()
    if not user_id or not username:
        raise DataLensPublishError(
            "DATALENS_USER_MISSING",
            "DataLens catalogue token is missing the user identity required for authorization.",
            401,
        )

    payload["user_id"] = user_id
    payload["username"] = username
    return payload


def select_datalens_access_scope(scopes: Iterable[object]) -> str | None:
    normalized = set()
    for scope in scopes or []:
        value = scope.value if isinstance(scope, DataProductScope) else scope
        normalized.add(str(value or "").strip().upper())
    return next((scope for scope in _ALLOWED_SCOPES if scope in normalized), None)


def _keycloak_error_mentions(exc: KeycloakPostError, *needles: str) -> bool:
    """Whether Keycloak's error body or message contains one of ``needles``."""
    for value in (exc.response_body, exc.error_message):
        if isinstance(value, bytes):
            value = value.decode("utf-8", "replace")
        if any(needle in str(value or "") for needle in needles):
            return True
    return False


def _is_uma_denial(exc: KeycloakPostError) -> bool:
    """Keycloak's own answer when a user simply holds no permission: 403 access_denied.

    A 403 from a misconfigured realm or client, or a 404 from a wrong realm or URL, says
    nothing about this user, so it is not a denial."""
    return exc.response_code == 403 and _keycloak_error_mentions(exc, "access_denied", "not_authorized")


def _is_unknown_uma_resource(exc: KeycloakPostError) -> bool:
    """
    Keycloak rejects a permission check for a resource it does not know with
    400 invalid_resource rather than 404.

    A DataProduct row can legitimately have no UMA resource yet: resource
    creation is queued (trigger_keycloak_resource_creation), so a product is
    briefly DB-only right after creation, and an orphaned row survives if that
    task never ran. Either way the product is not accessible to anyone, so it
    belongs out of the catalogue like any other unauthorized product — failing
    the whole request over one such row hides every product the caller can
    actually reach.

    Deliberately narrow: only 400s that Keycloak explicitly labels
    invalid_resource are treated this way, so a malformed request or a bad
    token still surfaces as an error.
    """
    if exc.response_code != 400:
        return False
    for value in (exc.response_body, exc.error_message):
        if isinstance(value, bytes):
            value = value.decode("utf-8", "replace")
        if "invalid_resource" in str(value or ""):
            return True
    return False


def get_datalens_product_permissions(username: str, expected_sub: str | None = None) -> dict[str, str]:
    """The caller's live DataLens scopes, resolved with one impersonation.

    ``username`` is exchanged for a token; when ``expected_sub`` (the stable
    Keycloak user id from the caller's verified identity) is supplied, the token
    must name exactly that subject. A token for anybody else is refused before
    any permission is read, so a username that resolves to another user can
    never answer this caller's catalogue.
    """
    if expected_sub is not None and (not isinstance(expected_sub, str) or not expected_sub.strip()):
        raise ValueError("expected_sub must be a non-empty string")
    tokens = None
    try:
        try:
            tokens = get_auth_token(requested_subject=username, expected_sub=expected_sub)
            access_token = str((tokens or {}).get("access_token") or "").strip()
            if not access_token:
                raise ValueError("Keycloak token exchange did not return an access token")
            keycloak_openid = get_keycloak_openid()
        except ImpersonationSubjectMismatch as exc:
            logger.error("The impersonation token does not represent the expected DataLens subject")
            raise DataLensPublishError(
                "DATALENS_SUBJECT_MISMATCH",
                "The access check did not represent the governed user.",
                403,
            ) from exc
        except Exception as exc:
            logger.error("Could not resolve DataLens product permissions for %s", username, exc_info=True)
            raise DataLensPublishError(
                "DATALENS_AUTHORIZATION_UNAVAILABLE",
                "SpeedyMesh could not verify the user's current data product access.",
                503,
            ) from exc
        scopes_by_product = _uma_scopes_by_product(keycloak_openid, access_token, username)
    finally:
        release_auth_token(tokens)

    return {
        product_id: scope
        for product_id, scopes in scopes_by_product.items()
        if (scope := select_datalens_access_scope(scopes)) is not None
    }


def _uma_product_scopes(
    keycloak_openid, access_token: str, username: str, product_id: str, *, strict: bool = False
) -> set[object] | None:
    """Effective UMA scopes for one product, or None when it is not accessible.

    By default any 403 or 404 reads as "not accessible", which the portal-signed catalogue
    has always relied on. ``strict`` (the governed APIs) accepts only Keycloak's own denial
    for that, so a misconfiguration fails the call as a retriable error instead of
    silently shortening every list."""
    try:
        # An empty permission request asks Keycloak to enumerate every UMA
        # permission and is rejected by this realm. Checking each current
        # data-product resource gives us the effective OWN/EDIT/CONSUME
        # scopes while keeping inaccessible products out of the catalogue.
        raw_permissions = keycloak_openid.uma_permissions(access_token, [product_id]) or []
    except KeycloakPostError as exc:
        if _is_uma_denial(exc) if strict else exc.response_code in (403, 404):
            return None
        if _is_unknown_uma_resource(exc):
            logger.warning(
                "Skipping data product %s for %s: no Keycloak resource exists for it",
                product_id,
                username,
            )
            return None
        logger.error(
            "Could not check DataLens permission for product %s and user %s",
            product_id,
            username,
            exc_info=True,
        )
        raise DataLensPublishError(
            "DATALENS_AUTHORIZATION_UNAVAILABLE",
            "SpeedyMesh could not verify the user's current data product access.",
            503,
        ) from exc
    except Exception as exc:
        logger.error(
            "Could not check DataLens permission for product %s and user %s",
            product_id,
            username,
            exc_info=True,
        )
        raise DataLensPublishError(
            "DATALENS_AUTHORIZATION_UNAVAILABLE",
            "SpeedyMesh could not verify the user's current data product access.",
            503,
        ) from exc

    scopes: set[object] = set()
    found = False
    for permission in raw_permissions:
        if not isinstance(permission, dict):
            continue
        permitted_product_id = str(permission.get("rsid") or permission.get("id") or "").strip()
        if permitted_product_id != product_id:
            continue
        raw_scopes = permission.get("scopes") or []
        if isinstance(raw_scopes, str):
            raw_scopes = [raw_scopes]
        scopes.update(raw_scopes)
        found = True
    return scopes if found else None


def _uma_scopes_by_product(keycloak_openid, access_token: str, username: str) -> dict[str, set[object]]:
    scopes_by_product: dict[str, set[object]] = {}
    for data_product_id in DataProduct.objects.values_list("id", flat=True).iterator():
        product_id = str(data_product_id)
        scopes = _uma_product_scopes(keycloak_openid, access_token, username, product_id)
        if scopes is not None:
            scopes_by_product[product_id] = scopes
    return scopes_by_product


def datalens_subject_access_scopes(subject: str, product_ids: Iterable[str]) -> dict[str, str | None]:
    """Current DataLens scope (OWN/EDIT/CONSUME) of ``subject`` on each product.

    ``subject`` is the stable Keycloak user id. The impersonation asks Keycloak
    for the subject's real username, never the id: Keycloak resolves the
    requested subject as a username first, so an id could be captured by a user
    named like it. One impersonation answers the whole list, and it is refused
    unless the token it yields names exactly that subject, so a lookup can never
    be answered for somebody else. A product the subject cannot use (revoked,
    view-only, no Keycloak resource) maps to None. Any failure to decide raises DataLensPublishError for the whole call, so a
    product that was not checked is never reported as inaccessible.
    """
    unique_ids = list(dict.fromkeys(str(product_id) for product_id in product_ids))
    if not unique_ids:
        return {}
    tokens = None
    try:
        try:
            username = get_keycloak_admin().get_user(subject).get("username")
            if not isinstance(username, str) or not username.strip():
                raise ValueError("The Keycloak user has no username to exchange for")
            tokens = get_auth_token(requested_subject=username)
            access_token = str((tokens or {}).get("access_token") or "").strip()
            if not access_token:
                raise ValueError("Keycloak token exchange did not return an access token")
            keycloak_openid = get_keycloak_openid()
        except Exception as exc:
            logger.error("Could not resolve DataLens product scopes for %s", subject, exc_info=True)
            raise DataLensPublishError(
                "DATALENS_AUTHORIZATION_UNAVAILABLE",
                "SpeedyMesh could not verify the user's current data product access.",
                503,
            ) from exc
        if unverified_token_subject(access_token) != subject:
            logger.error("The impersonation token does not represent the requested DataLens subject")
            raise DataLensPublishError(
                "DATALENS_SUBJECT_MISMATCH",
                "The access check did not represent the governed user.",
                403,
            )
        return {
            product_id: select_datalens_access_scope(
                _uma_product_scopes(keycloak_openid, access_token, subject, product_id, strict=True) or []
            )
            for product_id in unique_ids
        }
    finally:
        release_auth_token(tokens)


def datalens_product_object_ready(data_product: DataProduct, *, storage_client, bucket_name: str) -> bool:
    """Whether the product has a non-empty output a governed exchange could serve.

    False for a product with no valid owner, no object or an empty one: it is
    not offered, like any other product the caller cannot open. A storage
    failure is not "not ready": it raises, so an outage never becomes a shorter
    list.
    """
    try:
        object_key = data_product_object_key(data_product)
    except ValidationError:
        logger.warning("Skipping DataLens product %s because it has no valid owner", data_product.id)
        return False
    try:
        stat = storage_client.stat_object(bucket_name, object_key)
    except Exception as exc:
        if getattr(exc, "code", "") in _MISSING_OBJECT_CODES:
            return False
        logger.error("Could not stat DataLens product object %s", object_key, exc_info=True)
        raise DataLensPublishError(
            "DATALENS_CATALOGUE_STORAGE_ERROR",
            "SpeedyMesh could not access data product storage while building the DataLens catalogue.",
            503,
        ) from exc
    return bool(getattr(stat, "size", 0)) and stat.size > 0


def datalens_subject_has_product_scope(
    subject: str,
    product_ids: Iterable[str],
    required_scope: DataProductScope,
) -> dict[str, bool]:
    """Evaluate one exact UMA scope for a subject across bounded products.

    The impersonation token must name exactly ``subject`` before any permission
    is read, so a username that resolves to another user can never answer this
    subject's question. A real UMA denial means False; a Keycloak outage or
    misconfiguration raises, so an unchecked product is never reported as
    inaccessible.
    """
    product_ids = [str(product_id) for product_id in product_ids]
    tokens = None
    try:
        try:
            tokens = get_auth_token(requested_subject=subject)
            access_token = str((tokens or {}).get("access_token") or "").strip()
            if not access_token:
                raise ValueError("Keycloak token exchange did not return an access token")
            keycloak_openid = get_keycloak_openid()
        except Exception as exc:
            logger.error("Could not resolve product scopes for %s", subject, exc_info=True)
            raise DataLensPublishError(
                "DATALENS_AUTHORIZATION_UNAVAILABLE",
                "SpeedyMesh could not verify the user's current data product access.",
                503,
            ) from exc

        if unverified_token_subject(access_token) != subject:
            logger.error("The impersonation token does not represent the requested product-scope subject")
            raise DataLensPublishError(
                "DATALENS_SUBJECT_MISMATCH",
                "The access check did not represent the governed user.",
                403,
            )

        required = required_scope.value.upper()
        result = {}
        for product_id in product_ids:
            scopes = _uma_product_scopes(keycloak_openid, access_token, subject, product_id, strict=True) or set()
            normalized = {
                str(scope.value if isinstance(scope, DataProductScope) else scope or "").strip().upper()
                for scope in scopes
            }
            result[product_id] = required in normalized
        return result
    finally:
        release_auth_token(tokens)


def datalens_organization_context(data_product: DataProduct) -> dict[str, str]:
    """The ``organization`` object DataLens reads, shared by every launch path."""
    organization_name = str(data_product.organization or "")
    return {"id": organization_name, "name": organization_name}


def data_product_contract_context(
    data_product: DataProduct, *, product_scopes: dict[str, str | list[str]] | None = None
) -> dict[str, Any]:
    """The data contract version a product uses, read from its stored YAML.

    Only attached when the caller may read that data contract.
    """
    version = data_product.data_contract_version
    if version is None:
        return {}
    if not _contract_is_readable(version.data_contract, data_product=data_product, product_scopes=product_scopes or {}):
        return {}
    document = yaml.safe_load(version.document) or {}
    schema = document.get("schema")
    # The stored YAML wraps the schema in a list; DataLens receives the schema object itself.
    if isinstance(schema, list) and len(schema) == 1:
        schema = schema[0]
    return {
        "id": str(version.data_contract_id),
        "api_version": document.get("apiVersion"),
        "kind": document.get("kind"),
        "name": document.get("name"),
        "version": version.version,
        "description": document.get("description"),
        "status": document.get("status"),
        "schema": schema,
        "servers": document.get("servers"),
        "created_at": document.get("contractCreatedTs"),
    }


def _contract_is_readable(
    contract: DataContract,
    *,
    data_product: DataProduct,
    product_scopes: dict[str, str | list[str]],
) -> bool:
    """Whether the DataLens caller may read this contract.

    The product owner may read the contract in any status. Other callers may
    read only active contracts through a product they may consume.
    """
    if not product_scopes:
        return False

    owner_id = contract_owner_id(contract)
    if not owner_id:
        return False
    scopes = product_scopes.get(str(data_product.id))
    if scopes is None:
        return False
    normalized = set()
    for scope in [scopes] if isinstance(scopes, str) else scopes:
        if isinstance(scope, DataProductScope):
            normalized.add(scope)
            continue
        try:
            normalized.add(DataProductScope(str(scope).strip().lower()))
        except ValueError:
            continue
    if not normalized & {DataProductScope.OWN, DataProductScope.EDIT, DataProductScope.CONSUME}:
        return False
    if str(owner_id).lower() != str(data_product.owner_id).lower():
        return False
    return contract.status == "active" or DataProductScope.OWN in normalized


def data_product_object_key(data_product: DataProduct) -> str:
    return f"{data_product.owner_id}/{data_product.name}/{data_product.name}.parquet"


def _canonical_permissions(permissions: dict[str, str]) -> dict[str, str]:
    canonical = {}
    for product_id, scope in permissions.items():
        try:
            canonical[str(UUID(str(product_id)))] = scope
        except (TypeError, ValueError, AttributeError):
            continue
    return canonical


def build_datalens_product_catalogue(
    permissions: dict[str, str],
    *,
    storage_client=None,
    bucket_name: str | None = None,
) -> list[dict[str, Any]]:
    storage_client = storage_client or client
    bucket_name = bucket_name or os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
    permissions = _canonical_permissions(permissions)
    if not permissions:
        return []

    products = DataProduct.objects.filter(id__in=permissions.keys()).order_by("name", "id")
    catalogue = []
    for data_product in products:
        access_scope = permissions.get(str(data_product.id))
        if access_scope not in _ALLOWED_SCOPES:
            continue
        try:
            object_key = data_product_object_key(data_product)
        except ValidationError:
            logger.warning("Skipping DataLens product %s because it has no valid owner", data_product.id)
            continue

        try:
            stat = storage_client.stat_object(bucket_name, object_key)
        except Exception as exc:
            if getattr(exc, "code", "") in _MISSING_OBJECT_CODES:
                logger.info("Skipping DataLens product %s because %s is unavailable", data_product.id, object_key)
                continue
            logger.error("Could not stat DataLens product object %s", object_key, exc_info=True)
            raise DataLensPublishError(
                "DATALENS_CATALOGUE_STORAGE_ERROR",
                "SpeedyMesh could not access data product storage while building the DataLens catalogue.",
                503,
            ) from exc

        if not getattr(stat, "size", 0) or stat.size <= 0:
            logger.info("Skipping empty DataLens product object %s", object_key)
            continue

        try:
            source_url = storage_client.presigned_get_object(
                bucket_name,
                object_key,
                expires=DATALENS_CATALOGUE_URL_TTL,
            )
        except Exception as exc:
            logger.error("Could not presign DataLens product object %s", object_key, exc_info=True)
            raise DataLensPublishError(
                "DATALENS_CATALOGUE_PRESIGN_FAILED",
                "SpeedyMesh could not prepare secure DataLens data product URLs.",
                503,
            ) from exc

        last_modified = getattr(stat, "last_modified", None)
        organization_name = str(data_product.organization or "")
        entry = {
            "id": str(data_product.id),
            "name": data_product.name,
            "table_name": data_product.name,
            "source_url": source_url,
            "access_scope": access_scope,
            "organization": {
                "id": organization_name,
                "name": organization_name,
            },
            "object_key": object_key,
            "source_object_key": object_key,
            "size": stat.size,
            "last_modified": last_modified.isoformat() if last_modified else None,
        }
        data_contract = data_product_contract_context(data_product, product_scopes=permissions)
        if data_contract:
            entry["data_contract"] = data_contract
        catalogue.append(entry)
    return catalogue

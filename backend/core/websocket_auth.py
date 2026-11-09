import logging
from math import isfinite
from time import time
from types import SimpleNamespace

from django.conf import settings

from utils.keycloak_auth import DataProductScope, get_keycloak_openid, get_user_dp_permissions

logger = logging.getLogger(__name__)
WEBSOCKET_PROTOCOL = "speedymesh.v1"
TOKEN_PROTOCOL_PREFIX = "bearer."


def authenticate_websocket(token: str) -> dict | None:
    try:
        config = settings.KEYCLOAK_CONFIG
        client_id = config["KEYCLOAK_CLIENT_ID"]
        public_url = config["KEYCLOAK_PUBLIC_URL"]
        realm = config["KEYCLOAK_REALM"]
        if not client_id or not public_url or not realm:
            return None
        keycloak = get_keycloak_openid(timeout=5)
        claims = keycloak.decode_token(
            token,
            validate=True,
            check_claims={
                "iss": f"{public_url.rstrip('/')}/realms/{realm}",
                "azp": client_id,
                "typ": "Bearer",
                "exp": None,
            },
        )
        subject = claims.get("sub")
        expiration = claims.get("exp")
        audience = claims.get("aud")
        if isinstance(audience, str):
            audience = [audience]
        if (
            not isinstance(subject, str)
            or not subject
            or isinstance(expiration, bool)
            or not isinstance(expiration, (int, float))
            or not isfinite(expiration)
            or expiration <= time()
            or not isinstance(audience, list)
            or not audience
            or not all(isinstance(value, str) and value for value in audience)
        ):
            return None
        if keycloak.userinfo(token).get("sub") != subject:
            return None
        return claims
    except Exception:
        logger.warning("WebSocket authentication failed")
        return None


def websocket_can_view_product(token: str, product_id: str) -> bool:
    request = SimpleNamespace(META={"HTTP_AUTHORIZATION": f"Bearer {token}"})
    try:
        permissions = get_user_dp_permissions(request, product_id, [DataProductScope.VIEW], timeout=5)
        return any(
            permission.id == product_id and DataProductScope.VIEW in permission.scopes for permission in permissions
        )
    except Exception:
        logger.warning("WebSocket data product authorization failed")
        return False

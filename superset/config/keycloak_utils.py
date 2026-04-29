import logging
import os

from keycloak import KeycloakAdmin, KeycloakOpenID

from .env import *

logger = logging.getLogger(__name__)

JWT_ALGORITHM = "RS256"


def kc_tls_verify():
    """
    Determine TLS verification settings for Keycloak connections.
    """
    flag = os.getenv("KC_TLS_VERIFY", "true").strip().lower()
    if flag in ("0", "false", "no", "off"):
        return False

    ca_bundle = os.getenv("KC_CA_BUNDLE", "").strip()
    if ca_bundle:
        if os.path.isfile(ca_bundle):
            return ca_bundle
        logger.warning(
            "KC_CA_BUNDLE=%s is set but the file does not exist; "
            "falling back to system CA bundle",
            ca_bundle,
        )

    return True


def fetch_keycloak_openid_internal() -> KeycloakOpenID:
    return KeycloakOpenID(
        server_url=SUPERSET_KEYCLOAK_INTERNAL_URL,
        client_id=SUPERSET_KEYCLOAK_CLIENT_ID,
        realm_name=SUPERSET_KEYCLOAK_APP_REALM,
        client_secret_key=SUPERSET_KEYCLOAK_CLIENT_SECRET,
        verify=kc_tls_verify(),
    )


def fetch_keycloak_openid_external() -> KeycloakOpenID:
    return KeycloakOpenID(
        server_url=SUPERSET_KEYCLOAK_EXTERNAL_URL,
        client_id=SUPERSET_KEYCLOAK_CLIENT_ID,
        realm_name=SUPERSET_KEYCLOAK_APP_REALM,
        client_secret_key=SUPERSET_KEYCLOAK_CLIENT_SECRET,
        verify=kc_tls_verify(),
    )


def fetch_jwt_public_key() -> str:
    keycloak_openid = fetch_keycloak_openid_internal()
    return (
        "-----BEGIN PUBLIC KEY-----\n"
        + keycloak_openid.public_key()
        + "\n-----END PUBLIC KEY-----"
    )


def fetch_keycloak_admin_internal() -> KeycloakAdmin:
    return KeycloakAdmin(
        server_url=f"{SUPERSET_KEYCLOAK_INTERNAL_URL}/auth",
        username=SUPERSET_KEYCLOAK_ADMIN_USERNAME,
        password=SUPERSET_KEYCLOAK_ADMIN_PASSWORD,
        realm_name=SUPERSET_KEYCLOAK_APP_REALM,
        user_realm_name="master",
        verify=kc_tls_verify(),
    )


def fetch_keycloak_admin_external() -> KeycloakAdmin:
    return KeycloakAdmin(
        server_url=f"{SUPERSET_KEYCLOAK_EXTERNAL_URL}/auth",
        username=SUPERSET_KEYCLOAK_ADMIN_USERNAME,
        password=SUPERSET_KEYCLOAK_ADMIN_PASSWORD,
        realm_name=SUPERSET_KEYCLOAK_APP_REALM,
        user_realm_name="master",
        verify=kc_tls_verify(),
    )

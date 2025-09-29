from keycloak import KeycloakOpenID, KeycloakAdmin
from .env import *

JWT_ALGORITHM = "RS256"

def fetch_jwt_public_key():
    keycloak_openid = KeycloakOpenID(
        server_url=SUPERSET_KEYCLOAK_INTERNAL_URL,
        client_id=SUPERSET_KEYCLOAK_CLIENT_ID,
        realm_name=SUPERSET_KEYCLOAK_APP_REALM,
        client_secret_key=SUPERSET_KEYCLOAK_CLIENT_SECRET,
        verify=False
    )
    return "-----BEGIN PUBLIC KEY-----\n" + keycloak_openid.public_key() + "\n-----END PUBLIC KEY-----"

def fetch_keycloak_openid_internal():
    return KeycloakOpenID(
        server_url=SUPERSET_KEYCLOAK_INTERNAL_URL,
        client_id=SUPERSET_KEYCLOAK_CLIENT_ID,
        realm_name=SUPERSET_KEYCLOAK_APP_REALM,
        client_secret_key=SUPERSET_KEYCLOAK_CLIENT_SECRET,
        verify=False
    )
def fetch_keycloak_openid_external():
    return KeycloakOpenID(server_url=SUPERSET_KEYCLOAK_EXTERNAL_URL,
        client_id=SUPERSET_KEYCLOAK_CLIENT_ID,
        realm_name=SUPERSET_KEYCLOAK_APP_REALM,
        client_secret_key=SUPERSET_KEYCLOAK_CLIENT_SECRET,
        verify=False)
def fetch_keycloak_admin_internal():
    KeycloakAdmin(
        server_url=f"{SUPERSET_KEYCLOAK_INTERNAL_URL}/auth",
        username=SUPERSET_KEYCLOAK_ADMIN_USERNAME,
        password=SUPERSET_KEYCLOAK_ADMIN_PASSWORD,
        realm_name=SUPERSET_KEYCLOAK_APP_REALM,
        user_realm_name="master",
        verify=False,
    )
def fetch_keycloak_admin_external():
    KeycloakAdmin(
        server_url=SUPERSET_KEYCLOAK_EXTERNAL_URL + "/auth",
        username=SUPERSET_KEYCLOAK_ADMIN_USERNAME,
        password=SUPERSET_KEYCLOAK_ADMIN_PASSWORD,
        realm_name=SUPERSET_KEYCLOAK_APP_REALM,
        user_realm_name="master",
        verify=False)

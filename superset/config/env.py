import os

from flask_appbuilder.security.manager import AUTH_OAUTH # type: ignore

SUPERSET_KEYCLOAK_APP_REALM = os.getenv('SUPERSET_KEYCLOAK_APP_REALM', 'speedymesh')
SUPERSET_KEYCLOAK_CLIENT_ID=os.getenv('SUPERSET_KEYCLOAK_CLIENT_ID')
SUPERSET_KEYCLOAK_CLIENT_SECRET=os.getenv('SUPERSET_KEYCLOAK_CLIENT_SECRET')
SUPERSET_KEYCLOAK_EXTERNAL_URL = os.getenv('SUPERSET_KEYCLOAK_EXTERNAL_URL')
SUPERSET_KEYCLOAK_INTERNAL_URL=os.getenv('SUPERSET_KEYCLOAK_INTERNAL_URL')
SUPERSET_KEYCLOAK_ADMIN_USERNAME=os.getenv('SUPERSET_KEYCLOAK_ADMIN_USERNAME')
SUPERSET_KEYCLOAK_ADMIN_PASSWORD=os.getenv('SUPERSET_KEYCLOAK_ADMIN_PASSWORD')
SUPERSET_DATABASE_URI=os.getenv('SUPERSET_DATABASE_URI')
KEYCLOAK_CLIENT_ID=os.getenv('KEYCLOAK_CLIENT_ID')
BACKEND_CLIENT_SECRET=os.getenv('BACKEND_CLIENT_SECRET')
KEYCLOAK_APP_REALM=os.getenv('KEYCLOAK_APP_REALM', 'speedymesh')
SECRET_KEY = os.getenv('SUPERSET_SECRET_KEY')
# Embedded-dashboard tokens need a deployment-specific signing key independent
# from Flask sessions. Indexing os.environ deliberately refuses to start with
# Superset's publicly known fallback secret.
GUEST_TOKEN_JWT_SECRET = os.environ['SUPERSET_GUEST_TOKEN_JWT_SECRET']
SUPERSET_PUBLIC_URL    = os.getenv("SUPERSET_PUBLIC_URL")
KEYCLOAK_REST_SECRET  = os.getenv("KEYCLOAK_REST_SECRET")

DOMAIN_SUFFIX = os.getenv('DOMAIN_SUFFIX', 'speedymesh.local')

GUEST_ROLE_NAME = "Alpha"
ENABLE_PROXY_FIX = True
WTF_CSRF_ENABLED = True
SQLALCHEMY_DATABASE_URI = SUPERSET_DATABASE_URI


# Set the authentication type to OAuth
AUTH_TYPE = AUTH_OAUTH
OAUTH_PROVIDERS = [
    {
        "name": "keycloak",
        "icon": "fa-key",
        "token_key": "access_token",
        "remote_app": {
            "client_id": SUPERSET_KEYCLOAK_CLIENT_ID,
            "client_secret": SUPERSET_KEYCLOAK_CLIENT_SECRET,
            "api_base_url": f"{SUPERSET_KEYCLOAK_INTERNAL_URL}/realms/{SUPERSET_KEYCLOAK_APP_REALM}/protocol/openid-connect",
            "client_kwargs": {
                "scope": "openid email profile roles"
            },
            "access_token_url": f"{SUPERSET_KEYCLOAK_INTERNAL_URL}/realms/{SUPERSET_KEYCLOAK_APP_REALM}/protocol/openid-connect/token",
            "authorize_url": f"{SUPERSET_KEYCLOAK_EXTERNAL_URL}/realms/{SUPERSET_KEYCLOAK_APP_REALM}/protocol/openid-connect/auth",
            "server_metadata_url": f"{SUPERSET_KEYCLOAK_INTERNAL_URL}/realms/{SUPERSET_KEYCLOAK_APP_REALM}/.well-known/openid-configuration"
        },
    }
]


# Mapping of Keycloak user names or ids to superset user names. This is used in JWT-based
# authentication. Taken from env, where `SUPERSET_JWT_USER_MAPPING` is a semicolon(;) separated list
# of colon (:) separated pairs of JWT `sub` or `preferred_username` values to superset usernames,
# e.g.: `jwt_user:superset_user;foo:bar;another:user`
# Keys are lowercased to match Keycloak's lowercase claims.
SPEEDYMESH_JWT_USER_MAPPING = dict(
    (jwt.strip().lower(), ass) for jwt, ass in
        map(
            lambda pair: pair.split(':'),
            filter(
                lambda str: str != '',
                os.getenv('SUPERSET_JWT_USER_MAPPING', '').split(';')
            )
        )
)

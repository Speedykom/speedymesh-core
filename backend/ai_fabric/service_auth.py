"""Strict Keycloak service-token authentication for internal AI Fabric APIs."""

import threading
from dataclasses import dataclass, field

import jwt
from django.conf import settings
from jwt import PyJWKClient
from jwt.exceptions import PyJWKClientError
from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from rest_framework.permissions import BasePermission

# One PyJWKClient per JWKS URL, shared across requests.
#
# Constructing a client per request threw away its key cache, so every service
# call fetched the JWKS from Keycloak again - a network round trip on the hot
# path of the DataLens exchange, and load on Keycloak proportional to traffic.
# The client keeps its own cache and still refetches when it sees an unknown
# kid, so key rotation continues to work; only the redundant fetches go.
#
# Keyed by URL so a settings change (a different realm, a test override) builds
# a new client instead of serving keys from the old issuer's cache.
_jwk_clients = {}
_jwk_clients_lock = threading.Lock()


def _signing_key_for(jwks_url: str, token: str):
    client = _jwk_clients.get(jwks_url)
    if client is None:
        with _jwk_clients_lock:
            # Another thread may have created it while this one waited.
            client = _jwk_clients.get(jwks_url)
            if client is None:
                client = PyJWKClient(jwks_url, cache_keys=True)
                _jwk_clients[jwks_url] = client
    return client.get_signing_key_from_jwt(token)


def reset_jwk_client_cache() -> None:
    """Drop every cached client during an explicit rotation."""
    with _jwk_clients_lock:
        _jwk_clients.clear()


@dataclass(frozen=True)
class FabricServicePrincipal:
    principal_id: str
    scopes: frozenset[str] = field(default_factory=frozenset)
    claims: dict = field(default_factory=dict)

    @property
    def is_authenticated(self):
        return True

    @property
    def pk(self):
        return self.principal_id

    @property
    def id(self):
        return self.principal_id


class IsFabricServicePrincipal(BasePermission):
    """Granted only to a caller FabricServiceJWTAuthentication verified.

    Not IsAuthenticated: this path is exempt from Keycloak bearer auth, and a
    Keycloak identity must never satisfy it."""

    def has_permission(self, request, view):
        return isinstance(request.user, FabricServicePrincipal)


def _bearer_token(request) -> str:
    header = get_authorization_header(request).split()
    if len(header) != 2 or header[0].lower() != b"bearer":
        raise AuthenticationFailed("A valid service bearer token is required.")
    try:
        return header[1].decode("ascii")
    except UnicodeDecodeError as exc:
        raise AuthenticationFailed("Malformed service bearer token.") from exc


class FabricServiceJWTAuthentication(BaseAuthentication):
    def authenticate_header(self, request):
        return "Bearer"

    def authenticate(self, request):
        config = settings.AI_FABRIC_SERVICE_AUTH
        if not config["ISSUER"] or not config["JWKS_URL"]:
            raise AuthenticationFailed("Service-token verification is not configured.")
        token = _bearer_token(request)
        try:
            signing_key = _signing_key_for(config["JWKS_URL"], token)
            claims = jwt.decode(
                token,
                signing_key.key,
                algorithms=["RS256", "ES256"],
                issuer=config["ISSUER"],
                audience=config["AUDIENCE"],
                leeway=config["CLOCK_SKEW_SECONDS"],
                options={"require": ["exp", "iat", "iss", "sub"]},
            )
        except (jwt.PyJWTError, PyJWKClientError) as exc:
            raise AuthenticationFailed("Service bearer token validation failed.") from exc

        principal_id = claims.get("azp") or claims.get("client_id")
        configured_scopes = set(config["PRINCIPALS"].get(principal_id, []))
        if not principal_id or not configured_scopes:
            raise AuthenticationFailed("Unknown service principal.")
        raw_scope = claims.get("scope", "")
        token_scopes = set(raw_scope.split()) if isinstance(raw_scope, str) else set(raw_scope or [])
        return (
            FabricServicePrincipal(
                principal_id=principal_id,
                scopes=frozenset(token_scopes & configured_scopes),
                claims=claims,
            ),
            claims,
        )


def require_service_scope(principal: FabricServicePrincipal, scope: str) -> None:
    if scope not in principal.scopes:
        raise PermissionDenied("The service principal lacks the required scope.")

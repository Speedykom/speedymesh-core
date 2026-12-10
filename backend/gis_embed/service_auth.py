import threading
from dataclasses import dataclass, field

import jwt
from django.conf import settings
from jwt import PyJWKClient
from jwt.exceptions import PyJWKClientError
from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from rest_framework.permissions import BasePermission

_jwk_clients = {}
_jwk_clients_lock = threading.Lock()


def _signing_key_for(jwks_url: str, token: str):
    client = _jwk_clients.get(jwks_url)
    if client is None:
        with _jwk_clients_lock:
            client = _jwk_clients.get(jwks_url)
            if client is None:
                client = PyJWKClient(jwks_url, cache_keys=True)
                _jwk_clients[jwks_url] = client
    return client.get_signing_key_from_jwt(token)


def reset_jwk_client_cache() -> None:
    with _jwk_clients_lock:
        _jwk_clients.clear()


@dataclass(frozen=True)
class GISDecisionServicePrincipal:
    principal_id: str
    scopes: frozenset[str] = field(default_factory=frozenset)

    @property
    def is_authenticated(self) -> bool:
        return True

    @property
    def pk(self) -> str:
        return self.principal_id


class IsGISDecisionServicePrincipal(BasePermission):
    def has_permission(self, request, view) -> bool:
        return isinstance(request.user, GISDecisionServicePrincipal)


class GISDecisionServiceJWTAuthentication(BaseAuthentication):
    def authenticate_header(self, request) -> str:
        return "Bearer"

    def authenticate(self, request):
        config = settings.GIS_DECISION_SERVICE_AUTH
        if not config["ISSUER"] or not config["JWKS_URL"] or not config["AUDIENCE"]:
            raise AuthenticationFailed("Service-token verification is not configured.")
        header = get_authorization_header(request).split()
        if len(header) != 2 or header[0].lower() != b"bearer":
            raise AuthenticationFailed("A valid service bearer token is required.")
        try:
            token = header[1].decode("ascii")
            signing_key = _signing_key_for(config["JWKS_URL"], token)
            claims = jwt.decode(
                token,
                signing_key.key,
                algorithms=["RS256"],
                issuer=config["ISSUER"],
                audience=config["AUDIENCE"],
                leeway=30,
                options={"require": ["exp", "iss", "aud", "sub"]},
            )
        except (UnicodeDecodeError, jwt.PyJWTError, PyJWKClientError) as exc:
            raise AuthenticationFailed("Service bearer token validation failed.") from exc

        client_id = settings.GIS_DECIDER_CLIENT_ID
        if (
            claims.get("aud") != config["AUDIENCE"]
            or claims.get("typ") != "Bearer"
            or claims.get("azp") != client_id
            or claims.get("client_id") != client_id
            or claims.get("preferred_username") != f"service-account-{client_id}"
        ):
            raise AuthenticationFailed("Unknown service principal.")
        raw_scope = claims.get("scope")
        scopes = frozenset(raw_scope.split()) if isinstance(raw_scope, str) else frozenset()
        return GISDecisionServicePrincipal(client_id, scopes), claims


def require_service_scope(principal: GISDecisionServicePrincipal, scope: str) -> None:
    if scope not in principal.scopes:
        raise PermissionDenied("The service principal lacks the required scope.")

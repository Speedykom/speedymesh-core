"""Discovery documents and client registration of the MCP OAuth facade (SPEED-1326).

Core is the authorization server for agent clients (ADR 2026-10-09 §3). This
module publishes the Protected Resource Metadata (RFC 9728) of ``/api/mcp`` and
the authorization server metadata (RFC 8414) of the issuer ``/api/mcp/oauth``,
and registers clients dynamically (RFC 7591) on Authlib's server components. Clients
may instead name a Client ID Metadata Document as their client_id (mcp.client_metadata).
/authorize, /token, /revoke and /introspect are advertised here and land in the
next slices.
"""

from urllib.parse import urlparse

from authlib.integrations.django_oauth2 import AuthorizationServer
from authlib.oauth2.rfc6749 import InvalidRequestError
from authlib.oauth2.rfc7591 import ClientMetadataClaims, InvalidClientMetadataError, InvalidRedirectURIError
from authlib.oauth2.rfc7591 import ClientRegistrationEndpoint as _ClientRegistrationEndpoint
from authlib.oauth2.rfc8414 import AuthorizationServerMetadata
from django.conf import settings

from . import client_trust, cors
from .models import OAuthClient, hash_client_secret

MCP_SCOPES = ["mcp:read", "mcp:write", "mcp:admin"]
DEFAULT_SCOPE = "mcp:read"
LOOPBACK_HOSTS = {"localhost", "127.0.0.1", "::1"}


def resource_url() -> str:
    return f"{settings.MCP_PUBLIC_URL}/api/mcp"


def issuer_url() -> str:
    return f"{resource_url()}/oauth"


def protected_resource_metadata() -> dict:
    return {
        "resource": resource_url(),
        "authorization_servers": [issuer_url()],
        "scopes_supported": MCP_SCOPES,
        "bearer_methods_supported": ["header"],
        "resource_name": "SpeedyMesh",
    }


def authorization_server_metadata() -> AuthorizationServerMetadata:
    issuer = issuer_url()
    metadata = AuthorizationServerMetadata(
        {
            "issuer": issuer,
            "authorization_endpoint": f"{issuer}/authorize/",
            "token_endpoint": f"{issuer}/token/",
            "registration_endpoint": f"{issuer}/register/",
            "revocation_endpoint": f"{issuer}/revoke/",
            "introspection_endpoint": f"{issuer}/introspect/",
            "response_types_supported": ["code"],
            "grant_types_supported": ["authorization_code", "refresh_token"],
            "code_challenge_methods_supported": ["S256"],
            "token_endpoint_auth_methods_supported": ["none", "client_secret_basic", "client_secret_post"],
            "scopes_supported": MCP_SCOPES,
            # An https client_id is a Client ID Metadata Document (SPEED-1398, ADR §3).
            "client_id_metadata_document_supported": True,
        }
    )
    metadata.validate()
    return metadata


def is_allowed_redirect_uri(uri) -> bool:
    """HTTPS, HTTP on loopback only, or an allow-listed private-use scheme (RFC 8252 §7.1)."""
    if not isinstance(uri, str):
        return False
    parsed = urlparse(uri)
    scheme = parsed.scheme.lower()
    if parsed.fragment or not scheme:
        return False
    if scheme == "https":
        return bool(parsed.hostname)
    if scheme == "http":
        return parsed.hostname in LOOPBACK_HOSTS
    return scheme in {s.lower() for s in settings.MCP_REDIRECT_SCHEMES}


class ClientMetadataRules(ClientMetadataClaims):
    """Authlib's RFC 7591 checks plus the facade's redirect and default rules.

    Grant types, response types, auth methods and scopes are checked by Authlib
    against the server metadata above, so implicit, client credentials and
    non-``mcp:*`` scopes are refused there.
    """

    def validate(self):
        if not self.get("scope"):
            self["scope"] = DEFAULT_SCOPE
        self.setdefault("grant_types", ["authorization_code"])
        self.setdefault("response_types", ["code"])
        super().validate()
        # A self-registered client is read-only whatever its redirects (SPEED-1990). Reduced,
        # not refused: clients ask for every scope the server advertises.
        self["scope"] = client_trust.cap_scope_string(self["scope"], "", self["redirect_uris"])

    def validate_redirect_uris(self):
        uris = self.get("redirect_uris")
        if not isinstance(uris, list) or not uris:
            raise InvalidRedirectURIError("At least one redirect_uri is required")
        for uri in uris:
            if not is_allowed_redirect_uri(uri):
                raise InvalidRedirectURIError(
                    f"Redirect URI '{uri}' must use HTTPS, HTTP on a loopback address or an allowed native app scheme"
                )


class ClientRegistrationEndpoint(_ClientRegistrationEndpoint):
    def __init__(self, server=None):
        super().__init__(server, claims_classes=[ClientMetadataRules])

    def authenticate_token(self, request):
        # Open registration: MCP clients register anonymously before any user
        # signs in. The view throttles it per client IP.
        return "anonymous"

    def extract_client_metadata(self, request):
        try:
            data = request.payload.data
        except ValueError as exc:
            raise InvalidRequestError("The body must be a JSON object") from exc
        if not isinstance(data, dict):
            raise InvalidRequestError("The body must be a JSON object")
        metadata = super().extract_client_metadata(request)
        if cors.is_cross_origin(request) and metadata.get("token_endpoint_auth_method") != "none":
            # A page cannot keep a secret, and could use the one it asked for (SPEED-1477).
            raise InvalidClientMetadataError(
                "A client that registers from a web page must be public: set token_endpoint_auth_method to none"
            )
        return metadata

    def generate_client_info(self, request):
        info = super().generate_client_info(request)
        if request.payload.data.get("token_endpoint_auth_method") == "none":
            # A public client gets no secret (RFC 7591, 3.2.1).
            del info["client_secret"], info["client_secret_expires_at"]
        return info

    def get_server_metadata(self):
        return authorization_server_metadata()

    def save_client(self, client_info, client_metadata, request):
        secret = client_info.get("client_secret")
        return OAuthClient.objects.create(
            client_id=client_info["client_id"],
            client_secret_hash=hash_client_secret(secret) if secret else "",
            client_id_issued_at=client_info["client_id_issued_at"],
            client_metadata=client_metadata,
        )


# The token model arrives with the token endpoint in a later slice.
server = AuthorizationServer(OAuthClient, None)
server.register_endpoint(ClientRegistrationEndpoint)

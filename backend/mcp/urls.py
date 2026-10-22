from django.urls import path

from .views import (
    AgentAccessView,
    AuthorizationServerMetadataView,
    AuthorizeView,
    CallbackView,
    ClientRegistrationView,
    ConsentView,
    GrantsView,
    IntrospectView,
    ProtectedResourceMetadataView,
    RevokeView,
    TokenView,
)

# Mounted under api/mcp/ (api/urls.py).
urlpatterns = [
    path("oauth/register/", ClientRegistrationView.as_view(), name="mcp-oauth-register"),
    path("oauth/.well-known/openid-configuration", AuthorizationServerMetadataView.as_view()),
    path("oauth/authorize/", AuthorizeView.as_view(), name="mcp-oauth-authorize"),
    path("oauth/callback/", CallbackView.as_view(), name="mcp-oauth-callback"),
    path("oauth/consent/", ConsentView.as_view(), name="mcp-oauth-consent"),
    path("oauth/token/", TokenView.as_view(), name="mcp-oauth-token"),
    path("oauth/revoke/", RevokeView.as_view(), name="mcp-oauth-revoke"),
    path("oauth/introspect/", IntrospectView.as_view(), name="mcp-oauth-introspect"),
    path("oauth/grants/", GrantsView.as_view(), name="mcp-oauth-grants"),
    path("oauth/grants/<str:grant_ref>/", GrantsView.as_view(), name="mcp-oauth-grant"),
    # The user's own opt-in (SPEED-1360), off by default.
    path("agent-access/", AgentAccessView.as_view(), name="mcp-agent-access"),
]

# Mounted under .well-known/ at the root (core/urls.py): the RFC 9728 and
# RFC 8414 locations derived from the resource and issuer paths. MCP clients
# probe the OAuth and the OpenID locations, so both serve the same document.
well_known_urlpatterns = [
    path("oauth-protected-resource/api/mcp", ProtectedResourceMetadataView.as_view(), name="mcp-resource-metadata"),
    path("oauth-authorization-server/api/mcp/oauth", AuthorizationServerMetadataView.as_view()),
    path("openid-configuration/api/mcp/oauth", AuthorizationServerMetadataView.as_view()),
]

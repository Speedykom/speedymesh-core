"""Records the MCP OAuth facade keeps in Redis (SPEED-1326, ported from speedymesh-mcp PR 4).

Keycloak tokens only ever appear inside ``upstream_tokens`` fields, which hold
AES-256-GCM ciphertext (``utils.aead``); they are never returned to an agent.
"""

import time

from pydantic import BaseModel, Field


class UserIdentity(BaseModel):
    """The Keycloak user an authorization runs for, read from the verified access token."""

    subject: str
    username: str | None = None
    email: str | None = None
    name: str | None = None
    organization: str | None = None


class UpstreamTokens(BaseModel):
    """Keycloak tokens held for a grant (stored encrypted)."""

    access_token: str
    refresh_token: str
    access_expires_at: float
    refresh_expires_at: float | None = None
    session_id: str | None = None


class PendingAuthorization(BaseModel):
    """An /authorize request waiting for the Keycloak login and the user's consent."""

    id: str
    client_id: str
    redirect_uri: str
    scopes: list[str]
    code_challenge: str
    state: str
    resource: str
    # PKCE verifier of the facade's own authorization code flow with Keycloak.
    upstream_code_verifier: str
    created_at: float = Field(default_factory=time.time)
    # Set once Keycloak has authenticated the user.
    user: UserIdentity | None = None
    upstream_tokens: str | None = None
    consent_csrf: str | None = None


class Grant(BaseModel):
    """A user's approval for one agent client, with the scopes it covers."""

    id: str
    client_id: str
    client_name: str | None = None
    scopes: list[str]
    user: UserIdentity
    resource: str
    created_at: float = Field(default_factory=time.time)
    # Keycloak session (``sid``) the grant rides on, kept readable for audit and listings.
    session_id: str | None = None
    upstream_tokens: str


class AuthorizationCode(BaseModel):
    """A one-time MCP authorization code, bound to client, redirect URI, PKCE and grant."""

    grant_id: str
    client_id: str
    redirect_uri: str
    code_challenge: str
    scopes: list[str]
    resource: str
    expires_at: float


class IssuedToken(BaseModel):
    """An opaque MCP access or refresh token; stored under the hash of its value."""

    grant_id: str
    client_id: str
    subject: str
    scopes: list[str]
    resource: str
    issued_at: int
    expires_at: int

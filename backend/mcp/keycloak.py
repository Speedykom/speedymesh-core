"""Keycloak login of the MCP OAuth facade (SPEED-1326, ported from speedymesh-mcp PR 4).

The facade signs the user in with the platform's existing confidential app
client, through Core's own Keycloak connection (``get_keycloak_openid``, with
the deployment's TLS settings), and on its own callback. It asks for a normal
session only: ``offline_access`` is never requested and a response carrying an
offline session is refused, so a portal logout also ends every MCP grant built
on that session (ADR 2026-10-09 §3).
"""

import base64
import hashlib
import logging
import time
from urllib.parse import urlencode

from django.conf import settings
from keycloak.exceptions import KeycloakError as _KeycloakLibraryError

from utils.keycloak_auth import GOVERNANCE_GROUP, _keycloak_url, get_keycloak_admin, get_keycloak_openid

from .records import UpstreamTokens, UserIdentity

logger = logging.getLogger(__name__)

OFFLINE_ACCESS = "offline_access"
# Seconds per Keycloak request. A grant's Keycloak refresh runs under the
# store's 15 s refresh lock (store.REFRESH_LOCK_TIMEOUT); with python-keycloak's
# 60 s default a slow Keycloak would outlive the lock and let a second refresh
# reuse the same refresh token.
KEYCLOAK_TIMEOUT = 5


class KeycloakError(Exception):
    """Keycloak refused a request or returned an unusable response."""


class KeycloakSessionEnded(KeycloakError):
    """The Keycloak session behind a grant is gone (logout, expiry or revocation)."""


def pkce_challenge(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode()).digest()
    return base64.urlsafe_b64encode(digest).decode().rstrip("=")


def authorization_url(*, redirect_uri: str, state: str, code_verifier: str) -> str:
    """The browser redirect to Keycloak login; an open portal session signs in without a form."""
    config = settings.KEYCLOAK_CONFIG
    base = _keycloak_url(config, "KEYCLOAK_PUBLIC_URL").rstrip("/")
    query = urlencode(
        {
            "client_id": config["KEYCLOAK_CLIENT_ID"],
            "response_type": "code",
            "scope": "openid",
            "redirect_uri": redirect_uri,
            "state": state,
            "code_challenge": pkce_challenge(code_verifier),
            "code_challenge_method": "S256",
        }
    )
    return f"{base}/realms/{config['KEYCLOAK_REALM']}/protocol/openid-connect/auth?{query}"


def _verified_claims(access_token: str) -> dict:
    """Verify the Keycloak access token's signature, expiry and ``azp`` (app client only)."""
    try:
        claims = get_keycloak_openid(timeout=KEYCLOAK_TIMEOUT).decode_token(
            access_token,
            validate=True,
            check_claims={"exp": None, "azp": settings.KEYCLOAK_CONFIG["KEYCLOAK_CLIENT_ID"]},
        )
    except Exception as exc:
        raise KeycloakError("Keycloak returned an access token that does not verify") from exc
    if not isinstance(claims, dict) or not claims.get("sub"):
        raise KeycloakError("Keycloak access token has no subject")
    return claims


def _token_request(call) -> UpstreamTokens:
    try:
        body = call(get_keycloak_openid(timeout=KEYCLOAK_TIMEOUT))
    except _KeycloakLibraryError as exc:
        if getattr(exc, "response_code", None) == 400 and b"invalid_grant" in (exc.response_body or b""):
            raise KeycloakSessionEnded("invalid_grant") from None
        raise KeycloakError(f"Keycloak token endpoint returned HTTP {getattr(exc, 'response_code', '?')}") from None
    if not isinstance(body, dict) or not body.get("access_token") or not body.get("refresh_token"):
        raise KeycloakError("Keycloak did not return an access and a refresh token")
    if OFFLINE_ACCESS in str(body.get("scope", "")).split():
        raise KeycloakError("Keycloak issued an offline session; MCP grants must not use one")
    claims = _verified_claims(body["access_token"])
    now = time.time()
    refresh_expires_in = body.get("refresh_expires_in")
    if not refresh_expires_in:
        # Offline sessions do not expire with the SSO session; refuse them.
        raise KeycloakError("Keycloak issued a refresh token without a session lifetime")
    return UpstreamTokens(
        access_token=body["access_token"],
        refresh_token=body["refresh_token"],
        access_expires_at=now + float(body.get("expires_in", 0)),
        refresh_expires_at=now + float(refresh_expires_in),
        session_id=body.get("session_state") or claims.get("sid"),
    )


def exchange_code(*, code: str, redirect_uri: str, code_verifier: str) -> UpstreamTokens:
    """Redeem the Keycloak code returned to the facade callback."""
    return _token_request(
        lambda kc: kc.token(
            grant_type="authorization_code",
            code=code,
            redirect_uri=redirect_uri,
            scope="openid",
            code_verifier=code_verifier,
        )
    )


def refresh(refresh_token: str) -> UpstreamTokens:
    """Refresh a grant's Keycloak tokens; raises KeycloakSessionEnded after logout."""
    return _token_request(lambda kc: kc.refresh_token(refresh_token))


def session_active(access_token: str) -> bool:
    """Whether the Keycloak session behind a stored access token is still alive.

    Keycloak's token introspection reports a token of an ended session (portal
    or admin logout, SSO maximum) as inactive even before it expires.
    """
    try:
        info = get_keycloak_openid(timeout=KEYCLOAK_TIMEOUT).introspect(access_token)
    except Exception as exc:
        raise KeycloakError("Keycloak token introspection failed") from exc
    return bool(isinstance(info, dict) and info.get("active"))


def organizations_of(groups) -> list[str]:
    """Organization names from Keycloak group paths: the top-level group of each path.

    Organizations are top-level groups and teams their children, and members
    usually belong to a team only (``/Acme/Data`` -> ``Acme``). The governance
    group is not an organization.
    """
    names = []
    for group in groups or []:
        path = group.get("path") if isinstance(group, dict) else None
        name = path.strip("/").split("/")[0] if isinstance(path, str) and path.startswith("/") else ""
        if name and name != GOVERNANCE_GROUP and name not in names:
            names.append(name)
    return names


def identity(tokens: UpstreamTokens) -> UserIdentity:
    """The signed-in user, from the verified access token, with their organizations."""
    claims = _verified_claims(tokens.access_token)
    try:
        organizations = organizations_of(get_keycloak_admin().get_user_groups(claims["sub"]))
    except Exception:
        logger.warning("could not read the organizations of the signing-in user")
        organizations = []
    return UserIdentity(
        subject=claims["sub"],
        username=claims.get("preferred_username"),
        email=claims.get("email"),
        name=claims.get("name"),
        organization=", ".join(organizations) or None,
    )

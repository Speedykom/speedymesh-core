"""Authorization logic of the MCP OAuth facade (SPEED-1326, ported from speedymesh-mcp PR 4).

Agents run the authorization code flow with PKCE S256 against Core. Core signs
the user in at Keycloak with the app client, asks for consent on its own
screen, keeps the Keycloak tokens encrypted under the grant, and gives the
agent only opaque MCP tokens: a 30-minute access token and a rotating refresh
token, both stored as hashes. A grant never outlives the user's Keycloak
session: a failed Keycloak refresh, unreadable stored tokens or a portal
logout revoke it (ADR 2026-10-09 §3).
"""

import base64
import hashlib
import hmac
import logging
import re
import time
from dataclasses import dataclass
from urllib.parse import urlencode, urlsplit, urlunsplit

from django.conf import settings
from redis.exceptions import LockError

from ai_fabric.client import AIGovernanceError
from ai_fabric.services import evaluate_feature_access
from core.request_id import get_request_id

from . import client_trust, gates, keycloak
from .audit import GRANT_CREATED, GRANT_REVOKED, audit_denial, audit_grant
from .models import OAuthClient
from .oauth import MCP_SCOPES, issuer_url, resource_url
from .records import AuthorizationCode, Grant, IssuedToken, PendingAuthorization, UserIdentity
from .store import GrantStore, new_secret, new_token, seal, unseal

logger = logging.getLogger(__name__)

DEFAULT_SCOPES = ["mcp:read"]
# BASE64URL(SHA-256(verifier)) without padding (RFC 7636, 4.2).
S256_CHALLENGE = re.compile(r"^[A-Za-z0-9_-]{43}$")
CODE_VERIFIER = re.compile(r"^[A-Za-z0-9._~-]{43,128}$")
# Refresh the stored Keycloak access token this long before it expires.
UPSTREAM_REFRESH_MARGIN = 30


class OAuthError(Exception):
    """An OAuth error answered to the client (RFC 6749 §5.2) or sent to its redirect URI."""

    def __init__(self, error: str, description: str, status: int = 400):
        super().__init__(description)
        self.error = error
        self.description = description
        self.status = status


@dataclass(frozen=True)
class ConsentDecision:
    allowed: bool
    reason: str | None = None
    # The gate of ADR §5 that denied (mcp.gates), recorded in the audit row.
    gate: str | None = None


def offered_scopes(pending: PendingAuthorization, client: OAuthClient) -> list[str]:
    """The permissions the consent screen offers: what the agent asked for, what the client's entry
    allows and what its redirect addresses allow (``mcp.client_trust``), in the order asked."""
    allowed = set(client.get_allowed_scope(" ".join(pending.scopes)).split())
    return [scope for scope in dict.fromkeys(pending.scopes) if scope in allowed]


def chosen_scopes(offered: list[str], selected) -> list[str]:
    """What an approval grants: ``mcp:read`` when it is offered (it is fixed on the screen), plus each
    other offered permission the user ticked. Anything ticked that was not offered is ignored."""
    ticked = set(selected)
    return [scope for scope in offered if scope == client_trust.READ_SCOPE or scope in ticked]


def callback_url() -> str:
    return f"{issuer_url()}/callback/"


def redirect_with(uri: str, **params) -> str:
    """Append query parameters to a client redirect URI (RFC 6749 §4.1.2)."""
    parts = urlsplit(uri)
    extra = urlencode({k: v for k, v in params.items() if v is not None})
    query = f"{parts.query}&{extra}" if parts.query else extra
    return urlunsplit((parts.scheme, parts.netloc, parts.path, query, parts.fragment))


def _same(a, b) -> bool:
    return bool(a) and bool(b) and hmac.compare_digest(str(a).encode(), str(b).encode())


def evaluate_fabric_gate(user: UserIdentity) -> ConsentDecision:
    """The AI Fabric switches of feature ``mcp``, evaluated synchronously at consent.

    A missing, unreadable or unreachable switch denies (Jira comment, ADR §5).
    A denial names its gate and code, as the same switch does on a tool call.
    """
    unconfirmed = ConsentDecision(
        False, "AI_GOVERNANCE_UNAVAILABLE: Agent access could not be confirmed by the AI Fabric.", "fabric_unavailable"
    )
    try:
        result = evaluate_feature_access(
            feature_id=settings.MCP_FABRIC_FEATURE_ID,
            current_user={"id": user.subject},
            request_id=get_request_id() or new_secret()[:16],
            timeout=settings.MCP_GOVERNANCE_TIMEOUT_SECONDS,
        )
    except AIGovernanceError as exc:
        logger.warning("AI Fabric refused the MCP consent check: %s", exc.code)
        return unconfirmed
    except Exception:
        logger.exception("AI Fabric check for MCP consent failed")
        return unconfirmed
    gate = gates.fabric_denial(result)
    if gate is not None:
        code, message = gates.FABRIC_DENIALS[gate]
        return ConsentDecision(False, f"{code}: {message}", gate)
    return ConsentDecision(True)


def evaluate_opt_in_gate(user: UserIdentity) -> ConsentDecision:
    """Gate 5's other half at consent: the user's own opt-in (SPEED-1360).

    Read from the database on every consent check; a check that fails denies.
    """
    try:
        opted_in = gates.subject_opted_in(user.subject)
    except Exception:
        logger.exception("reading the agent access opt-in for MCP consent failed")
        opted_in = False
    if opted_in:
        return ConsentDecision(True)
    code, message = gates.OPT_OUT_AT_CONSENT
    return ConsentDecision(False, f"{code}: {message}", "user_not_opted_in")


class Facade:
    def __init__(self, store: GrantStore | None = None):
        self.store = store or GrantStore()

    # ---- authorization ----

    def start_authorization(self, client: OAuthClient, params: dict) -> str:
        """Validate an /authorize request and return the Keycloak login URL.

        The client and redirect URI are checked by the caller; errors raised
        here are sent back to that redirect URI.
        """
        if params.get("response_type") != "code":
            raise OAuthError("unsupported_response_type", "Only the authorization code flow is supported")
        if params.get("code_challenge_method") != "S256" or not S256_CHALLENGE.match(
            params.get("code_challenge") or ""
        ):
            raise OAuthError("invalid_request", "A PKCE S256 code_challenge is required")
        scopes = (params.get("scope") or "").split() or list(DEFAULT_SCOPES)
        if not set(scopes) <= set(MCP_SCOPES):
            raise OAuthError("invalid_scope", "Only the scopes mcp:read, mcp:write and mcp:admin exist")
        # The grant covers the requested scopes the client is registered for;
        # the rest are left out rather than failing the sign-in (RFC 6749
        # §3.3). Claude asks for all three while its metadata document names
        # none, which registers mcp:read. Consent and the token show the result.
        allowed = set(client.get_allowed_scope(" ".join(scopes)).split())
        scopes = [scope for scope in dict.fromkeys(scopes) if scope in allowed]
        if not scopes:
            raise OAuthError("invalid_scope", "The client was not registered for these scopes")
        resource = (params.get("resource") or resource_url()).rstrip("/")
        if resource != resource_url():
            raise OAuthError("invalid_target", "Tokens can only be issued for this MCP server")

        pending = PendingAuthorization(
            id=new_secret(),
            client_id=client.client_id,
            redirect_uri=params["redirect_uri"],
            scopes=scopes,
            code_challenge=params["code_challenge"],
            state=params["state"],
            resource=resource,
            upstream_code_verifier=new_secret(),
        )
        self.store.save_pending(pending, ttl=settings.MCP_PENDING_TTL)
        return keycloak.authorization_url(
            redirect_uri=callback_url(), state=pending.id, code_verifier=pending.upstream_code_verifier
        )

    def complete_login(self, pending: PendingAuthorization, code: str) -> PendingAuthorization:
        """Redeem the Keycloak code at the callback and remember who signed in."""
        tokens = keycloak.exchange_code(
            code=code, redirect_uri=callback_url(), code_verifier=pending.upstream_code_verifier
        )
        pending.user = keycloak.identity(tokens)
        pending.upstream_tokens = seal(tokens)
        pending.consent_csrf = new_secret()
        self.store.update_pending(pending)
        return pending

    def approve(self, pending: PendingAuthorization, client: OAuthClient) -> str:
        """Record the approved grant and return the redirect carrying the one-time code."""
        upstream = unseal(pending.upstream_tokens or "")
        if pending.user is None or upstream is None:
            raise OAuthError("server_error", "The sign-in could not be completed")
        grant = Grant(
            id=new_secret(),
            client_id=pending.client_id,
            client_name=client.client_metadata.get("client_name"),
            scopes=pending.scopes,
            user=pending.user,
            resource=pending.resource,
            session_id=upstream.session_id,
            upstream_tokens=pending.upstream_tokens,
        )
        self.store.save_grant(grant, ttl=self._grant_ttl(grant))
        audit_grant(GRANT_CREATED, grant)
        code = new_secret()
        self.store.save_code(
            code,
            AuthorizationCode(
                grant_id=grant.id,
                client_id=pending.client_id,
                redirect_uri=pending.redirect_uri,
                code_challenge=pending.code_challenge,
                scopes=pending.scopes,
                resource=pending.resource,
                expires_at=time.time() + settings.MCP_CODE_TTL,
            ),
            ttl=settings.MCP_CODE_TTL,
        )
        return redirect_with(pending.redirect_uri, code=code, state=pending.state, iss=issuer_url())

    def deny(self, pending: PendingAuthorization, reason: str) -> None:
        if pending.user is not None:
            audit_denial(subject=pending.user.subject, client_id=pending.client_id, reason=reason)

    # ---- token endpoint ----

    def exchange_code(self, client: OAuthClient, form) -> dict:
        code = form.get("code") or ""
        replayed = self.store.redeemed_code_grant(code)
        if replayed:
            # A redeemed code came back: revoke everything issued from it (RFC 6749 §4.1.2).
            self.revoke_grant(replayed, reason="authorization_code_replay")
            raise OAuthError("invalid_grant", "The authorization code has already been used")
        record = self.store.consume_code(code, ttl=settings.MCP_REFRESH_TOKEN_TTL)
        if record is None or record.expires_at < time.time():
            raise OAuthError("invalid_grant", "The authorization code is invalid or expired")
        if record.client_id != client.client_id or form.get("redirect_uri") != record.redirect_uri:
            raise OAuthError("invalid_grant", "The authorization code was issued to another client or redirect")
        verifier = form.get("code_verifier") or ""
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
        if not CODE_VERIFIER.match(verifier) or not _same(challenge, record.code_challenge):
            raise OAuthError("invalid_grant", "The PKCE code_verifier does not match")
        self._check_resource(form, record.resource)
        grant = self.store.get_grant(record.grant_id)
        if grant is None or grant.client_id != client.client_id:
            raise OAuthError("invalid_grant", "The grant behind this code is no longer active")
        return self._issue_tokens(grant, record.scopes)

    def exchange_refresh_token(self, client: OAuthClient, form) -> dict:
        token = form.get("refresh_token") or ""
        reused = self.store.rotated_refresh_grant(token)
        if reused:
            # A rotated refresh token was presented again: assume it leaked.
            self.revoke_grant(reused, reason="refresh_token_reuse")
            raise OAuthError("invalid_grant", "The refresh token has already been used")
        record = self.store.get_refresh_token(token)
        if record is None or record.client_id != client.client_id:
            raise OAuthError("invalid_grant", "The refresh token is invalid")
        scopes = (form.get("scope") or "").split() or record.scopes
        if not set(scopes) <= set(record.scopes):
            raise OAuthError("invalid_scope", "A refresh cannot widen the granted scopes")
        # A grant issued before the cap keeps no more than the client may be granted now.
        scopes = client.get_allowed_scope(" ".join(scopes)).split()
        if not scopes:
            raise OAuthError("invalid_scope", "None of the granted scopes may be issued to this client any more")
        self._check_resource(form, record.resource)
        if self.store.consume_refresh_token(token, ttl=settings.MCP_REFRESH_TOKEN_TTL) is None:
            self.revoke_grant(record.grant_id, reason="refresh_token_reuse")
            raise OAuthError("invalid_grant", "The refresh token has already been used")
        grant = self._live_grant(record.grant_id, force_refresh=True)
        if grant is None:
            raise OAuthError("invalid_grant", "The user's SpeedyMesh session has ended")
        return self._issue_tokens(grant, scopes)

    @staticmethod
    def _check_resource(form, bound: str) -> None:
        requested = form.get("resource")
        if requested and requested.rstrip("/") != bound:
            raise OAuthError("invalid_target", "Tokens can only be issued for this MCP server")

    def _grant_ttl(self, grant: Grant) -> int:
        """A grant never outlives the Keycloak session (SSO idle and maximum) behind it."""
        ttl = settings.MCP_REFRESH_TOKEN_TTL
        upstream = unseal(grant.upstream_tokens)
        if upstream is not None and upstream.refresh_expires_at is not None:
            ttl = min(ttl, int(upstream.refresh_expires_at - time.time()))
        return max(ttl, 1)

    def _issue_tokens(self, grant: Grant, scopes: list[str]) -> dict:
        now = int(time.time())
        access, refresh = new_token("at"), new_token("rt")
        grant_ttl = self._grant_ttl(grant)
        record = IssuedToken(
            grant_id=grant.id,
            client_id=grant.client_id,
            subject=grant.user.subject,
            scopes=scopes,
            resource=grant.resource,
            issued_at=now,
            expires_at=now + settings.MCP_ACCESS_TOKEN_TTL,
        )
        self.store.save_token("at", access, record, ttl=settings.MCP_ACCESS_TOKEN_TTL)
        self.store.save_token("rt", refresh, record.model_copy(update={"expires_at": now + grant_ttl}), ttl=grant_ttl)
        return {
            "access_token": access,
            "token_type": "Bearer",
            "expires_in": settings.MCP_ACCESS_TOKEN_TTL,
            "refresh_token": refresh,
            "scope": " ".join(scopes),
        }

    # ---- grants and the Keycloak session behind them ----

    def _live_grant(self, grant_id: str, *, force_refresh: bool = False) -> Grant | None:
        """The grant when it and its Keycloak session are still alive, else None.

        Checks the Keycloak session behind the grant on every call, so a
        logout anywhere ends the grant at the next tool call (ADR §3: an
        inactive session at introspection revokes the grant). Refreshes the
        stored Keycloak tokens when they are about to expire (or when
        ``force_refresh``), one refresh at a time per grant. A session that
        ended, or stored tokens that cannot be decrypted, revoke the grant;
        Keycloak being unreachable denies without revoking.
        """
        grant = self.store.get_grant(grant_id)
        if grant is None:
            return None
        upstream = unseal(grant.upstream_tokens)
        if upstream is None:
            self.revoke_grant(grant.id, reason="upstream_tokens_unreadable")
            return None
        if not force_refresh and upstream.access_expires_at > time.time() + UPSTREAM_REFRESH_MARGIN:
            try:
                alive = keycloak.session_active(upstream.access_token)
            except keycloak.KeycloakError:
                logger.warning("could not check the Keycloak session of an MCP grant; denying")
                return None
            if alive:
                return grant
            self.revoke_grant(grant.id, reason="keycloak_session_ended")
            return None
        try:
            with self.store.refresh_lock(grant.id):
                current = self.store.get_grant(grant.id)
                if current is None:
                    return None
                current_upstream = unseal(current.upstream_tokens)
                if current_upstream is None:
                    self.revoke_grant(grant.id, reason="upstream_tokens_unreadable")
                    return None
                if current_upstream.refresh_token != upstream.refresh_token and not force_refresh:
                    return current  # another request refreshed it meanwhile
                refreshed = keycloak.refresh(current_upstream.refresh_token)
                current.upstream_tokens = seal(refreshed)
                current.session_id = refreshed.session_id or current.session_id
                if not self.store.update_grant(current, ttl=self._grant_ttl(current)):
                    return None
                return current
        except keycloak.KeycloakSessionEnded:
            self.revoke_grant(grant.id, reason="keycloak_session_ended")
            return None
        except (keycloak.KeycloakError, LockError):
            logger.exception("refreshing the Keycloak session of an MCP grant failed")
            return None

    def introspect(self, token: str) -> dict:
        """RFC 7662 view of an MCP access token; anything not live is ``active: false``."""
        record = self.store.get_access_token(token) if token else None
        if record is None or record.expires_at < time.time():
            return {"active": False}
        grant = self._live_grant(record.grant_id)
        if grant is None:
            return {"active": False}
        return {
            "active": True,
            "token_type": "Bearer",
            "client_id": record.client_id,
            "scope": " ".join(record.scopes),
            "sub": record.subject,
            "username": grant.user.username,
            "exp": record.expires_at,
            "iat": record.issued_at,
            "iss": issuer_url(),
            "aud": record.resource,
            # The grant reference the MCP server sends with its service
            # credential (ADR §4); a credential, never to be logged.
            "grant_ref": grant.id,
        }

    def call_grant(self, grant_ref: str) -> tuple[Grant, str] | None:
        """The live grant and its current Keycloak access token, for the session
        resolver (SPEED-1358); refreshed when about to expire, None when not live."""
        grant = self._live_grant(grant_ref) if grant_ref else None
        upstream = unseal(grant.upstream_tokens) if grant is not None else None
        if upstream is None:
            return None
        return grant, upstream.access_token

    def revoke_token(self, client: OAuthClient, token: str) -> None:
        """RFC 7009: revoking either token of the client ends the whole grant."""
        record = self.store.get_access_token(token) or self.store.get_refresh_token(token)
        if record is not None and record.client_id == client.client_id:
            self.revoke_grant(record.grant_id, reason="client_revocation")

    def revoke_grant(self, grant_id: str, *, reason: str, actor: str | None = None) -> Grant | None:
        """Delete a grant with its codes, tokens and Keycloak tokens, and audit it."""
        grant = self.store.delete_grant(grant_id)
        if grant is not None:
            audit_grant(GRANT_REVOKED, grant, reason=reason, actor=actor)
        return grant

    def revoke_user_grants(self, subject: str, *, reason: str, actor: str | None = None) -> int:
        """Revoke every grant of a user first, then audit: a failed audit write leaves no grant live."""
        revoked = [grant for grant in (self.store.delete_grant(g.id) for g in self.store.list_grants(subject)) if grant]
        for grant in revoked:
            audit_grant(GRANT_REVOKED, grant, reason=reason, actor=actor)
        return len(revoked)


def revoke_user_grants_on_logout(subject: str) -> None:
    """Portal logout ends the user's MCP grants, whether or not Keycloak is reachable."""
    if not settings.MCP_ENABLED:
        return
    revoked = Facade().revoke_user_grants(subject, reason="portal_logout", actor=subject)
    if revoked:
        logger.info("logout revoked %d MCP grant(s)", revoked)

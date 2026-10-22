import base64
import json
import logging
import os

from core.user_id import get_current_user_name
from utils.keycloak_auth import get_keycloak_openid

try:
    from threading import local
except ImportError:
    from django.utils._threading_local import local

_log = logging.getLogger("KeycloakImpersonationMiddleware")
_thread_locals = local()


class KeycloakImpersonationMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        self.log_out_impersonated_sessions()
        return response

    def log_out_impersonated_sessions(self):
        sessions = getattr(_thread_locals, "keycloak_sessions", None)
        if not sessions:
            return
        _log.debug("Logging out of %d impersonation sessions after request", len(sessions))
        oid = get_keycloak_openid()
        for session in sessions:
            oid.logout(session)
        _thread_locals.keycloak_sessions = []


class ImpersonationSubjectMismatch(Exception):
    """The exchange answered with a token that names somebody other than the expected user."""


def unverified_token_subject(access_token):
    """The ``sub`` claim of a token Keycloak itself just issued to this process, or None.

    Not a verification of the token: it came straight from the token endpoint,
    and what is checked is that it names the person the exchange was asked for.
    """
    try:
        payload = access_token.split(".")[1]
        claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    except (AttributeError, IndexError, ValueError, TypeError):
        return None
    subject = claims.get("sub") if isinstance(claims, dict) else None
    return subject if isinstance(subject, str) else None


def get_auth_token(requested_subject=None, expected_sub=None):
    """Exchange for a token of ``requested_subject`` (default: the current user).

    Keycloak resolves ``requested_subject`` as a username before a user id, so a
    user named like somebody else's id would capture that exchange. With
    ``expected_sub`` the returned access token must carry exactly that ``sub``;
    otherwise the session is released and ImpersonationSubjectMismatch raised.
    Without it nothing changes.
    """
    keycloak = get_keycloak_openid()
    subject = requested_subject or get_current_user_name()
    tokens = keycloak.token(
        grant_type="urn:ietf:params:oauth:grant-type:token-exchange",
        client_id=os.getenv("APP_CLIENT_ID") or os.getenv("CLIENT_ID"),
        client_secret=os.getenv("CLIENT_SECRET"),
        requested_subject=subject,
        requested_token_type="urn:ietf:params:oauth:token-type:refresh_token",
    )
    sessions = getattr(_thread_locals, "keycloak_sessions", [])
    sessions.append(tokens["refresh_token"])
    _thread_locals.keycloak_sessions = sessions
    if expected_sub is not None and unverified_token_subject((tokens or {}).get("access_token")) != expected_sub:
        release_auth_token(tokens)
        raise ImpersonationSubjectMismatch("The impersonation token does not represent the expected subject")
    return tokens


def release_auth_token(tokens):
    """
    End one impersonation session obtained from get_auth_token.

    KeycloakImpersonationMiddleware is not in MIDDLEWARE, so nothing else logs
    these sessions out; a caller that exchanges a token on every request (the
    DataLens catalogue) would otherwise leave one Keycloak session behind per
    call. Cleanup failures are logged, never raised, so they cannot replace the
    caller's own result.
    """
    refresh_token = (tokens or {}).get("refresh_token")
    if not refresh_token:
        return
    sessions = getattr(_thread_locals, "keycloak_sessions", [])
    if refresh_token in sessions:
        sessions.remove(refresh_token)
    try:
        get_keycloak_openid().logout(refresh_token)
    except Exception:
        _log.warning("Could not close a Keycloak impersonation session", exc_info=True)

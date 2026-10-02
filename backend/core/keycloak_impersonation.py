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


def get_auth_token(requested_subject=None):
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

import base64
import json
import logging
import os

from core.user_id import get_current_user_name
from utils.keycloak_auth import get_keycloak_openid

_log = logging.getLogger("KeycloakImpersonation")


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
    Without it nothing changes. The caller ends the session with release_auth_token.
    """
    subject = requested_subject if requested_subject is not None else get_current_user_name()
    if not subject:
        raise ValueError("An impersonation subject is required")
    keycloak = get_keycloak_openid()
    tokens = keycloak.token(
        grant_type="urn:ietf:params:oauth:grant-type:token-exchange",
        client_id=os.getenv("APP_CLIENT_ID") or os.getenv("CLIENT_ID"),
        client_secret=os.getenv("CLIENT_SECRET"),
        requested_subject=subject,
        requested_token_type="urn:ietf:params:oauth:token-type:refresh_token",
    )
    if expected_sub is not None and unverified_token_subject((tokens or {}).get("access_token")) != expected_sub:
        release_auth_token(tokens)
        raise ImpersonationSubjectMismatch("The impersonation token does not represent the expected subject")
    return tokens


def release_auth_token(tokens):
    """
    End one impersonation session obtained from get_auth_token.

    Nothing else logs these sessions out, so a caller that does not release its
    token leaves one Keycloak session behind per call. Cleanup failures are
    logged, never raised, so they cannot replace the caller's own result.
    """
    refresh_token = (tokens or {}).get("refresh_token")
    if not refresh_token:
        return
    try:
        get_keycloak_openid().logout(refresh_token)
    except Exception:
        _log.warning("Could not close a Keycloak impersonation session", exc_info=True)

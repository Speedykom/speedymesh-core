"""Keycloak standard token exchange for the signed-in admin of one request.

The portal's access token goes in; a token for the relay client, limited to the
app's audience, comes out. It is used for the one call the request makes and
then dropped: it is never cached, stored, logged or given a refresh token.
"""

import base64
import json
import logging

import requests
from django.conf import settings

from utils.keycloak_auth import _keycloak_url

logger = logging.getLogger(__name__)

TOKEN_EXCHANGE = "urn:ietf:params:oauth:grant-type:token-exchange"
ACCESS_TOKEN = "urn:ietf:params:oauth:token-type:access_token"
MAX_RESPONSE_BYTES = 64 * 1024


class ExchangeFailed(Exception):
    """No token was obtained, so nothing was sent to the app."""


def token_claims(token):
    """The claims of a token Keycloak itself just issued to this process, or {}.

    Not a verification of the token: it came straight from the token endpoint.
    What is checked is that it names the person and the audience asked for.
    """
    try:
        payload = token.split(".")[1]
        claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    except (AttributeError, IndexError, ValueError, TypeError):
        return {}
    return claims if isinstance(claims, dict) else {}


def _audiences(claims):
    audience = claims.get("aud")
    if isinstance(audience, str):
        return {audience}
    return {item for item in audience if isinstance(item, str)} if isinstance(audience, list) else set()


def exchange_for_app(subject_token, app, expected_subject):
    """An access token for ``expected_subject`` issued to ``app``'s relay client.

    Raises ExchangeFailed when Keycloak refuses or cannot be reached, answers
    something that is not a token, or the token does not name exactly the
    expected person and the app's audience. Only the access token is returned:
    a refresh token in the answer is discarded unread.
    """
    config = settings.KEYCLOAK_CONFIG
    url = f"{_keycloak_url(config, 'KEYCLOAK_INTERNAL_URL')}realms/{config['KEYCLOAK_REALM']}/protocol/openid-connect/token"
    try:
        response = requests.post(
            url,
            data={
                "grant_type": TOKEN_EXCHANGE,
                "client_id": app.relay_client_id,
                "client_secret": app.relay_client_secret,
                "subject_token": subject_token,
                "subject_token_type": ACCESS_TOKEN,
                "requested_token_type": ACCESS_TOKEN,
                "audience": app.audience,
            },
            headers={"Accept": "application/json"},
            timeout=settings.APP_ACCESS_TIMEOUT_SECONDS,
            allow_redirects=False,
            stream=True,
        )
        try:
            raw = response.raw.read(MAX_RESPONSE_BYTES + 1, decode_content=True)
        except Exception as error:  # urllib3 read errors (timeout, cut connection) are not requests errors
            logger.warning("App access token exchange unreadable app=%s error=%s", app.app_id, type(error).__name__)
            raise ExchangeFailed("unreadable") from None
        finally:
            response.close()
    except requests.RequestException as error:
        # The exception text can carry the request; log its class only.
        logger.warning("App access token exchange failed app=%s error=%s", app.app_id, type(error).__name__)
        raise ExchangeFailed("unreachable") from None
    if response.status_code != 200 or len(raw) > MAX_RESPONSE_BYTES:
        logger.warning("App access token exchange refused app=%s status=%s", app.app_id, response.status_code)
        raise ExchangeFailed("refused")
    try:
        token = json.loads(raw).get("access_token")
    except (ValueError, AttributeError):
        token = None
    if not isinstance(token, str) or not token:
        raise ExchangeFailed("invalid")
    claims = token_claims(token)
    if claims.get("sub") != expected_subject or app.audience not in _audiences(claims):
        logger.warning("App access token exchange named the wrong subject or audience app=%s", app.app_id)
        raise ExchangeFailed("invalid")
    return token

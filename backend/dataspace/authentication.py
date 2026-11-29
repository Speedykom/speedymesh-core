"""Connector authentication for the Adapter API (SPEED-1265).

The six `/api/dataspace/*` endpoints are called by dataspace connectors, never
by screens or people (ADR 2026-09-24 §7). A connector logs in with the OAuth2
client-credentials grant against its own confidential Keycloak client and calls
the Adapter API with the resulting bearer token.

This module replaces the Keycloak bearer/UMA middleware on those six paths:

* :class:`ConnectorAuthentication` introspects the bearer token once, with the
  backend's own Keycloak client, and decides on the returned claims: the token
  must be active, belong to a service account, and carry the client it was
  issued to. A person's token fails the service-account check and is refused
  with 403. The backend never holds a connector's client secret: a Keycloak
  introspection answers with the token's own claims whatever confidential
  client performs it, so the token's ``client_id``/``azp`` is what identifies
  the caller.
* :class:`ConnectorAllowListPermission` refuses any connector whose client id
  is not in ``settings.DATASPACE_CONNECTOR_CLIENT_IDS`` with a 403. An empty
  allow-list refuses every call, so a merge alone leaves the API closed.
* :class:`ConnectorSwitchedOnPermission` refuses a connector the platform
  operator switched off on its ``DataspaceConnector`` row with a 403, from
  its next call on, with no redeploy (SPEED-1834).
"""

import logging

from django.conf import settings
from keycloak.exceptions import KeycloakConnectionError
from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import APIException, AuthenticationFailed, PermissionDenied
from rest_framework.permissions import BasePermission

from utils.keycloak_auth import get_keycloak_openid

from .models import DataspaceConnector

logger = logging.getLogger(__name__)


class IdentityProviderUnavailable(APIException):
    """Keycloak could not answer; the token says nothing about the caller."""

    status_code = 503
    default_detail = "Identity provider unavailable, please retry."
    default_code = "identity-provider-unavailable"


def _identity_provider_unavailable(exc: Exception) -> bool:
    """True when the introspection call failed because Keycloak is unreachable.

    A token Keycloak rejects says something about the token (401/403); a
    timeout, a refused connection or a 5xx says nothing about it, and
    answering 401 there would tell a connector its credentials are invalid
    while the identity provider is simply down. Same split as the Keycloak
    middleware (SPEED-1040).
    """
    if isinstance(exc, KeycloakConnectionError):
        return True
    code = getattr(exc, "response_code", None)
    return isinstance(code, int) and code >= 500


def _is_service_account(claims: dict) -> bool:
    """True for a client-credentials token, never for a person's token.

    A client-credentials token carries the issuing client's service-account
    username (``service-account-<client-id>``); a person's token carries the
    person's username (``alice``) and fails this check.
    """
    return str(claims.get("preferred_username") or "").startswith("service-account-")


class ConnectorPrincipal:
    """The authenticated connector, returned as DRF's ``request.user``.

    It is deliberately not a Django model: connectors have no account in the
    database. ``client_id`` is the Keycloak client id of the calling connector.
    """

    is_authenticated = True
    is_anonymous = False

    def __init__(self, client_id: str):
        self.client_id = client_id

    @property
    def pk(self):
        # DRF's throttles key authenticated callers on ``request.user.pk``;
        # a connector has no database row, so its client id is the identity.
        return self.client_id

    def __str__(self) -> str:
        return f"connector:{self.client_id}"


class ConnectorAuthentication(BaseAuthentication):
    """Keyword-free Bearer authentication for connector client credentials."""

    def authenticate_header(self, request):
        # A missing/invalid credential answers 401 with WWW-Authenticate:
        # Bearer, not DRF's default 403 (contract §2, RFC 9110).
        return "Bearer"

    @staticmethod
    def _bearer_token(request):
        authorization = request.META.get("HTTP_AUTHORIZATION", "")
        parts = authorization.split()
        if len(parts) != 2 or parts[0].lower() != "bearer":
            return None
        return parts[1]

    @staticmethod
    def _introspect(keycloak_openid, token):
        """Introspect `token`; None when Keycloak says it is not active.

        Keycloak reports the token's own claims and does not bind them to the
        introspecting client, so one introspection with the backend's client is
        enough to decide who the caller is.
        """
        try:
            return keycloak_openid.introspect(token)
        except KeycloakConnectionError as exc:
            raise IdentityProviderUnavailable() from exc
        except Exception as exc:
            if _identity_provider_unavailable(exc):
                raise IdentityProviderUnavailable() from exc
            logger.info("Connector token introspection refused: %s", exc)
            return None

    def authenticate(self, request):
        token = self._bearer_token(request)
        if token is None:
            return None  # NotAuthenticated -> 401 + WWW-Authenticate: Bearer

        claims = self._introspect(get_keycloak_openid(request), token)
        if not claims or not claims.get("active"):
            raise AuthenticationFailed("The connector token is not active.")

        # An active token that is not a service account is a person's token.
        # The Adapter API refuses people outright (403). Name the client the
        # token was issued to (``azp``) before refusing, so the call's audit
        # row carries it instead of "anonymous" (SPEED-1265 review).
        if not _is_service_account(claims):
            request.connector_client_id = str(claims.get("azp") or claims.get("client_id") or "")
            raise PermissionDenied("Only dataspace connectors may call the Adapter API.")

        client_id = str(claims.get("client_id") or claims.get("azp") or "")
        if not client_id:
            raise PermissionDenied("Only dataspace connectors may call the Adapter API.")

        # Recorded before the allow-list check so a refused call can still be
        # audited back to the connector that made it.
        request.connector_client_id = client_id
        return (ConnectorPrincipal(client_id), token)


class ConnectorAllowListPermission(BasePermission):
    """Only connectors on ``settings.DATASPACE_CONNECTOR_CLIENT_IDS`` get through.

    An empty allow-list refuses every call. The class is a separate guard from
    the authentication class on purpose: authentication answers "is this an
    active connector token?", the allow-list answers "is this connector
    trusted by this deployment?" (Adapter API §2, ADR 2026-09-24 §7).
    """

    message = "This connector is not on the Adapter API's allow-list."

    def has_permission(self, request, view):
        client_id = getattr(request, "connector_client_id", None)
        allow_list = getattr(settings, "DATASPACE_CONNECTOR_CLIENT_IDS", [])
        return bool(client_id) and client_id in allow_list


class ConnectorSwitchedOnPermission(BasePermission):
    """A connector the platform operator switched off gets no further (SPEED-1834).

    Read from the database on every call, so switching a connector off takes
    effect on its next call, where the allow-list needs a redeploy. Checked
    after the allow-list: a connector with no ``DataspaceConnector`` row is not
    switched off, it serves nothing.
    """

    message = "This connector was switched off by the platform operator."

    def has_permission(self, request, view):
        client_id = getattr(request, "connector_client_id", None)
        return not DataspaceConnector.objects.filter(client_id=client_id, enabled=False).exists()

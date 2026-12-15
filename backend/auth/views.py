import hmac
import json
import logging
import os
import secrets
import string
from datetime import datetime, timedelta

import jwt
import redis
from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.mail import EmailMultiAlternatives
from django.core.validators import validate_email
from django.http import JsonResponse
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from jinja2 import Template
from keycloak.exceptions import KeycloakAuthenticationError, KeycloakError
from rest_framework import status
from rest_framework.permissions import AllowAny, BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from auth.checks import password_reset_signing_key_is_valid
from core.settings import DEFAULT_FROM_EMAIL
from gis_embed.grants import revoke_subject_grants as revoke_gis_embed_grants
from hop import manager
from hop.views import clear_hop_proxy_session, redis_client_for_hop, start_workspace_async
from mailer.brand import email_brand
from mailer.sender import SendMail, _resolve_language, _user_language
from mailer.templates.verify_email import verifyEmailTemplateView
from mcp.facade import revoke_user_grants_on_logout
from utils.audit_logger import audit_logger
from utils.env_configs import PASSWORD_RESET_SIGNING_KEY, REST_REDIRECT_URI
from utils.keycloak_auth import (
    get_keycloak_admin,
    get_keycloak_openid,
)

PASSWORD_RESET_PURPOSE = "password_reset"
PASSWORD_RESET_TOKEN_TTL = timedelta(minutes=30)
# One message for every outcome a caller is allowed to tell apart: an address
# with an account, one without, and one we declined to look up.
PASSWORD_RESET_ACCEPTED_MESSAGE = "Reset password link has been sent to your email"
# A used token stays on record slightly longer than it is accepted for, so it can
# never come back as unused while the signature is still valid.
PASSWORD_RESET_USED_GRACE = timedelta(minutes=1)


logger = logging.getLogger(__name__)


def _password_reset_signing_key_is_valid() -> bool:
    return password_reset_signing_key_is_valid(PASSWORD_RESET_SIGNING_KEY)


def _password_reset_used_key(jti: str) -> str:
    return f"password_reset_used:{jti}"


def _claim_reset_token(jti: str, expires_at: int) -> bool:
    """Record a reset token as used, returning False if it already was.

    The link is a single-use credential: it sits in a mailbox for 30 minutes,
    and both the email and the expired screen promise it only works once.
    SET NX is what makes that true under a double submit — of two concurrent
    requests only the one that creates the key may go on to set a password.
    """
    ttl = int(expires_at - datetime.utcnow().timestamp() + PASSWORD_RESET_USED_GRACE.total_seconds())
    return bool(redis_client_for_hop.set(_password_reset_used_key(jti), "1", nx=True, ex=max(ttl, 1)))


def _release_reset_token(jti: str) -> None:
    """Give a claimed token back after a failure the user can correct.

    A password Keycloak turns down on policy must not burn the link, or the
    user has to request a new email just to type a longer password.
    """
    try:
        redis_client_for_hop.delete(_password_reset_used_key(jti))
    except Exception:
        # Nothing to do but leave it claimed; the user can request a new link.
        logger.exception("Failed to release a password reset token after a rejected password")


def _reset_token_is_used(jti: str) -> bool:
    return bool(redis_client_for_hop.exists(_password_reset_used_key(jti)))


# Password verification hardening: classifying every Keycloak answer
# from the current-password check, failing closed on anything unknown, capping
# failed attempts, and closing the session the password grant opens.
PASSWORD_VERIFY_FAILURE_CAP = 3
PASSWORD_VERIFY_WINDOW_SECONDS = 12 * 60 * 60


class _PasswordVerifyError(Exception):
    """Internal: a classified outcome of checking the current password.

    The view turns this into a JsonResponse, so Keycloak internals never leak
    to the caller.
    """

    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.message = message


def _password_verify_failure_key(username: str) -> str:
    return f"auth:password_verify_failures:{username}"


class _PasswordVerifyRedisError(Exception):
    pass


def _reserve_password_verify_attempt(username: str) -> bool:
    """Reserve one of the user's password verification attempts."""
    key = _password_verify_failure_key(username)
    try:
        with redis_client_for_hop.pipeline() as pipe:
            while True:
                try:
                    pipe.watch(key)
                    raw = pipe.get(key)
                    current = int(raw) if raw is not None else 0
                    if current >= PASSWORD_VERIFY_FAILURE_CAP:
                        pipe.unwatch()
                        return False
                    pipe.multi()
                    pipe.set(key, str(current + 1), ex=PASSWORD_VERIFY_WINDOW_SECONDS)
                    pipe.execute()
                    return True
                except redis.exceptions.WatchError:
                    continue
    except Exception:
        logger.exception("Redis unavailable while reserving a password-verify attempt")
        raise _PasswordVerifyRedisError from None


def _release_password_verify_attempt(username: str) -> None:
    """Release a reservation when Keycloak did not classify it as a failure."""
    key = _password_verify_failure_key(username)
    try:
        remaining = redis_client_for_hop.decr(key)
        if remaining <= 0:
            redis_client_for_hop.delete(key)
    except Exception:
        logger.exception("Redis unavailable while releasing a password-verify attempt")


def _clear_password_verify_failures(username: str) -> None:
    try:
        redis_client_for_hop.delete(_password_verify_failure_key(username))
    except Exception:
        logger.exception("Redis unavailable while clearing password-verify failures")


def _parse_keycloak_token_error(error: Exception) -> dict:
    """Extract ``error`` / ``error_description`` from a Keycloak error's body.

    python-keycloak 5.0.0 only exposes ``response_code`` / ``response_body`` /
    ``error_message`` on exceptions, so the OAuth error fields live in the body.
    """
    import json as _json

    body = getattr(error, "response_body", None) or b""
    if isinstance(body, bytes):
        try:
            body = _json.loads(body)
        except ValueError:
            return {}
    if isinstance(body, dict):
        return {
            "error": body.get("error"),
            "error_description": body.get("error_description"),
        }
    return {}


def _keycloak_error_is_pending_required_action(error: Exception) -> bool:
    """Keycloak 400 "Account is not fully set up" (creds accepted, required action pending)."""
    if getattr(error, "response_code", None) != 400:
        return False
    detail = _parse_keycloak_token_error(error).get("error_description") or ""
    return detail == "Account is not fully set up"


def _close_keycloak_session(keycloak_openid, tokens: dict) -> None:
    """Best-effort end of the Keycloak session the password grant opened.

    Failures are logged, never raised, so cleanup can never replace the caller's
    own result (same pattern as keycloak_impersonation.end_keycloak_session).
    """
    refresh_token = (tokens or {}).get("refresh_token")
    if not refresh_token:
        return
    try:
        keycloak_openid.logout(refresh_token)
    except Exception:
        logger.exception("Could not close a Keycloak session opened for password verification")


def _verify_current_password(request, user_id: str, username: str, current_password: str) -> None:
    """Verify ``current_password`` for ``username``, classifying Keycloak's answer.

    Raises ``_PasswordVerifyError`` with the status the view must return:
      * 429 when the per-window attempt cap is reached (Keycloak untouched)
      * 400 on a wrong password (401 invalid_grant), counted + audited
      * 503 on a misconfiguration (invalid_client / any unknown answer), never counted
    Returns None (and closes the Keycloak session) when the password is correct,
    or when credentials were accepted but a required action is pending.
    """
    try:
        reserved = _reserve_password_verify_attempt(username)
    except _PasswordVerifyRedisError:
        raise _PasswordVerifyError(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Unable to verify the current password. Please try again later.",
        ) from None
    if not reserved:
        raise _PasswordVerifyError(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Unable to verify the current password. Please try again later.",
        )

    try:
        keycloak_openid = get_keycloak_openid(request)
        tokens = keycloak_openid.token(username, current_password)
    except KeycloakAuthenticationError as error:
        detail = _parse_keycloak_token_error(error)
        if detail.get("error") == "invalid_grant":
            audit_logger.log_event(
                event_type="PASSWORD_VERIFICATION_FAILED",
                resource_type="user",
                resource_id=user_id,
                request=request,
                user_id=user_id,
                metadata={
                    "target_user_id": str(user_id),
                    "reason": detail.get("error_description", "invalid_grant"),
                },
            )
            raise _PasswordVerifyError(status.HTTP_400_BAD_REQUEST, "Current password is incorrect") from None
        _release_password_verify_attempt(username)
        # invalid_client (wrong client secret) or any other 401: a server-side
        # misconfiguration, never the user's mistake, never counted.
        raise _PasswordVerifyError(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Unable to verify the current password. Please try again later.",
        ) from None
    except KeycloakError as error:
        # Keycloak accepted the credentials but a required action is pending
        # (e.g. "Account is not fully set up"): treat as verified, nothing to close.
        if _keycloak_error_is_pending_required_action(error):
            _clear_password_verify_failures(username)
            return
        _release_password_verify_attempt(username)
        # Anything else we cannot interpret: fail closed.
        logger.exception("Keycloak returned an uninterpretable answer while verifying the current password")
        raise _PasswordVerifyError(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Unable to verify the current password. Please try again later.",
        ) from None
    except Exception:
        _release_password_verify_attempt(username)
        logger.exception("Unexpected error while verifying the current password")
        raise _PasswordVerifyError(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Unable to verify the current password. Please try again later.",
        ) from None

    _close_keycloak_session(keycloak_openid, tokens)
    _clear_password_verify_failures(username)


class KeycloakTokenAPI(APIView):
    permission_classes = [AllowAny]
    throttle_scope = "auth"
    """
    endpoint for generating bearer token based on username and password
    """

    @swagger_auto_schema(
        operation_summary="Login — get Keycloak Bearer token",
        operation_description=(
            "Exchange Keycloak username and password for a Bearer token. "
            "Copy the `bearer_token` value from the response, then click the **Authorize** button "
            "at the top of this page and enter it as: `Bearer <token>`."
        ),
        tags=["Auth"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["username", "password"],
            properties={
                "username": openapi.Schema(type=openapi.TYPE_STRING),
                "password": openapi.Schema(type=openapi.TYPE_STRING),
            },
        ),
        responses={
            200: openapi.Schema(
                type=openapi.TYPE_OBJECT,
                properties={
                    "bearer_token": openapi.Schema(type=openapi.TYPE_STRING),
                    "refresh_token": openapi.Schema(type=openapi.TYPE_STRING),
                },
            ),
            400: "Missing username or password",
            401: "Authentication failed",
        },
    )
    def post(self, request, *args, **kwargs):
        """
        method used to get token based on valid username and password
        """
        try:
            username = request.data.get("username")
            password = request.data.get("password")

            if not username or not password:
                return Response({"error": "username/ password validation"}, status=status.HTTP_400_BAD_REQUEST)

            keycloak_openid = get_keycloak_openid(request)

            token = keycloak_openid.token(username=username, password=password, grant_type=["password"])

            return Response(
                {"bearer_token": token["access_token"], "refresh_token": token["refresh_token"]},
                status=status.HTTP_200_OK,
            )

        except Exception:
            return Response({"error": "authentication failed"}, status=status.HTTP_401_UNAUTHORIZED)


class LoginAPI(APIView):
    permission_classes = [AllowAny]
    throttle_scope = "auth"

    @swagger_auto_schema(
        operation_summary="Login — get Keycloak Bearer token",
        operation_description="Exchange Keycloak username and password for a Bearer token.",
        tags=["Auth"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["username", "password"],
            properties={
                "username": openapi.Schema(type=openapi.TYPE_STRING),
                "password": openapi.Schema(type=openapi.TYPE_STRING),
            },
        ),
        responses={
            200: openapi.Schema(
                type=openapi.TYPE_OBJECT,
                properties={
                    "bearer_token": openapi.Schema(type=openapi.TYPE_STRING),
                    "refresh_token": openapi.Schema(type=openapi.TYPE_STRING),
                },
            ),
            400: "Missing username or password",
            401: "Authentication failed",
        },
    )
    def post(self, request, *args, **kwargs):
        try:
            username = request.data.get("username")
            password = request.data.get("password")

            if not username or not password:
                return Response({"error": "username/password required"}, status=status.HTTP_400_BAD_REQUEST)

            keycloak_openid = get_keycloak_openid(request)
            token = keycloak_openid.token(username=username, password=password, grant_type=["password"])

            decoded = jwt.decode(token["access_token"], options={"verify_signature": False})
            return Response(
                {
                    "bearer_token": token["access_token"],
                    "refresh_token": token["refresh_token"],
                    "user_id": decoded.get("sub"),
                    "email": decoded.get("email"),
                },
                status=status.HTTP_200_OK,
            )

        except Exception:
            return Response({"error": "authentication failed"}, status=status.HTTP_401_UNAUTHORIZED)


class Roles(APIView):
    keycloak_scopes = {
        "GET": "user:read",
    }

    @swagger_auto_schema(
        tags=["Auth"],
        operation_summary="Get current user roles",
        operation_description="Returns the list of Keycloak roles assigned to the currently authenticated user.",
        responses={
            200: openapi.Schema(
                type=openapi.TYPE_OBJECT,
                properties={
                    "roles": openapi.Schema(type=openapi.TYPE_ARRAY, items=openapi.Schema(type=openapi.TYPE_STRING)),
                },
            ),
            401: "Not authenticated",
        },
    )
    def get(self, request):
        current_user = request.current_user
        # CurrentUserMiddleware sets current_user to None on any resolution
        # failure (missing/invalid token, Keycloak unreachable, JWKS failure).
        # Fail closed with 401 instead of a 500 on None.get() (SPEED-672).
        if current_user is None:
            return Response({"error": "Not authenticated"}, status=status.HTTP_401_UNAUTHORIZED)
        roles = current_user.get("roles", [])
        return Response({"roles": roles}, status=status.HTTP_200_OK)


class Authorization(APIView):
    permission_classes = [AllowAny]

    """
    API to get details of current logged in user
    """

    @swagger_auto_schema(
        tags=["Auth"],
        operation_summary="Get current user info",
        operation_description="Returns details of the currently authenticated user, including team/org membership status.",
        responses={
            200: openapi.Schema(
                type=openapi.TYPE_OBJECT,
                properties={
                    "success": openapi.Schema(type=openapi.TYPE_BOOLEAN),
                    "team_org_membership": openapi.Schema(type=openapi.TYPE_BOOLEAN),
                },
            ),
            401: "Invalid or expired token",
        },
    )
    def get(self, request, *args, **kwargs):
        """
        Endpoint for getting details of the current logged in user
        """
        reqToken: str = request.META.get("HTTP_AUTHORIZATION")
        if reqToken is None:
            return Response({"error": "Authorization header was not provider or invalid"})

        # Accept "bearer" in any case.
        scheme, _, token = reqToken.strip().partition(" ")
        access_token = token.strip() if scheme.lower() == "bearer" else reqToken
        keycloak_openid = get_keycloak_openid(request)
        token_info = keycloak_openid.introspect(access_token)
        if not token_info["active"]:
            return Response({"error": "Authorization token is invalid or expired"}, status=status.HTTP_401_UNAUTHORIZED)

        current_user = request.current_user
        # Guard against an unresolved user (None) so we fail closed with 401
        # instead of a 500 on None['team_org_membership'] (SPEED-672).
        if current_user is None:
            return Response({"error": "Invalid or expired token"}, status=status.HTTP_401_UNAUTHORIZED)
        return Response(
            {"success": True, "team_org_membership": current_user.get("team_org_membership")}, status=status.HTTP_200_OK
        )


class Logout(APIView):
    permission_classes = [AllowAny]

    """
    API to logout user
    """

    @swagger_auto_schema(
        tags=["Auth"],
        operation_summary="Logout",
        operation_description=(
            "Clears the caller's local session. If a valid bearer token is "
            "presented, additionally revokes ALL of that user's Keycloak "
            "sessions (log out everywhere) and stops their Hop containers. "
            "A missing, expired or invalid token still returns 200 after local "
            "cleanup and performs no privileged action."
        ),
        responses={
            200: "Logout successful",
        },
    )
    def post(self, request, *args, **kwargs):
        """Log the caller out.

        Security: the privileged side effects (stopping the user's Hop
        containers and revoking their Keycloak sessions) are performed ONLY
        for a subject proven by token introspection — never for a subject read
        from an unverified JWT. A forged or unsigned token fails introspection,
        so an attacker cannot log out or disrupt another user. A missing,
        expired or invalid token still clears the local session but performs no
        privileged action.

        Session scope: this revokes ALL of the caller's Keycloak sessions
        (log out everywhere), which is the safe default for an explicit logout.
        """
        # Always clear the local session, regardless of what follows.
        try:
            verified_sub = self._verified_subject(request)

            if verified_sub is not None:
                self._revoke_user(verified_sub)
        finally:
            request.session.flush()

        return Response("logout successful", status=status.HTTP_200_OK)

    @staticmethod
    def _verified_subject(request):
        """Return the token subject only if introspection confirms the token is
        active; otherwise None. Never trusts an unverified JWT."""
        header = request.headers.get("Authorization") or ""
        parts = header.split()
        if len(parts) != 2 or parts[0].lower() != "bearer":
            return None
        token = parts[1]
        try:
            token_info = get_keycloak_openid(request).introspect(token)
        except Exception as e:
            logger.warning("logout: token introspection failed: %s", e)
            return None
        if not token_info.get("active"):
            return None
        return token_info.get("sub")

    @staticmethod
    def _revoke_user(user_id):
        """Best-effort: stop the verified caller's Hop containers and revoke
        their Keycloak sessions. Each step is isolated so one failure (e.g.
        Keycloak or Docker down) never blocks the local session flush."""
        try:
            # First and independent of Keycloak: a portal logout ends the
            # user's MCP grants even when Keycloak is unreachable (SPEED-1326).
            revoke_user_grants_on_logout(user_id)
        except Exception as e:
            logger.warning("logout: MCP grant revocation failed for %s: %s", user_id, e)
        try:
            revoke_gis_embed_grants(user_id)
        except Exception as e:
            logger.warning("logout: GIS embed grant revocation failed for %s: %s", user_id, e)
        try:
            keycloak_admin = get_keycloak_admin()
        except Exception as e:
            logger.warning("logout: keycloak admin init failed for %s: %s", user_id, e)
            return
        try:
            username = keycloak_admin.get_user(user_id).get("username")
        except Exception as e:
            logger.warning("logout: could not resolve user %s: %s", user_id, e)
            username = None

        if username:
            try:
                # Revoke the iframe's opaque session before releasing its
                # workspace slot. This keeps a five-minute proxy cookie from
                # surviving logout if that slot is later reused.
                clear_hop_proxy_session(username)
            except Exception as e:
                # A Redis failure must not prevent the normal Docker and
                # Keycloak logout cleanup from continuing.
                logger.warning("logout: hop proxy session revocation failed for %s: %s", username, e)

            try:
                # A user who is queued and logs out never comes back to claim
                # their entry. Left at the queue tail it refuses every later
                # login while a slot is free, so drop it (and any in-flight
                # checkout claim) with the rest of the user's workspace state.
                label = manager.hop_instance_label(username)
                redis_client_for_hop.lrem(manager.QUEUE_NAME, 0, label)
                redis_client_for_hop.lrem(manager.QUEUE_PROCESSING_NAME, 0, label)
            except Exception as e:
                logger.warning("logout: hop waiting-queue cleanup failed for %s: %s", username, e)

            try:
                client = manager.get_client()
                label = manager.hop_instance_label(username)
                for container in manager.list_hop_containers(client):
                    if container.labels.get(manager.HOP_INSTANCE_LABEL) == label:
                        manager.stop_container(container, remove=True, force=True, timeout=0)
            except Exception as e:
                logger.warning("logout: hop container cleanup failed for %s: %s", username, e)

        try:
            keycloak_admin.user_logout(user_id)
        except Exception as e:
            logger.warning("logout: keycloak session revocation failed for %s: %s", user_id, e)


class KeyCloakLoginAPI(APIView):
    permission_classes = [AllowAny]
    throttle_scope = "auth"

    """
    API for authenticating with Keycloak (exchange code for token)
    """

    @swagger_auto_schema(
        tags=["Auth"],
        operation_summary="Exchange authorization code for token",
        operation_description="Exchanges a Keycloak OAuth authorization code for an access token. Also provisions a Hop container for the user if one does not already exist.",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["code"],
            properties={
                "code": openapi.Schema(
                    type=openapi.TYPE_STRING, description="OAuth authorization code from Keycloak redirect"
                ),
            },
        ),
        responses={
            200: "Keycloak credentials including access_token, refresh_token, and permissions",
            400: "Missing authorization code",
            401: "Authentication failed",
        },
    )
    def post(self, request, *args, **kwargs):
        """
        Endpoint for authenticating with Keycloak (exchange code for token)
        """
        try:
            config = settings.KEYCLOAK_CONFIG
            keycloak = get_keycloak_openid(request)

            code = request.data.get("code", None)
            if not code:
                logger.error("Login failed: Authorization code missing")
                return Response(
                    {"result": "Login failed - missing authorization code"}, status=status.HTTP_400_BAD_REQUEST
                )

            # The pipeline-copilot audience is a default client scope of the
            # portal client on Copilot deployments (keycloak init), so it is
            # never requested: Keycloak 25 rejects an unassigned requested
            # scope with invalid_scope.
            scope = "openid email profile offline_access roles"

            credentials = keycloak.token(
                grant_type="authorization_code",
                code=code,
                redirect_uri=config["KEYCLOAK_REDIRECT_URI"] + "/",
                scope=scope,
            )

            if not credentials:
                logger.warning("Invalid credentials received")
                return Response(
                    {"result": "authentication failed, invalid credentials"}, status=status.HTTP_401_UNAUTHORIZED
                )

            keycloak_admin = get_keycloak_admin()
            client_id = config["KEYCLOAK_CLIENT_ID"]
            client_id = keycloak_admin.get_client_id(client_id)
            client_authz_settings = keycloak_admin.get_client_authz_settings(client_id=client_id)
            keycloak.authorization.load_config(client_authz_settings)

            user_permissions = keycloak.get_permissions(credentials["access_token"])
            if user_permissions is None:
                logger.error("No permissions returned for user")
                return Response(
                    {"result": "Authentication failed - no user permissions available"},
                    status=status.HTTP_401_UNAUTHORIZED,
                )

            credentials["permissions"] = list(map(lambda p: {"name": p.name, "scopes": p.scopes}, user_permissions))

            username_suffix = jwt.decode(credentials["id_token"], options={"verify_signature": False}).get(
                "preferred_username"
            )
            user_id = jwt.decode(credentials["id_token"], options={"verify_signature": False}).get("sub")

            decoded_access = jwt.decode(credentials["access_token"], options={"verify_signature": False})
            user_realm_roles = set(decoded_access.get("realm_access", {}).get("roles", []))
            NON_DATA_ROLES = {"super_admin", "organization_admin"}
            needs_hop_instance = not user_realm_roles.intersection(NON_DATA_ROLES)

            if not needs_hop_instance:
                return Response(credentials, status=status.HTTP_200_OK)

            # Lazy mode waits until Playground is opened. Login mode starts the
            # same worker immediately, but never holds the auth response behind
            # a legacy-workspace migration or container readiness wait.
            if os.getenv("HOP_PROVISIONING", "login").lower() == "lazy":
                return Response(credentials, status=status.HTTP_200_OK)

            start_workspace_async(username_suffix, user_id)
            return Response(credentials, status=status.HTTP_200_OK)

        except Exception as e:
            logger.exception("Keycloak login failed (%s)", type(e).__name__)
            return Response(
                {
                    "result": "authentication failed",
                    "error_type": type(e).__name__,
                    "detail": str(e),
                },
                status=status.HTTP_401_UNAUTHORIZED,
            )

    """API to refresh and update keycloak access token
    """

    @swagger_auto_schema(
        tags=["Auth"],
        operation_summary="Refresh access token",
        operation_description="Exchange a Keycloak refresh token for a new access token.",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["refresh_token"],
            properties={
                "refresh_token": openapi.Schema(type=openapi.TYPE_STRING, description="Keycloak refresh token"),
            },
        ),
        responses={
            200: "New Keycloak token response",
            400: "Failed to get access token",
        },
    )
    def put(self, request, *args, **kwargs):
        """
        Endpoint for refreshing and updating Keycloak access token
        """
        refresh_token = request.data.get("refresh_token", None)
        if not refresh_token:
            return Response({"result": "refresh_token required"}, status=status.HTTP_400_BAD_REQUEST)

        try:
            keycloak = get_keycloak_openid(request)
            token = keycloak.refresh_token(refresh_token)
            return Response(token, status=status.HTTP_200_OK)
        except Exception:
            return Response({"result": "Failed to refresh access token."}, status=status.HTTP_400_BAD_REQUEST)


class IsKeycloakAuthenticated(BasePermission):
    def has_permission(self, request, view):
        auth_header = request.META.get("HTTP_AUTHORIZATION", "").split()
        if len(auth_header) != 2 or auth_header[0].lower() != "bearer":
            return False

        try:
            userinfo = get_keycloak_openid(request).userinfo(auth_header[1])
        except Exception:
            return False

        if not isinstance(userinfo, dict) or not userinfo.get("sub"):
            return False

        request.userinfo = userinfo
        return True


class PasswordAPI(APIView):
    throttle_scope = "auth"

    def get_permissions(self):
        if self.request.method == "POST":
            return [AllowAny()]
        return [IsKeycloakAuthenticated()]

    """
    API view to create, update Keycloak user password after reset request
    """

    @swagger_auto_schema(
        tags=["Auth"],
        operation_summary="Set password after reset",
        operation_description="Set a new Keycloak password using a reset token received by email.",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["newPassword", "confirmPassword", "token"],
            properties={
                "newPassword": openapi.Schema(type=openapi.TYPE_STRING, description="New password"),
                "confirmPassword": openapi.Schema(type=openapi.TYPE_STRING, description="Must match newPassword"),
                "token": openapi.Schema(type=openapi.TYPE_STRING, description="JWT reset token from the email link"),
            },
        ),
        responses={
            200: "Password created successfully",
            400: "Invalid password or reset token",
            401: "Token expired or invalid",
            500: "Unable to create user password",
        },
    )
    def post(self, request, *args, **kwargs):
        """
        Endpoint for changing password
        """
        newPassword = request.data.get("newPassword", None)
        confirmPassword = request.data.get("confirmPassword", None)
        token = request.data.get("token", None)

        if not newPassword or newPassword != confirmPassword:
            return Response({"errorMessage": "Invalid password"}, status=status.HTTP_400_BAD_REQUEST)

        if len(newPassword) < 8:
            return Response(
                {"errorMessage": "Password must be at least 8 characters"}, status=status.HTTP_400_BAD_REQUEST
            )

        try:
            if not _password_reset_signing_key_is_valid():
                raise jwt.InvalidTokenError
            if not token or not isinstance(token, str):
                raise jwt.InvalidTokenError
            decode = jwt.decode(token, PASSWORD_RESET_SIGNING_KEY, algorithms=["HS256"])
            if decode.get("purpose") != PASSWORD_RESET_PURPOSE:
                raise jwt.InvalidTokenError
            user_id = decode.get("id")
            jti = decode.get("jti")
            expires_at = decode.get("exp")
            if not user_id or not jti or not expires_at:
                raise jwt.InvalidTokenError
        except jwt.ExpiredSignatureError:
            return Response({"errorMessage": "Reset password token expired"}, status=status.HTTP_401_UNAUTHORIZED)
        except jwt.InvalidTokenError:
            return Response({"errorMessage": "Invalid reset password token"}, status=status.HTTP_401_UNAUTHORIZED)

        try:
            if not _claim_reset_token(jti, expires_at):
                logger.info("Rejected a password reset token that had already been used")
                return Response({"errorMessage": "Invalid reset password token"}, status=status.HTTP_401_UNAUTHORIZED)
        except Exception:
            logger.exception("Redis unavailable; cannot enforce single use of the password reset token")
            return Response(
                {"errorMessage": "Unable to create user password"}, status=status.HTTP_503_SERVICE_UNAVAILABLE
            )

        try:
            keycloak_admin = get_keycloak_admin()
            keycloak_admin.set_user_password(user_id=user_id, password=newPassword, temporary=False)

            audit_logger.log_event(
                event_type="PASSWORD_RESET_COMPLETED",
                resource_type="user",
                resource_id=user_id,
                request=request,
                user_id=user_id,
                metadata={"target_user_id": str(user_id)},
            )

            return Response({"message": "Password created successfully"}, status=status.HTTP_200_OK)
        except KeycloakError as error:
            # Keycloak rejects a password that fails the realm policy with a 4xx.
            # Report it as a 400 so the user sees which rule failed instead of a
            # generic server error they cannot act on.
            if 400 <= (error.response_code or 500) < 500:
                logger.info("Keycloak rejected the new password: %s", error)
                _release_reset_token(jti)
                return Response(
                    {"errorMessage": "Password does not meet the password policy"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            logger.exception("Keycloak failed to set the user password")
            return Response(
                {"errorMessage": "Unable to create user password"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
        except Exception:
            logger.exception("Unable to set the user password")
            return Response(
                {"errorMessage": "Unable to create user password"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    """
    API view to change Keycloak user password
    """

    @swagger_auto_schema(
        tags=["Auth"],
        operation_summary="Change user password",
        operation_description="Update the authenticated user's Keycloak password. Passwords must be sent over HTTPS.",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["currentPassword", "newPassword", "confirmPassword"],
            properties={
                "currentPassword": openapi.Schema(type=openapi.TYPE_STRING, description="Current password"),
                "newPassword": openapi.Schema(type=openapi.TYPE_STRING, description="New password"),
                "confirmPassword": openapi.Schema(type=openapi.TYPE_STRING, description="Must match newPassword"),
            },
        ),
        responses={
            200: "Password updated successfully",
            400: "Invalid password",
            429: "Too many failed verification attempts",
            500: "Unable to update user password",
            503: "Unable to verify the current password",
        },
    )
    def put(self, request, *args, **kwargs):
        """
        Endpoint for changing Keycloak password.

        Password transport is protected end to end by HTTPS; these values
        live only for the duration of this request, so no additional
        server-side encryption is applied to them.
        """
        new_password = request.data.get("newPassword")
        confirm_password = request.data.get("confirmPassword")
        current_password = request.data.get("currentPassword")

        userinfo = getattr(request, "userinfo", None)
        user_id = userinfo.get("sub") if userinfo else None
        if not user_id:
            return JsonResponse(
                {"errorMessage": "Unable to identify authenticated user"},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        if not current_password:
            return JsonResponse(
                {"errorMessage": "Current password is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not new_password or new_password != confirm_password:
            return JsonResponse(
                {"errorMessage": "Passwords do not match"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            keycloak_admin = get_keycloak_admin()
            username = keycloak_admin.get_user(user_id).get("username")
            try:
                _verify_current_password(request, user_id, username, current_password)
            except _PasswordVerifyError as error:
                return JsonResponse({"errorMessage": error.message}, status=error.status_code)

            keycloak_admin.set_user_password(
                user_id=user_id,
                password=new_password,
                temporary=False,
            )

            audit_logger.log_event(
                event_type="PASSWORD_CHANGED",
                resource_type="user",
                resource_id=user_id,
                request=request,
                metadata={"target_user_id": str(user_id)},
            )

            return JsonResponse({"message": "Password updated successfully"}, status=status.HTTP_200_OK)
        except Exception:
            logger.exception("Unable to update Keycloak user password")
            return JsonResponse(
                {"errorMessage": "Unable to update user password"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class ResetPasswordAPI(APIView):
    """
    API view to reset users password
    """

    permission_classes = [
        AllowAny,
    ]
    throttle_scope = "auth"

    @swagger_auto_schema(
        tags=["Auth"],
        operation_summary="Request password reset",
        operation_description="Send a password reset email to the user with the given email address.",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["email"],
            properties={
                "email": openapi.Schema(type=openapi.TYPE_STRING, description="Email address of the account to reset"),
                "user_language": openapi.Schema(
                    type=openapi.TYPE_STRING,
                    enum=["EN", "FR"],
                    description="Language for the reset email; defaults to the account's Keycloak locale.",
                ),
            },
        ),
        responses={
            200: "Reset password link sent if the address has an account",
            500: "Unable to reset the user password",
        },
    )
    def post(self, request, **kwargs):
        """
        Endpoint for sending email reset password.

        The response is identical whether or not the address has an account: a
        distinct status or message would let anyone enumerate registered emails.
        """
        if not _password_reset_signing_key_is_valid():
            # A deployment fault, not a per-address one: never the reassuring "link sent" when no
            # link can be sent, and the same answer for every address.
            logger.error("PASSWORD_RESET_SIGNING_KEY must be at least 32 bytes; cannot mint a password reset token")
            return Response(
                {"errorMessage": "Unable to reset the user password"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

        email = request.data.get("email")
        if not isinstance(email, str) or not email.strip():
            # Keycloak reads a blank email filter as "no filter" and returns the
            # whole realm, so users[0] below would mail a working reset link for
            # a stranger's account. Answer as we do for an address with no
            # account, so refusing to look it up is not itself observable.
            logger.info("Password reset requested without an email address")
            return Response({"message": PASSWORD_RESET_ACCEPTED_MESSAGE}, status=status.HTTP_200_OK)

        try:
            keycloak_admin = get_keycloak_admin()
            # exact: the email filter is a substring match by default, so
            # {"email": "a"} would enumerate every account containing an "a".
            # Keycloak emails are lowercase.
            users = keycloak_admin.get_users({"email": email.strip().lower(), "exact": True})
        except Exception:
            # A lookup failure is independent of whether the account exists, so
            # reporting it reveals nothing.
            logger.exception("Password reset request failed while looking up the account")
            return Response(
                {"errorMessage": "Unable to reset the user password"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

        user_language = request.data.get("user_language") or None

        if users:
            user = users[0]

            now = datetime.utcnow()
            payload = {
                "id": user["id"],
                "purpose": PASSWORD_RESET_PURPOSE,
                "jti": secrets.token_urlsafe(16),
                "iat": now,
                "exp": now + PASSWORD_RESET_TOKEN_TTL,
            }

            token = jwt.encode(payload, PASSWORD_RESET_SIGNING_KEY, algorithm="HS256")
            redirectUri = f"{REST_REDIRECT_URI}?tok={token}"
            if user_language:
                # So the page the link opens is in the same language as the email.
                redirectUri += f"&lang={user_language.lower()[:2]}"

            try:
                SendMail(
                    # None: subject follows the language resolved by the mailer.
                    None,
                    user,
                    redirectUri,
                    expiry_minutes=int(PASSWORD_RESET_TOKEN_TTL.total_seconds() // 60),
                    language=user_language,
                )
            except Exception as error:
                # Not logger.exception: SMTP errors carry the full recipient address.
                logger.error("Failed to send the password reset email error_type=%s", type(error).__name__)
        else:
            logger.info("Password reset requested for an address with no account")

        return Response({"message": PASSWORD_RESET_ACCEPTED_MESSAGE}, status=status.HTTP_200_OK)

    """
    API endpoint to verify reset password token
    """

    @swagger_auto_schema(
        tags=["Auth"],
        operation_summary="Verify reset password token",
        operation_description="Validate a JWT reset password token received from the reset email link.",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["token"],
            properties={
                "token": openapi.Schema(type=openapi.TYPE_STRING, description="JWT reset token from the email link"),
            },
        ),
        responses={
            200: 'Token is valid ({"valid": true})',
            401: "Token expired or invalid",
        },
    )
    def patch(self, request, *args, **kwargs):
        """
        Endpoint for reset password token verification
        """
        try:
            if not _password_reset_signing_key_is_valid():
                raise jwt.InvalidTokenError
            token = request.data.get("token")
            if not token or not isinstance(token, str):
                raise jwt.InvalidTokenError
            decode = jwt.decode(token, PASSWORD_RESET_SIGNING_KEY, algorithms=["HS256"])
            if decode.get("purpose") != PASSWORD_RESET_PURPOSE:
                raise jwt.InvalidTokenError
            jti = decode.get("jti")
            if not jti:
                raise jwt.InvalidTokenError

            try:
                already_used = _reset_token_is_used(jti)
            except Exception:
                logger.exception("Redis unavailable; could not check whether the reset token was used")
                already_used = False

            if already_used:
                return Response({"errorMessage": "Reset password token expired"}, status=status.HTTP_401_UNAUTHORIZED)

            return Response({"valid": True}, status=status.HTTP_200_OK)
        except jwt.ExpiredSignatureError:
            return Response({"errorMessage": "Reset password token expired"}, status=status.HTTP_401_UNAUTHORIZED)
        except jwt.InvalidTokenError:
            return Response({"errorMessage": "Token provided is invalid"}, status=status.HTTP_401_UNAUTHORIZED)


OTP_EXPIRY_SECONDS = 600  # 10 minutes
OTP_MAX_ATTEMPTS = 5


def _otp_redis_key(user_id: str) -> str:
    return f"email_otp:{user_id}"


def _otp_attempts_key(user_id: str, nonce: str) -> str:
    return f"email_otp_attempts:{user_id}:{nonce}"


def _discard_otp(user_id: str) -> None:
    # A Redis error here leaves the code locked anyway: its attempt count stays above the limit.
    try:
        redis_client_for_hop.delete(_otp_redis_key(user_id))
    except Exception as e:
        logger.warning("Could not discard a locked email verification code error_type=%s", type(e).__name__)


def _send_otp_email(new_email: str, otp: str, name: str = "") -> bool:
    """Mail the code; False when it could not be sent, so the caller does not claim it was."""
    try:
        brand = email_brand()
        msg = EmailMultiAlternatives(
            subject=f"Verify Your Email Address – {brand.app_name}",
            body=f"Your {brand.app_name} email verification code is: {otp}. Valid for 10 minutes.",
            from_email=DEFAULT_FROM_EMAIL,
            to=[new_email],
        )
        msg.attach_alternative(
            verifyEmailTemplateView(name=name or new_email, new_email=new_email, otp=otp, brand=brand),
            "text/html",
        )
        # Embed the logo as a related inline part so `cid:` resolves in the client.
        msg.mixed_subtype = "related"
        msg.attach(brand.logo_part())
        if msg.send(fail_silently=False):
            return True
        logger.error("The mail backend accepted no email verification code message")
        return False
    except Exception as e:
        # The class name only: SMTP errors usually quote the recipient's address.
        logger.error("Failed to send the email verification code: %s", type(e).__name__)
        return False


def _mask_email(address: str) -> str:
    local, _, domain = address.partition("@")
    return f"{local[:1]}***@{domain}"


_EMAIL_TEMPLATES_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "email_templates")

# The subject and plain-text copy of each notice; the HTML lives in
# email_templates/email_change_notice_<LANG>.jinja.html.
_EMAIL_CHANGE_NOTICE_COPY = {
    "EN": {
        "requested_subject": "{app_name} email change requested",
        "requested_body": (
            "A change of your {app_name} email address to {masked_email} was requested. "
            "If this was not you, change your password and contact your organization's administrator right away."
        ),
        "reset": "Reset your password: {reset_link}",
        "completed_subject": "Your {app_name} email address was changed",
        "completed_body": (
            "Your {app_name} email address was changed to {masked_email}. "
            "If you didn't make this change, contact your organization's administrator right away."
        ),
    },
    "FR": {
        "requested_subject": "Demande de modification de l’adresse e-mail {app_name}",
        "requested_body": (
            "Une modification de l’adresse e-mail de votre compte {app_name} vers {masked_email} a été demandée. "
            "Si vous n’êtes pas à l’origine de cette demande, changez votre mot de passe "
            "et contactez immédiatement l’administrateur de votre organisation."
        ),
        "reset": "Réinitialisez votre mot de passe : {reset_link}",
        "completed_subject": "Votre adresse e-mail {app_name} a été modifiée",
        "completed_body": (
            "L’adresse e-mail de votre compte {app_name} a été remplacée par {masked_email}. "
            "Si vous n’êtes pas à l’origine de ce changement, "
            "contactez immédiatement l’administrateur de votre organisation."
        ),
    },
}


def _send_email_change_notice(old_email: str, new_email: str, completed: bool, language: str | None = None) -> None:
    try:
        brand = email_brand()
        lang = _resolve_language(language)
        copy = _EMAIL_CHANGE_NOTICE_COPY[lang]
        masked_email = _mask_email(new_email)
        kind = "completed" if completed else "requested"
        subject = copy[f"{kind}_subject"].format(app_name=brand.app_name)
        body = copy[f"{kind}_body"].format(app_name=brand.app_name, masked_email=masked_email)
        reset_link = ""
        if not completed:
            # The old address can still reset the password: the change is not done yet.
            frontend_url = os.getenv("KEYCLOAK_REDIRECT_URI", "").rstrip("/")
            if frontend_url:
                # ?lang= so the page opens in the same language as the email.
                reset_link = f"{frontend_url}/forgot-password?lang={lang.lower()}"
                body += "\n\n" + copy["reset"].format(reset_link=reset_link)

        template_file = os.path.join(_EMAIL_TEMPLATES_DIR, f"email_change_notice_{lang}.jinja.html")
        with open(template_file, encoding="utf-8") as f:
            # autoescape: the masked address is user supplied.
            html_body = Template(f.read(), autoescape=True).render(
                completed=completed,
                masked_email=masked_email,
                reset_link=reset_link,
                brand=brand.context(),
                # A request the user may not have made is a warning; a finished change is not.
                accent_color=brand.colors["primary"] if completed else brand.colors["danger"],
                current_year=datetime.now().year,
            )

        msg = EmailMultiAlternatives(
            subject=subject,
            body=body,
            from_email=DEFAULT_FROM_EMAIL,
            to=[old_email],
        )
        msg.attach_alternative(html_body, "text/html")
        # Embed the logo as a related inline part so `cid:` resolves in the client.
        msg.mixed_subtype = "related"
        msg.attach(brand.logo_part())
        msg.send(fail_silently=False)
    except Exception as e:
        # Not logger.exception: SMTP errors carry the full recipient address.
        logger.error("Failed to send email change notice to %s: %s", _mask_email(old_email), type(e).__name__)


# The realm locks an account after 5 failed logins within 12 hours
# (keycloak/realm/realm.json: failureFactor, maxDeltaTimeSeconds). Wrong
# passwords sent with a stolen token must stop here before they get there.
EMAIL_CHANGE_PASSWORD_FAILURES_MAX = 3
EMAIL_CHANGE_PASSWORD_FAILURES_WINDOW_SECONDS = 12 * 60 * 60
# A resend reuses the password check of the first send, a bounded number of times.
EMAIL_CHANGE_MAX_RESENDS = 3


def _password_failures_key(user_id: str) -> str:
    return f"email_change_password_failures:{user_id}"


def _resends_key(user_id: str) -> str:
    return f"email_otp_resends:{user_id}"


def _reserve(key: str, ttl: int) -> int:
    """Count one use of `key` atomically, so parallel requests cannot share a slot."""
    # One MULTI/EXEC, so the counter can never exist without its expiry.
    with redis_client_for_hop.pipeline() as pipe:
        pipe.set(key, 0, nx=True, ex=ttl)
        pipe.incr(key)
        return pipe.execute()[1]


# Give a slot back only while the counter exists: a DECR on a key that a successful
# check just deleted would recreate it at -1, without an expiry.
_RELEASE_SLOT = (
    "if tonumber(redis.call('GET', KEYS[1]) or '0') > 0 then return redis.call('DECR', KEYS[1]) end return 0"
)


def _release(key: str) -> None:
    redis_client_for_hop.eval(_RELEASE_SLOT, 1, key)


# Delete a key only while it still holds the value this request wrote, so a request whose
# mail failed cannot discard the code a newer request stored meanwhile.
_DISCARD_IF_UNCHANGED = "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0"


def _code_expires_in(user_id: str) -> int:
    """Seconds left on the pending code, read after the mail went out (the full lifetime if Redis cannot say)."""
    try:
        return max(redis_client_for_hop.ttl(_otp_redis_key(user_id)), 0)
    except Exception:
        return OTP_EXPIRY_SECONDS


def _email_change_error(code: str, message: str, http_status: int) -> Response:
    return Response({"error": message, "code": code}, status=http_status)


def _email_send_failed() -> Response:
    return _email_change_error(
        "email_send_failed",
        "The verification code could not be sent. Try again later.",
        status.HTTP_503_SERVICE_UNAVAILABLE,
    )


class CurrentPasswordCheck:
    VERIFIED = "verified"
    INCORRECT = "incorrect"
    OTP_REQUIRED = "otp_required"
    NO_PASSWORD = "no_password"


def _keycloak_error_body(error: KeycloakError) -> dict:
    try:
        body = json.loads(error.response_body or b"{}")
    except (TypeError, ValueError):
        return {}
    return body if isinstance(body, dict) else {}


def _check_current_password_for_email_change(request, user_id: str, username: str, password: str, otp: str = "") -> str:
    """Check the user's current password, and one-time code if they have one, with a password grant.

    Keycloak answers a wrong password or code with 401 invalid_grant. Its 400
    "Account is not fully set up" comes after the credentials were accepted,
    while a required action is pending. Anything else, such as a 401
    invalid_client from a wrong client secret, raises so the caller fails closed.
    """
    credential_types = {credential.get("type") for credential in get_keycloak_admin().get_credentials(user_id)}
    if "password" not in credential_types:
        return CurrentPasswordCheck.NO_PASSWORD
    if "otp" in credential_types and not otp:
        return CurrentPasswordCheck.OTP_REQUIRED

    keycloak_openid = get_keycloak_openid(request)
    try:
        tokens = keycloak_openid.token(username, password, totp=otp or None)
    except KeycloakError as e:
        error = _keycloak_error_body(e)
        if e.response_code == 401 and error.get("error") == "invalid_grant":
            return CurrentPasswordCheck.INCORRECT
        if e.response_code == 400 and error.get("error_description") == "Account is not fully set up":
            return CurrentPasswordCheck.VERIFIED
        raise

    # The grant opened a Keycloak session; end it.
    refresh_token = (tokens or {}).get("refresh_token")
    if not refresh_token:
        logger.warning("The password check returned no refresh token; its session ends when it expires")
        return CurrentPasswordCheck.VERIFIED
    try:
        keycloak_openid.logout(refresh_token)
    except Exception as e:
        logger.warning("Could not end the session opened by the password check error_type=%s", type(e).__name__)
    return CurrentPasswordCheck.VERIFIED


class EmailOTPSendAPI(APIView):
    """Send a 6-digit OTP to a new email address for verification."""

    throttle_scope = "auth"
    keycloak_scopes = {
        "POST": "user:update",
    }

    @swagger_auto_schema(
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["newEmail"],
            properties={
                "newEmail": openapi.Schema(type=openapi.TYPE_STRING),
                "currentPassword": openapi.Schema(
                    type=openapi.TYPE_STRING,
                    description="Required unless this resends the code for the pending change",
                ),
                "currentOtp": openapi.Schema(
                    type=openapi.TYPE_STRING,
                    description="The authenticator code, for users who have one",
                ),
                "user_language": openapi.Schema(
                    type=openapi.TYPE_STRING,
                    enum=["EN", "FR"],
                    description="The portal's language, for the notices to the old address; "
                    "defaults to the Keycloak locale, then English",
                ),
            },
        )
    )
    def post(self, request, *args, **kwargs):
        current_user = request.current_user
        if current_user is None:
            return Response({"error": "Not authenticated"}, status=status.HTTP_401_UNAUTHORIZED)

        # Never trust a client-supplied id — an authenticated user could
        # otherwise hijack another account's email.
        user_id = current_user["id"]
        new_email = request.data.get("newEmail")
        current_password = request.data.get("currentPassword")
        name = request.data.get("name", "")

        if not isinstance(new_email, str) or not new_email.strip():
            return Response(
                {"error": "newEmail is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        # Keycloak emails are lowercase.
        new_email = new_email.strip().lower()
        try:
            validate_email(new_email)
        except ValidationError:
            return Response({"error": "Invalid email address"}, status=status.HTTP_400_BAD_REQUEST)

        current_otp = request.data.get("currentOtp") or ""
        unavailable = _email_change_error(
            "verification_unavailable", "Verification service unavailable", status.HTTP_503_SERVICE_UNAVAILABLE
        )
        try:
            raw_pending = redis_client_for_hop.get(_otp_redis_key(user_id))
        except Exception as e:
            logger.error("Redis unavailable; cannot start an email change error_type=%s", type(e).__name__)
            return unavailable
        pending = json.loads(raw_pending) if raw_pending else {}

        if not current_password and pending.get("newEmail") == new_email and isinstance(pending.get("otp"), str):
            # Mail the pending code again. Its password was checked by the first send, and the
            # code keeps its expiry and its attempt count, so a resend gives no new guesses.
            try:
                resends = _reserve(_resends_key(user_id), OTP_EXPIRY_SECONDS * (EMAIL_CHANGE_MAX_RESENDS + 1))
                pending_ttl = redis_client_for_hop.ttl(_otp_redis_key(user_id))
            except Exception as e:
                logger.error("Redis unavailable; cannot count a resend error_type=%s", type(e).__name__)
                return unavailable
            if resends > EMAIL_CHANGE_MAX_RESENDS or pending_ttl <= 0:
                return _email_change_error(
                    "current_password_required", "Current password is required", status.HTTP_400_BAD_REQUEST
                )
            if not _send_otp_email(new_email, pending["otp"], name=name):
                # Nothing was delivered, so this resend does not count.
                try:
                    _release(_resends_key(user_id))
                except Exception as e:
                    logger.warning("Could not give back a resend slot error_type=%s", type(e).__name__)
                return _email_send_failed()
            return Response(
                {"message": "Verification code sent", "expiresIn": _code_expires_in(user_id)}, status=status.HTTP_200_OK
            )
        else:
            if not current_password:
                return _email_change_error(
                    "current_password_required", "Current password is required", status.HTTP_400_BAD_REQUEST
                )
            failures_key = _password_failures_key(user_id)
            try:
                attempt = _reserve(failures_key, EMAIL_CHANGE_PASSWORD_FAILURES_WINDOW_SECONDS)
            except Exception as e:
                logger.error("Redis unavailable; cannot count password checks error_type=%s", type(e).__name__)
                return unavailable
            if attempt > EMAIL_CHANGE_PASSWORD_FAILURES_MAX:
                return _email_change_error(
                    "too_many_password_attempts",
                    "Too many incorrect passwords. It can take up to 12 hours before you can try again.",
                    status.HTTP_429_TOO_MANY_REQUESTS,
                )

            def release_attempt():
                # Only a wrong password keeps its slot.
                try:
                    _release(failures_key)
                except Exception as e:
                    logger.warning("Could not release a password check slot error_type=%s", type(e).__name__)

            try:
                user = get_keycloak_admin().get_user(user_id)
                check = _check_current_password_for_email_change(
                    request, user_id, user.get("username"), current_password, current_otp
                )
            except Exception as e:
                # Not logger.exception: Keycloak error bodies can carry the user's address.
                logger.error(
                    "Unable to verify current password for email change: %s %s",
                    type(e).__name__,
                    getattr(e, "response_code", ""),
                )
                release_attempt()
                return _email_change_error(
                    "verification_unavailable", "Unable to verify current password", status.HTTP_503_SERVICE_UNAVAILABLE
                )

            if check == CurrentPasswordCheck.INCORRECT:
                audit_logger.log_event(
                    event_type="EMAIL_CHANGE_PASSWORD_REJECTED",
                    resource_type="user",
                    resource_id=user_id,
                    request=request,
                    metadata={"failed_checks": attempt},
                )
                return _email_change_error(
                    "current_password_incorrect",
                    "Current password or code is incorrect" if current_otp else "Current password is incorrect",
                    status.HTTP_400_BAD_REQUEST,
                )
            if check == CurrentPasswordCheck.OTP_REQUIRED:
                release_attempt()
                return _email_change_error(
                    "otp_required", "Enter the code from your authenticator app", status.HTTP_400_BAD_REQUEST
                )
            if check == CurrentPasswordCheck.NO_PASSWORD:
                release_attempt()
                return _email_change_error(
                    "no_local_password",
                    "This account has no password here. Ask an administrator to change your email address.",
                    status.HTTP_409_CONFLICT,
                )

            try:
                redis_client_for_hop.delete(failures_key, _resends_key(user_id))
            except Exception as e:
                logger.warning("Could not reset the email change counters error_type=%s", type(e).__name__)
            old_email = user.get("email") or None
            # The portal's language first: switching it there never reaches Keycloak, whose
            # locale only holds what was picked on the login page. Resolved before it is kept
            # with the code, so the notice that completes the change is in the same language.
            user_language = request.data.get("user_language")
            language = _resolve_language(
                user_language if isinstance(user_language, str) and user_language else _user_language(user)
            )

        otp = "".join(secrets.choice(string.digits) for _ in range(6))
        payload = json.dumps(
            {
                "otp": otp,
                "newEmail": new_email,
                "oldEmail": old_email,
                "language": language,
                "nonce": secrets.token_hex(16),
            }
        )

        try:
            redis_client_for_hop.setex(_otp_redis_key(user_id), OTP_EXPIRY_SECONDS, payload)
        except Exception as e:
            logger.error("Redis error storing OTP error_type=%s", type(e).__name__)
            return Response(
                {"error": "Could not store verification code. Please try again."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        sent = _send_otp_email(new_email, otp, name=name)
        # The old address hears about the request either way: the password was right.
        if old_email:
            _send_email_change_notice(old_email, new_email, completed=False, language=language)
        if not sent:
            # Nobody received this code, so it must not stay valid.
            try:
                redis_client_for_hop.eval(_DISCARD_IF_UNCHANGED, 1, _otp_redis_key(user_id), payload)
            except Exception as e:
                logger.warning(
                    "Could not discard an undelivered email verification code error_type=%s", type(e).__name__
                )
            return _email_send_failed()
        return Response(
            {"message": "Verification code sent", "expiresIn": _code_expires_in(user_id)}, status=status.HTTP_200_OK
        )


class EmailOTPVerifyAPI(APIView):
    """Verify the OTP and update the user's email in Keycloak."""

    throttle_scope = "auth"
    keycloak_scopes = {
        "POST": "user:update",
    }

    @swagger_auto_schema(
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["otp"],
            properties={
                "otp": openapi.Schema(type=openapi.TYPE_STRING),
            },
        )
    )
    def post(self, request, *args, **kwargs):
        current_user = request.current_user
        if current_user is None:
            return Response({"error": "Not authenticated"}, status=status.HTTP_401_UNAUTHORIZED)

        # Same rationale as EmailOTPSendAPI.post — never a client-supplied id.
        user_id = current_user["id"]
        otp = request.data.get("otp", "")
        otp = otp.strip() if isinstance(otp, str) else ""

        if not otp:
            return Response(
                {"error": "otp is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            raw = redis_client_for_hop.get(_otp_redis_key(user_id))
        except Exception as e:
            logger.error("Redis error retrieving OTP error_type=%s", type(e).__name__)
            return Response(
                {"error": "Verification service unavailable"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        if not raw:
            return Response(
                {"error": "Verification code expired or not found"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        stored = json.loads(raw)
        stored_otp = stored.get("otp")
        nonce = stored.get("nonce")
        if not isinstance(stored_otp, str) or not isinstance(nonce, str) or not nonce:
            return Response(
                {"error": "Verification code expired or not found"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            attempts_key = _otp_attempts_key(user_id, nonce)
            ttl = redis_client_for_hop.ttl(_otp_redis_key(user_id))
            if ttl < 0:
                return Response(
                    {"error": "Verification code expired or not found"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            redis_client_for_hop.set(attempts_key, 0, nx=True, ex=ttl + 1)
            attempts = redis_client_for_hop.incr(attempts_key)
        except Exception as e:
            logger.error("Redis error counting OTP attempts error_type=%s", type(e).__name__)
            return Response(
                {"error": "Verification service unavailable"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        if attempts > OTP_MAX_ATTEMPTS:
            _discard_otp(user_id)
            return Response({"error": "Invalid verification code"}, status=status.HTTP_400_BAD_REQUEST)

        if not hmac.compare_digest(stored_otp.encode(), otp.encode(errors="replace")):
            if attempts == OTP_MAX_ATTEMPTS:
                _discard_otp(user_id)
            return Response(
                {"error": "Invalid verification code"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        new_email = stored.get("newEmail")
        try:
            keycloak_admin = get_keycloak_admin()
            keycloak_admin.update_user(user_id, {"email": new_email, "emailVerified": True})
        except Exception as e:
            logger.error("Keycloak email update failed error_type=%s", type(e).__name__)
            # Keycloak returns 409 when the email is already taken by another account
            if getattr(e, "response_code", None) == 409 or "same email" in str(e).lower():
                return Response(
                    {"error": "This email address is already in use by another account."},
                    status=status.HTTP_409_CONFLICT,
                )
            return Response(
                {"error": "Failed to update email"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        try:
            redis_client_for_hop.delete(_otp_redis_key(user_id))
        except Exception:
            pass

        old_email = stored.get("oldEmail")
        if old_email:
            language = stored.get("language")
            _send_email_change_notice(
                old_email, new_email, completed=True, language=language if isinstance(language, str) else None
            )

        return Response({"message": "Email updated successfully"}, status=status.HTTP_200_OK)

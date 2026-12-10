# -*- coding: utf-8 -*-
#
# Copyright (C) 2017 Marcos Pereira <marcospereira.mpj@gmail.com>
# Modified by Sairam Krish <haisairam@gmail.com>
#
# This program is free software: you can redistribute it and/or modify
# it under the terms of the GNU Lesser General Public License as published by
# the Free Software Foundation, either version 3 of the License, or
# (at your option) any later version.
#
# This program is distributed in the hope that it will be useful,
# but WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
# GNU Lesser General Public License for more details.
#
# You should have received a copy of the GNU Lesser General Public License
# along with this program.  If not, see <http://www.gnu.org/licenses/>.

import logging
import re

from django.conf import settings
from django.http.response import JsonResponse
from django.utils.deprecation import MiddlewareMixin
from keycloak.exceptions import KeycloakConnectionError
from rest_framework.exceptions import AuthenticationFailed, NotAuthenticated, PermissionDenied

from core.request_id import safe_request_route
from utils.keycloak_auth import get_keycloak_admin, get_keycloak_openid

logger = logging.getLogger(__name__)


def _identity_provider_unavailable(exc: Exception) -> bool:
    """True when the call failed because Keycloak is unreachable or broken.

    A token the identity provider rejects is a 401. A timeout, a refused
    connection or a 5xx from Keycloak says nothing about the token, and
    answering 401 there tells the portal the session is over: it drops the
    user to the login page in the middle of their work (SPEED-1040).
    """
    if isinstance(exc, KeycloakConnectionError):
        return True
    code = getattr(exc, "response_code", None)
    return isinstance(code, int) and code >= 500


class KeycloakMiddleware(MiddlewareMixin):
    def __init__(self, get_response):
        """
        :param get_response:
        """
        # Django — no network here. Talking to Keycloak in __init__ makes every
        # worker start (and every test that loads the middleware) fail when
        # Keycloak is briefly unavailable; the client authz settings are loaded
        # lazily on first use and cached instead. See SPEED-656.
        self.get_response = get_response
        self._client_authz_settings = None
        self._client_authz_loaded = False

    def _get_client_authz_settings(self):
        """Load (once, cached) the Keycloak client authorization settings.

        Returns the settings dict, or None if the client is missing or Keycloak
        is unreachable — downstream authorization then fails closed rather than
        the whole process crashing at startup.
        """
        if self._client_authz_loaded:
            return self._client_authz_settings
        try:
            config = settings.KEYCLOAK_CONFIG
            client_id = config["KEYCLOAK_CLIENT_ID"]
            keycloak_admin = get_keycloak_admin()
            clients = keycloak_admin.get_clients()
            client = next((c for c in clients if c["clientId"] == client_id), None)
            if client:
                self._client_authz_settings = keycloak_admin.get_client_authz_settings(client_id=client["id"])
                self._client_authz_loaded = True  # cache only a successful load
            else:
                logger.error("Client '%s' not found in Keycloak realm", client_id)
        except Exception as e:
            # do not cache a failure — retry on the next request
            logger.warning("Keycloak client authz settings not available yet: %s", e)
        return self._client_authz_settings

    def __call__(self, request):
        """
        :param request:
        :return:
        """
        return self.get_response(request)

    def process_view(self, request, view_func, view_args, view_kwargs):
        """
        Validate only the token introspect.
        :param request: django request
        :param view_func:
        :param view_args: view args
        :param view_kwargs: view kwargs
        :return:
        """

        if hasattr(settings, "KEYCLOAK_BEARER_AUTHENTICATION_EXEMPT_PATHS"):
            path = request.path_info.lstrip("/")

            if any(re.match(m, path) for m in settings.KEYCLOAK_BEARER_AUTHENTICATION_EXEMPT_PATHS):
                logger.debug("** exclude path found, skipping")
                return None

        if "HTTP_AUTHORIZATION" not in request.META:
            logger.warning(
                "No Authorization header method=%s route=%s",
                request.method,
                safe_request_route(request),
            )
            return JsonResponse({"detail": NotAuthenticated.default_detail}, status=NotAuthenticated.status_code)

        try:
            view_scopes = view_func.cls.keycloak_scopes
        except AttributeError:
            return JsonResponse({"detail": PermissionDenied.default_detail}, status=PermissionDenied.status_code)

        keycloak = get_keycloak_openid(request)
        authz_settings = self._get_client_authz_settings()
        if authz_settings is None:
            # Keycloak is unreachable or the client is missing. Fail closed with
            # a controlled 503 instead of passing None into load_config, which
            # raises and surfaces as an uncaught 500 on the first protected
            # request during a Keycloak outage. See SPEED-656.
            logger.error("Keycloak client authz settings unavailable; denying request")
            return JsonResponse(
                {"detail": "Identity provider unavailable, please retry."},
                status=503,
            )
        keycloak.authorization.load_config(authz_settings)
        config = settings.KEYCLOAK_CONFIG
        default_access = config.get("KEYCLOAK_DEFAULT_ACCESS", "DENY")
        method_validate_token = config.get("KEYCLOAK_METHOD_VALIDATE_TOKEN", "INTROSPECT")
        # This public key is commented since by default, the decode_token method will use the same method public_key() to generate the key
        # client_public_key = "-----BEGIN PUBLIC KEY-----\n" + keycloak.public_key() + "\n-----END PUBLIC KEY-----"

        auth_header = request.META.get("HTTP_AUTHORIZATION").split()
        token = auth_header[1] if len(auth_header) == 2 else auth_header[0]

        # Get default if method is not defined.
        required_scope = (
            view_scopes.get(request.method, None)
            if view_scopes.get(request.method, None)
            else view_scopes.get("DEFAULT", None)
        )

        # DEFAULT scope not found and DEFAULT_ACCESS is DENY
        if not required_scope and default_access == "DENY":
            return JsonResponse({"detail": PermissionDenied.default_detail}, status=PermissionDenied.status_code)

        try:
            user_permissions = keycloak.get_permissions(
                token,
                method_token_info=method_validate_token.lower(),
                validate=True,
                #  key=client_public_key,
                #   options={"verify_aud": False}
            )
        except Exception as exc:
            if _identity_provider_unavailable(exc):
                logger.error("Keycloak permission lookup unavailable: %s", exc)
                return JsonResponse(
                    {"detail": "Identity provider unavailable, please retry."},
                    status=503,
                )
            return JsonResponse(
                {"detail": AuthenticationFailed.default_detail}, status=AuthenticationFailed.status_code
            )

        has_scope_permission = False
        for perm in user_permissions:
            if required_scope in perm.scopes:
                has_scope_permission = True

        if has_scope_permission:
            # Every scope the token holds, for a view that lists more than one
            # resource kind and gates each by its own scope (the search).
            request.keycloak_scopes = frozenset(scope for perm in user_permissions for scope in perm.scopes)
            # Add to userinfo to the view
            try:
                request.userinfo = keycloak.userinfo(token)
            except Exception as exc:
                if _identity_provider_unavailable(exc):
                    logger.error("Keycloak userinfo unavailable: %s", exc)
                    return JsonResponse(
                        {"detail": "Identity provider unavailable, please retry."},
                        status=503,
                    )
                return JsonResponse(
                    {"detail": AuthenticationFailed.default_detail}, status=AuthenticationFailed.status_code
                )
        else:
            # User Permission Denied
            return JsonResponse({"detail": PermissionDenied.default_detail}, status=PermissionDenied.status_code)


class AppControlMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        app_name = self._get_app_from_path(request.path)
        if app_name and app_name not in settings.ENABLED_APPS:
            if app_name == "gis_embed":
                return JsonResponse({"detail": "Not found."}, status=404)
            return JsonResponse({"error": f"{app_name.replace('_', ' ').title()} service is disabled"}, status=503)
        return self.get_response(request)

    def _get_app_from_path(self, path):
        url_prefixes = getattr(settings, "CONTROLLABLE_APP_URL_PREFIXES", {})
        for app in settings.CONTROLLABLE_APPS:
            prefix = url_prefixes.get(app, app)
            if path.startswith(f"/api/{prefix}/"):
                return app
        return None


class CopilotRequestSizeMiddleware:
    """Cap the body of a Pipeline Copilot generate request.

    The Copilot sends an attached pipeline as XML *inside* the generate JSON,
    so it never passes through `/pipeline/upload/` and neither the upload size
    policy nor the virus scan applies to it. Without a cap here the only limit
    is nginx's generated `client_max_body_size` (the 100 MiB upload policy),
    and a 100 MiB document would be read into memory and forwarded to the
    model provider. The composer caps the attachment client-side; this is the
    half that a crafted request cannot skip.

    Content-Length is what nginx sends: it buffers the request body before
    proxying, so a length is always present on a real request. A request that
    arrives without one is left to Django's own DATA_UPLOAD_MAX_MEMORY_SIZE.
    """

    # POST /api/ai-fabric/copilot/sessions/<id>/generate/ (governed Copilot)
    GENERATE_PATH = re.compile(r"^/api/ai-fabric/copilot/sessions/[^/]+/generate/$")

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.method == "POST" and self.GENERATE_PATH.match(request.path):
            max_bytes = settings.COPILOT_MAX_GENERATE_REQUEST_BYTES
            try:
                length = int(request.META.get("CONTENT_LENGTH") or 0)
            except (TypeError, ValueError):
                length = 0
            if length > max_bytes:
                logger.warning(
                    "Copilot generate request rejected: %s bytes exceeds the %s byte limit",
                    length,
                    max_bytes,
                )
                return JsonResponse(
                    {
                        "code": "request_too_large",
                        "message": f"The request exceeds the {max_bytes / (1024 * 1024):g} MiB limit. "
                        "Attach a smaller pipeline file.",
                        "maxBytes": max_bytes,
                    },
                    status=413,
                )
        return self.get_response(request)

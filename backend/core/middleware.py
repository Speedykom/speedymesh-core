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

import re
import logging
from django.conf import settings
from django.http.response import JsonResponse
from django.utils.deprecation import MiddlewareMixin
from rest_framework.exceptions import PermissionDenied, AuthenticationFailed, NotAuthenticated
from utils.keycloak_auth import get_keycloak_admin, get_keycloak_openid
import time
from collections import deque
import asyncio
from django.utils.decorators import sync_and_async_middleware

logger = logging.getLogger(__name__)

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
            client_id = config['KEYCLOAK_CLIENT_ID']
            keycloak_admin = get_keycloak_admin()
            clients = keycloak_admin.get_clients()
            client = next((c for c in clients if c['clientId'] == client_id), None)
            if client:
                self._client_authz_settings = keycloak_admin.get_client_authz_settings(
                    client_id=client['id']
                )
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

        if hasattr(settings, 'KEYCLOAK_BEARER_AUTHENTICATION_EXEMPT_PATHS'):
            path = request.path_info.lstrip('/')

            if any(re.match(m, path) for m in
                   settings.KEYCLOAK_BEARER_AUTHENTICATION_EXEMPT_PATHS):
                logger.debug('** exclude path found, skipping')
                return None

        try:
            view_scopes = view_func.cls.keycloak_scopes
        except AttributeError as e:
            logger.debug('Allowing free acesss, since no authorization configuration (keycloak_scopes) found for this request route :%s',request)
            return None

        if 'HTTP_AUTHORIZATION' not in request.META:
            return JsonResponse({"detail": NotAuthenticated.default_detail},
                                status=NotAuthenticated.status_code)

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
        default_access = config.get('KEYCLOAK_DEFAULT_ACCESS', "DENY")
        method_validate_token = config.get('KEYCLOAK_METHOD_VALIDATE_TOKEN', "INTROSPECT")
        # This public key is commented since by default, the decode_token method will use the same method public_key() to generate the key
        # client_public_key = "-----BEGIN PUBLIC KEY-----\n" + keycloak.public_key() + "\n-----END PUBLIC KEY-----"

        auth_header = request.META.get('HTTP_AUTHORIZATION').split()
        token = auth_header[1] if len(auth_header) == 2 else auth_header[0]

        # Get default if method is not defined.
        required_scope = view_scopes.get(request.method, None) \
            if view_scopes.get(request.method, None) else view_scopes.get('DEFAULT', None)

        # DEFAULT scope not found and DEFAULT_ACCESS is DENY
        if not required_scope and default_access == 'DENY':
            return JsonResponse({"detail": PermissionDenied.default_detail},
                                status=PermissionDenied.status_code)

        try:
            user_permissions = keycloak.get_permissions(token,
                                                             method_token_info=method_validate_token.lower(),
                                                             validate=False,
                                                            #  key=client_public_key,
                                                            #   options={"verify_aud": False}
                                                            )
        except Exception as e :
            return JsonResponse({"detail": AuthenticationFailed.default_detail},
                                status=AuthenticationFailed.status_code)

        has_scope_permission = False
        for perm in user_permissions:
            if required_scope in perm.scopes:
                has_scope_permission = True

        if has_scope_permission:
            # Add to userinfo to the view
            try:
                request.userinfo = keycloak.userinfo(token)
            except Exception as e:
                return JsonResponse({"detail": AuthenticationFailed.default_detail},
                                    status=AuthenticationFailed.status_code)
        else:
            # User Permission Denied
            return JsonResponse({"detail": PermissionDenied.default_detail},
                                status=PermissionDenied.status_code)


class AppControlMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        app_name = self._get_app_from_path(request.path)
        if app_name and app_name not in settings.ENABLED_APPS:
            return JsonResponse(
                {"error": f"{app_name.replace('_', ' ').title()} service is disabled"},
                status=503
            )
        return self.get_response(request)

    def _get_app_from_path(self, path):
        for app in settings.CONTROLLABLE_APPS:
            if path.startswith(f'/api/{app}/'):
                return app
        return None

@sync_and_async_middleware
def TooManyRequestsWatcher(get_response):
    # Observability only. 429 is now an expected application response — the API
    # rate limits (SPEED-659) deliberately return it — so a burst of 429s must
    # NOT kill the process: doing so let any client that trips a throttle force a
    # backend restart loop. We record approach / high-rate warnings only; if we
    # ever want restart-on-overload it must key off health/memory metrics, not
    # client-visible 429 responses.
    threshold = max(1, int(getattr(settings, "TOO_MANY_REQUESTS_WARN_THRESHOLD", 10)))
    window = float(getattr(settings, "TOO_MANY_REQUESTS_WARN_WINDOW_SECONDS", 30))
    cooldown = float(getattr(settings, "TOO_MANY_REQUESTS_WARN_COOLDOWN_SECONDS", 30))
    ratio = float(getattr(settings, "TOO_MANY_REQUESTS_APPROACH_RATIO", 0.7))
    approach_at = max(1, int(threshold * ratio))

    error_log = deque(maxlen=256)
    last_approach_warned = [0.0]
    last_threshold_warned = [0.0]

    def handle_429(response):
        if response.status_code != 429:
            return

        now = time.time()
        
        # Purge timestamps older than the window from the left (oldest) side
        while error_log and now - error_log[0] > window:
            error_log.popleft()
            
        error_log.append(now)
        count = len(error_log)

        # Prefer the stronger signal when both apply; cooldown per level so a
        # sustained burst cannot flood the log.
        if count >= threshold and now - last_threshold_warned[0] >= cooldown:
            last_threshold_warned[0] = now
            logger.warning(
                "High 429 rate: %d throttled responses in the last %.0fs "
                "(threshold=%d; clients exceeding rate limits).",
                count, window, threshold,
            )
        elif count >= approach_at and now - last_approach_warned[0] >= cooldown:
            last_approach_warned[0] = now
            logger.warning(
                "429 rate approaching threshold: %d throttled responses in the "
                "last %.0fs (approach=%d, threshold=%d).",
                count, window, approach_at, threshold,
            )
            
    async def async_middleware(request):
        response = await get_response(request)
        handle_429(response)
        return response

    def sync_middleware(request):
        response = get_response(request)
        handle_429(response)
        return response

    if asyncio.iscoroutinefunction(get_response):
        return async_middleware
    return sync_middleware

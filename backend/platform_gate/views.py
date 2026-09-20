"""The platform gate's unlock endpoint (SPEED-1144).

nginx keeps every hostname behind the maintenance page until the browser
carries the unlock cookie in the frontend proxy.
This view is the only way to obtain that cookie: nginx proxies /_gate/unlock
on every vhost here. It compares the submitted username and password with the
values from the environment in constant time, throttles attempts per client,
and on success sets the cookie for the whole domain suffix so one unlock
covers the portal, Superset, Airflow, DataHub and the other hosts.

Fail closed: a gate that is on without a password, a cookie secret or a
cookie domain answers 503 and never unlocks.
"""

import re
import secrets

from django.conf import settings
from django.http import HttpResponse, HttpResponseRedirect
from django.template.loader import render_to_string
from rest_framework.permissions import AllowAny
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

_SAFE_NEXT = re.compile(r"^/(?![/\\])[\x21-\x7e]{0,2047}$")


def safe_next(value) -> str:
    """A path on the current host, or "/". Refuses anything that could send
    the browser elsewhere: schemes, protocol relative "//" and "/\\", control
    characters and whitespace."""
    if isinstance(value, str) and _SAFE_NEXT.fullmatch(value) and "\\" not in value:
        return value
    return "/"


def gate_configured() -> bool:
    return bool(
        settings.PLATFORM_GATE_PASSWORD
        and settings.PLATFORM_GATE_COOKIE_SECRET
        and settings.PLATFORM_GATE_COOKIE_DOMAIN.strip(".")
    )


def credentials_match(username, password) -> bool:
    # Both comparisons always run so timing does not reveal which one failed.
    username = username if isinstance(username, str) else ""
    password = password if isinstance(password, str) else ""
    user_ok = secrets.compare_digest(username.encode("utf-8"), settings.PLATFORM_GATE_USER.encode("utf-8"))
    password_ok = secrets.compare_digest(password.encode("utf-8"), settings.PLATFORM_GATE_PASSWORD.encode("utf-8"))
    return user_ok and password_ok


class UnlockView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "platform_gate"

    def _page(self, request, status, error=None):
        body = render_to_string(
            "platform_gate/unlock.html",
            {"error": error, "next": safe_next(request.GET.get("next") or request.data.get("next"))},
        )
        response = HttpResponse(body, status=status, content_type="text/html; charset=utf-8")
        response["Cache-Control"] = "no-store"
        return response

    def get(self, request):
        if not settings.PLATFORM_GATE:
            return HttpResponse(status=404)
        if not gate_configured():
            return HttpResponse("The platform gate is not configured.", status=503, content_type="text/plain")
        return self._page(request, 200)

    def post(self, request):
        if not settings.PLATFORM_GATE:
            return HttpResponse(status=404)
        if not gate_configured():
            return HttpResponse("The platform gate is not configured.", status=503, content_type="text/plain")
        if not credentials_match(request.data.get("username"), request.data.get("password")):
            return self._page(request, 401, error="Wrong username or password.")
        response = HttpResponseRedirect(safe_next(request.data.get("next")))
        response.status_code = 303
        response.set_cookie(
            settings.PLATFORM_GATE_COOKIE_NAME,
            settings.PLATFORM_GATE_COOKIE_SECRET,
            max_age=settings.PLATFORM_GATE_COOKIE_MAX_AGE,
            domain=settings.PLATFORM_GATE_COOKIE_DOMAIN,
            path="/",
            secure=True,
            httponly=True,
            samesite="Lax",
        )
        response["Cache-Control"] = "no-store"
        return response

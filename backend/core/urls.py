import base64
import hmac
import os

from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.http import HttpResponse
from django.urls import include, path
from django_prometheus.exports import ExportToDjangoView
from drf_yasg import openapi
from drf_yasg.views import get_schema_view
from rest_framework import permissions

from mcp.urls import well_known_urlpatterns as mcp_well_known_urlpatterns

schema_view = get_schema_view(
    openapi.Info(
        title="Speedymesh API",
        default_version="v1",
        description="API documentation for Speedymesh platform",
    ),
    public=True,
    permission_classes=(permissions.AllowAny,),
    authentication_classes=[],
)

# For swagger. The path stays on KEYCLOAK_BEARER_AUTHENTICATION_EXEMPT_PATHS so
# the Keycloak middleware skips it, and the gate is the Django admin session,
# exactly as for /admin/: anonymous callers are redirected to the admin login
# and staff gets the schema. A DRF IsAdminUser here would be a permission on an
# exempt path that refuses anonymous callers and grants a signed-in one, which
# is what the SPEED-1199 exempt-path guard reports; the session authenticated
# caller this path exists for would be the one refused.
_swagger_ui = schema_view.with_ui("swagger", cache_timeout=0)
if not settings.DEBUG:
    _swagger_ui = admin.site.admin_view(_swagger_ui)

urlpatterns = [
    path("api/", include("api.urls")),
    path("admin/", admin.site.urls),
    path("swagger/", _swagger_ui, name="schema-swagger-ui"),
    # Discovery documents of the MCP OAuth facade (SPEED-1326).
    path(".well-known/", include(mcp_well_known_urlpatterns)),
]


def _metrics_view(request):
    """
    Prometheus scrape endpoint gated by HTTP Basic Auth
    """
    expected_user = settings.PROMETHEUS_METRICS_BASIC_AUTH_USER
    expected_password = settings.PROMETHEUS_METRICS_BASIC_AUTH_PASSWORD
    unauthorized = HttpResponse(status=401)
    unauthorized["WWW-Authenticate"] = 'Basic realm="metrics"'

    if not expected_user or not expected_password:
        return HttpResponse(status=403)

    scheme, _, credentials = request.META.get("HTTP_AUTHORIZATION", "").partition(" ")
    if scheme.lower() != "basic" or not credentials:
        return unauthorized

    try:
        username, _, password = base64.b64decode(credentials).decode("utf-8").partition(":")
    except (ValueError, UnicodeDecodeError):
        return unauthorized

    if not (hmac.compare_digest(username, expected_user) and hmac.compare_digest(password, expected_password)):
        return unauthorized

    return ExportToDjangoView(request)


# Add Prometheus URLs only if it's enabled
if os.getenv("ENABLE_PROMETHEUS", "false").strip().lower() in ("1", "true", "yes"):
    urlpatterns.append(path("metrics", _metrics_view, name="prometheus-django-metrics"))

if settings.DEBUG:
    urlpatterns += static(settings.STATIC_URL, document_root=settings.STATIC_ROOT)

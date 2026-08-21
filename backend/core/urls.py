import os

from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from drf_yasg import openapi
from drf_yasg.views import get_schema_view
from rest_framework import permissions

schema_view = get_schema_view(
    openapi.Info(
        title="Speedymesh API",
        default_version="v1",
        description="API documentation for SpeedyMesh platform",
    ),
    public=True,
    permission_classes=(permissions.AllowAny,),
    authentication_classes=[],
)
urlpatterns = [
    path("api/", include("api.urls")),
    path("admin/", admin.site.urls),
    # For swagger
    path("swagger/", schema_view.with_ui("swagger", cache_timeout=0), name="schema-swagger-ui"),
]

# Add Prometheus URLs only if it's enabled
if os.getenv("ENABLE_PROMETHEUS", "false").lower() == "true":
    urlpatterns.append(path("", include("django_prometheus.urls")))

if settings.DEBUG:
    urlpatterns += static(settings.STATIC_URL, document_root=settings.STATIC_ROOT)

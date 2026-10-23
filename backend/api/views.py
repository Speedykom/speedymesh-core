"""Core endpoints that belong to the API wiring itself (SPEED-1361).

The MCP server lists a tool only when the module it belongs to is on (ADR
2026-10-09 §7). Module state belongs to the deployment and lives in Core's
manifest-rendered settings, so Core publishes it here; the gateway never reads
the deployment manifest a second time.
"""

from django.conf import settings
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework.response import Response
from rest_framework.views import APIView


class ModuleStateView(APIView):
    """The controllable apps this deployment runs, plus ``core``, which always runs."""

    keycloak_scopes = {
        "GET": "user:read",
    }

    @swagger_auto_schema(
        operation_summary="Get the deployment's module state",
        operation_description=(
            "Returns the controllable apps enabled on this deployment. ``core`` is always "
            "present and true; every other key is an app name from the manifest."
        ),
        tags=["Modules"],
        responses={200: openapi.Response(description="Module name to enabled state")},
    )
    def get(self, request):
        modules = {
            "core": True,
            **{app_name: app_name in settings.ENABLED_APPS for app_name in settings.CONTROLLABLE_APPS},
        }
        return Response({"modules": modules})

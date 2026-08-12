from django.http import HttpResponse
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from . import cohis_api
from drf_yasg.utils import swagger_auto_schema
from drf_yasg import openapi
from django.conf import settings
from django.http import HttpResponse



def _cohis_disabled_response():
    """Server-side module policy: COHIS integration disabled for this deployment."""
    return Response(
        {
            "status": "error",
            "code": "COHIS_DISABLED",
            "message": "COHIS integration is disabled for this deployment.",
        },
        status=status.HTTP_404_NOT_FOUND,
    )

class ListParquetFilesView(APIView):
    keycloak_scopes = {
        "GET": "data-product:read",
    }

    @swagger_auto_schema(
        operation_summary="List available parquet datasets",
        operation_description="Lists all accessible parquet datasets for the provided token.",
        tags=["Shared Datasets"],
        manual_parameters=[
            openapi.Parameter(
                "token", openapi.IN_QUERY, description="Access token", type=openapi.TYPE_STRING, required=True
            ),
        ],
        responses={
            200: openapi.Response(
                description="List of available parquet files",
                schema=openapi.Schema(type=openapi.TYPE_ARRAY, items=openapi.Schema(type=openapi.TYPE_STRING)),
            ),
            400: openapi.Response(description="Missing or invalid token"),
        },
    )
    def get(self, request):
        if not settings.COHIS_ENABLED:
            return _cohis_disabled_response()

        token = request.query_params.get('token')

        if not token:
            return Response({'error': 'Token is required as a query parameter.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            result = cohis_api.list_user_parquet_files(token)
            return Response(result)
        except Exception as e:
            return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)


class DownloadParquetFileView(APIView):
    keycloak_scopes = {
        "GET": "data-product:read",
    }

    @swagger_auto_schema(
        operation_summary="Download a parquet file",
        operation_description="Downloads a specific parquet file by name for the provided token.",
        tags=["Shared Datasets"],
        manual_parameters=[
            openapi.Parameter(
                "token", openapi.IN_QUERY, description="Access token", type=openapi.TYPE_STRING, required=True
            ),
        ],
        responses={
            200: openapi.Response(
                description="Parquet file content (binary)",
                schema=openapi.Schema(type=openapi.TYPE_STRING, format="binary"),
            ),
            400: openapi.Response(description="Missing or invalid token or file name"),
        },
    )
    def get(self, request, file_name):
        if not settings.COHIS_ENABLED:
            return _cohis_disabled_response()

        token = request.query_params.get('token')

        if not token:
            return Response({'error': 'Token is required as a query parameter.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            file_content = cohis_api.download_parquet_file_content(token, file_name)
            response = HttpResponse(file_content, content_type="application/octet-stream")
            response["Content-Disposition"] = f'attachment; filename="{file_name}.parquet"'
            return response
        except Exception as e:
            return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)

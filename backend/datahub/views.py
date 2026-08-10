from rest_framework.views import APIView 
import requests
from rest_framework.response import Response
import os
from drf_yasg.utils import swagger_auto_schema
from drf_yasg import openapi

base_url_gms = os.environ.get('DATAHUB_BASE_URL_GMS')
token_gms = os.environ.get("DATAHUB_TOKEN_GMS")


class DatahubView(APIView):
    keycloak_scopes = {
        "GET": "data-product:read",
    }

    @swagger_auto_schema(
        operation_summary="Fetch all DataHub datasets",
        operation_description="Proxies a request to the DataHub GMS and returns all dataset entities.",
        tags=["DataHub"],
        responses={
            200: openapi.Response(description="List of datasets from GMS"),
            400: "GMS configuration missing",
            500: "GMS request failed",
        },
    )
    def get(self, request):
        """
        this API endpoint fetches all datasets from the GMS
        """
        
        if not base_url_gms or not token_gms:
            return Response({"error": "GMS base URL or token not set"}, status=400)
        
        headers = {
            "accept": "application/json",
            "Authorization": f"Bearer {token_gms}"
        }
        
        response = requests.get(f"{base_url_gms}/entity/dataset", headers=headers)
        
        if response.status_code == 200:
            data = response.json()
            return Response(data, status=200)
        else:
            return Response({"error": "failed to fetch datasets from GMS"}, status=response.status_code)

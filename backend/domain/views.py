from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework import status, viewsets
from rest_framework.response import Response

from .models import Domain


class DomainViewSet(viewsets.ViewSet):
    keycloak_scopes = {
        "GET": "data-product:read",
    }

    @swagger_auto_schema(
        operation_summary="List all domains",
        operation_description="Returns all domains from the database including their IDs, names, and descriptions.",
        tags=["Domains"],
        responses={200: openapi.Response(description="List of domains")},
    )
    def list_domains(self, request):
        """
        Fetch all domains from the database, including both their names and IDs.
        """
        domains = Domain.objects.all().values("id", "name", "description")
        return Response(list(domains), status=status.HTTP_200_OK)

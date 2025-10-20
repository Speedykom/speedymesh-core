from rest_framework import viewsets
from rest_framework.response import Response
from rest_framework import status
from .models import Domain
from .serializers import DomainSerializer

class DomainViewSet(viewsets.ViewSet):

    def list_domains(self, request):
        """
        Fetch all domains from the database, including both their names and IDs.
        """
        domains = Domain.objects.all().values("id", "name", "description")
        return Response(list(domains), status=status.HTTP_200_OK)

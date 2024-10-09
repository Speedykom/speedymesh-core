from rest_framework.viewsets import ViewSet
from rest_framework.response import Response
from rest_framework import status
from .models import DataContract
from .serializers import DataContractSerializer
from django.utils import timezone


class DataContractViewSet(ViewSet):
    """
    ViewSet for retrieving, updating, and deleting DataContract objects in the DB.
    """
    """keycloak_scopes = {
        "GET": "data-contract:read",
        "PUT": "data-contract:update",
        "DELETE": "data-contract:delete",
    }"""
    def list(self, request):
        """Retrieve all DataContracts"""
        data_contracts = DataContract.objects.all()
        serializer = DataContractSerializer(data_contracts, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)
    
    def retrieve(self, request, pk=None):
        """Retrieve a specific DataContract by ID"""
        try:
            data_contract = DataContract.objects.get(id=pk)
            serializer = DataContractSerializer(data_contract)
            return Response(serializer.data, status=status.HTTP_200_OK)
        except DataContract.DoesNotExist:
            return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)
        

    def update(self, request, pk=None):
        """Update an existing DataContract"""
        try:
            data_contract = DataContract.objects.get(id=pk)
        except DataContract.DoesNotExist:
            return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)

        # Partially update the fields from the request data
        serializer = DataContractSerializer(data_contract, data=request.data, partial=True)

        if serializer.is_valid():
            # Update the 'last_update' field
            data_contract.last_update = timezone.now().date()

            # Save the rest of the changes via the serializer
            serializer.save()

            return Response(serializer.data, status=status.HTTP_200_OK)
        else:
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def destroy(self, request, pk=None):
        """Delete a DataContract from the database"""
        try:
            data_contract = DataContract.objects.get(id=pk)
            data_contract.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        except DataContract.DoesNotExist:
            return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)

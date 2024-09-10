from rest_framework.viewsets import ViewSet
from rest_framework.response import Response
from rest_framework import status
from .models import DataProduct
from .serializers import DataProductSerializer
from datetime import datetime

class DataProductViewSet(ViewSet):
    """
    ViewSet for managing DataProduct objects in DB.
    """

    def list(self, request):
        """List all DataProducts"""
        data_products = DataProduct.objects.all()
        serializer = DataProductSerializer(data_products, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def get(self, request, pk=None):
        """Retrieve a specific DataProduct by ID"""
        try:
            data_product = DataProduct.objects.get(id=pk)
            serializer = DataProductSerializer(data_product)
            return Response(serializer.data, status=status.HTTP_200_OK)
        except DataProduct.DoesNotExist:
            return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)

    def create(self, request):
        """Create a new DataProduct"""
        serializer = DataProductSerializer(data=request.data)
        if serializer.is_valid():
            serializer.save(creation_date=datetime.now(), last_update=datetime.now())
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        else:
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def update(self, request, pk=None):
        """Update an existing DataProduct"""
        try:
            data_product = DataProduct.objects.get(id=pk)
        except DataProduct.DoesNotExist:
            return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)

        serializer = DataProductSerializer(data_product, data=request.data, partial=True)
        if serializer.is_valid():
            serializer.save(last_update=datetime.now())
            return Response(serializer.data, status=status.HTTP_200_OK)
        else:
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def destroy(self, request, pk=None):
        """Delete a DataProduct"""
        try:
            data_product = DataProduct.objects.get(id=pk)
            data_product.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        except DataProduct.DoesNotExist:
            return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)

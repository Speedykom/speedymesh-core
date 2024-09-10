from rest_framework.viewsets import ViewSet
from rest_framework.response import Response
from rest_framework.decorators import action
from rest_framework import status
from minio.error import S3Error
from utils.minio import client
from .models import DataProduct
from .serializers import DataProductSerializer
from datetime import datetime

class DataProductViewSet(ViewSet):
    """
    ViewSet for managing DataProduct objects in DB.
    """
    keycloak_scopes = {
        "GET": "data-product:read",
        "POST": "data-product:write",
        "PUT": "data-product:update",
        "DELETE": "data-product:delete",
    }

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

    @action(detail=True, methods=['get'], url_path='versions')
    def list_object_versions(self, request, pk=None):
        """
        List all versions of a specific object in the MinIO bucket.
        """
        try:
            data_product = DataProduct.objects.get(id=pk)
        except DataProduct.DoesNotExist:
            return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)

        bucket_name = 'data-products'
        object_name = data_product.name

        try:
            # Fetch object versions from MinIO
            versions = client.list_objects(bucket_name, prefix=object_name, include_version=True)
            version_list = [{
                'object_name': version.object_name,
                'version_id': version.version_id,
                'is_latest': version.is_latest,
                'last_modified': version.last_modified,
                'size': version.size,
                'etag': version.etag,
            } for version in versions]

            return Response({"status": "success", "versions": version_list}, status=status.HTTP_200_OK)
        except S3Error as e:
            return Response({"status": "error", "message": f"Unable to fetch versions for {object_name}: {str(e)}"},
                            status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @action(detail=True, methods=['post'], url_path='upload')
    def upload_object_version(self, request, pk=None):
        """
        Upload a new version of a data product to the MinIO bucket.
        """
        try:
            data_product = DataProduct.objects.get(id=pk)
        except DataProduct.DoesNotExist:
            return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)

        bucket_name = 'data-products'
        object_name = data_product.name

        try:
            file = request.FILES['file']
            client.put_object(bucket_name, object_name, file, file.size)

            return Response({"status": "success", "message": f"New version of {object_name} created successfully"},
                            status=status.HTTP_201_CREATED)
        except S3Error as e:
            return Response({"status": "error", "message": f"Unable to upload object version: {str(e)}"},
                            status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @action(detail=True, methods=['delete'], url_path='delete-version')
    def delete_object_version(self, request, pk=None):
        """
        Delete a specific version of a data product in the MinIO bucket.
        """
        version_id = request.query_params.get('version_id', None)

        if not version_id:
            return Response({"error": "Version ID is required"}, status=status.HTTP_400_BAD_REQUEST)

        try:
            data_product = DataProduct.objects.get(id=pk)
        except DataProduct.DoesNotExist:
            return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)

        bucket_name = 'data-products'
        object_name = data_product.name

        try:
            # Remove a specific version from MinIO
            client.remove_object(bucket_name, object_name, version_id=version_id)

            return Response({"status": "success", "message": f"Version {version_id} of {object_name} deleted successfully"},
                            status=status.HTTP_200_OK)
        except S3Error as e:
            return Response({"status": "error", "message": f"Unable to delete version: {str(e)}"},
                            status=status.HTTP_500_INTERNAL_SERVER_ERROR)

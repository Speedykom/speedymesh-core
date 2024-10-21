from rest_framework.viewsets import ViewSet
from rest_framework.response import Response
from rest_framework.decorators import action
from rest_framework import status
from minio.error import S3Error
from utils.minio import client
from .models import DataProduct
from .serializers import DataProductSerializer
from datetime import datetime
from utils.keycloak_auth import get_current_user, get_keycloak_admin

class DataProductViewSet(ViewSet):
    """
    ViewSet for managing DataProduct objects in DB.
    """
    keycloak_scopes = {
        "GET": "data-product:read",
        "POST": "data-product:add",
        "PUT": "data-product:update",
        "DELETE": "data-product:delete",
    }

    def list(self, request):
        """List all DataProducts"""
        current_user = get_current_user(request)
        data_products = DataProduct.objects.filter(team_id=current_user["team"])
        
        serializer = DataProductSerializer(data_products, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def get(self, request, pk=None):
        """Retrieve a specific DataProduct by ID"""
        try:
            current_user = get_current_user(request)

            data_product = DataProduct.objects.get(id=pk)
            serializer = DataProductSerializer(data_product)
            
            if str(current_user["id"]) != str(data_product.owner_id):
                if not ((current_user["team"] == str(data_product.team_id)) and ("team_admin" in current_user["roles"])):
                    has_viewer_role = f"{data_product.name.replace(' ', '-')}_viewer" in current_user["roles"]
                    has_editor_role = f"{data_product.name.replace(' ', '-')}_editor" in current_user["roles"]
                    has_permission = has_viewer_role or has_editor_role
                    if not has_permission:
                        return Response({"message": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)
                        
                
            return Response(serializer.data, status=status.HTTP_200_OK)
        except DataProduct.DoesNotExist:
            return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)

    def create(self, request):
        """Create a new DataProduct (or a new version if it exists)"""
        serializer = DataProductSerializer(data=request.data)
        
        if DataProduct.objects.filter(name=request.data.get('name')).exists():
            return Response({"message": f"DataProduct '{request.data.get('name')}' already exists."}, status=status.HTTP_400_BAD_REQUEST)

        if serializer.is_valid():
            current_user = get_current_user(request)
            # Save DataProduct in DB
            keycloak_admin = get_keycloak_admin()
            team_name = keycloak_admin.get_group(current_user["team"])["name"]
            print(team_name)
            data_product = serializer.save(
                creation_date=datetime.now(),
                last_update=datetime.now(),
                owner_id = current_user["id"],
                team=team_name,
                team_id=current_user["team"]
                )
             # Create the data product roles in keycloak
            dp_name_no_space = data_product.name.replace(" ", "-")
            dp_viewer_role = {
                "name": f"{data_product.name.replace(' ', '-')}_viewer",
                "description": f"With this role, the user can view the data product: {data_product.name}"
            }
            dp_editor_role = {
                "name": f"{data_product.name.replace(' ', '-')}_editor",
                "description": f"With this role, the user can edit the data product: {data_product.name}"
            }

            keycloak_admin.create_realm_role(dp_viewer_role)
            keycloak_admin.create_realm_role(dp_editor_role)

            return Response(serializer.data, status=status.HTTP_201_CREATED)

            # Upload as new version in MinIO
            # try:
            #     file = request.FILES['file']
            #     bucket_name = 'data-products'
            #     object_name = data_product.name
            #     client.put_object(bucket_name, object_name, file, file.size)
            #     return Response(serializer.data, status=status.HTTP_201_CREATED)
            # except S3Error as e:
            #     return Response({"error": f"Failed to upload file: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        else:
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def update(self, request, pk=None):
        """Update an existing DataProduct"""
        try:
            data_product = DataProduct.objects.get(id=pk)
        except DataProduct.DoesNotExist:
            return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)

        current_user = get_current_user(request)

    
        if str(current_user["id"]) != str(data_product.owner_id):
            if  not ((current_user["team"] == str(data_product.team_id)) and ("team_admin" in current_user["roles"])):
                has_editor_role = f"{data_product.name.replace(' ', '-')}_editor" in current_user["roles"]
                if not has_editor_role:
                    return Response({"message": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)
             

        serializer = DataProductSerializer(data_product, data=request.data, partial=True)
        if serializer.is_valid():
            serializer.save(last_update=datetime.now())
            return Response(serializer.data, status=status.HTTP_200_OK)
        else:
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def destroy(self, request, pk=None):
        """Delete a DataProduct and all its versions from MinIO"""
        current_user = get_current_user(request)

        try:
            data_product = DataProduct.objects.get(id=pk)
            bucket_name = 'data-products'
            object_name = data_product.name
            
            if str(current_user["id"]) != str(data_product.owner_id):
                if  not ((current_user["team"] == str(data_product.team_id)) and ("team_admin" in current_user["roles"])):
                    return Response({"message": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)
            # Delete all versions from MinIO
            try:
                versions = client.list_objects(bucket_name, prefix=object_name, include_version=True)
                for version in versions:
                    client.remove_object(bucket_name, object_name, version_id=version.version_id)
                keycloak_admin = get_keycloak_admin()
                keycloak_admin.delete_realm_role(f"{data_product.name.replace(' ', '-')}_viewer")
                keycloak_admin.delete_realm_role(f"{data_product.name.replace(' ', '-')}_editor")   
            except S3Error as e:
                return Response({"error": f"Failed to delete versions: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            # Delete DataProduct from the DB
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

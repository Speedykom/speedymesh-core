from rest_framework import status
from rest_framework.response import Response
from .serializers import DataContractSerializer
from utils.minio import client
from minio.error import S3Error
from utils.yaml_generator import DataContractYamlGenerator
from rest_framework.viewsets import ViewSet
from .models import DataContract
from django.utils import timezone
from django.core.paginator import Paginator, PageNotAnInteger, EmptyPage
from utils.keycloak_auth import get_keycloak_admin
from utils.keycloak_auth import retrieve_current_user_id
import os
import json
import yaml
import io


class DataContractViewSet(ViewSet):
    """
    ViewSet for creating, retrieving, updating, and deleting DataContract objects in the DB.
    """
    
    """keycloak_scopes = {
        "GET": "data-contract:read",
        "PUT": "data-contract:update",
        "DELETE": "data-contract:delete",
        "POST": "data-contract:add"
    }"""
    
    serializer_class = DataContractSerializer
    
    
    def list(self, request):
        team = request.GET.get('team')
        dp = request.GET.get('dataproduct')
        search_name = request.GET.get('search_name')
        
        # filter queryset based on parameters
        if team and dp is None:
            queryset = DataContract.objects.filter(team=team)
        elif team is None and dp:
            queryset = DataContract.objects.filter(data_product=dp)
        elif team and dp:
            queryset = DataContract.objects.filter(team=team, data_product=dp)
        else:
            queryset = DataContract.objects.all()
        
        # case insensitive search by name
        if search_name:
            queryset = queryset.filter(name__icontains=search_name)
        
        paginator = Paginator(queryset, 6)  # page size of 6
        page_number = request.GET.get('page', 1)
        
        try:
            page_obj = paginator.page(page_number)
        except PageNotAnInteger:
            return Response({"error": "Invalid page number"}, status=status.HTTP_400_BAD_REQUEST)
        except EmptyPage:
            return Response({"error": "Page not found"}, status=status.HTTP_404_NOT_FOUND)
        
        serializer = self.serializer_class(page_obj.object_list, many=True)
        
        return Response({
            'i': page_obj.number,
            'n': paginator.num_pages,
            'data': serializer.data
        })

    
    def retrieve(self, request, pk=None):
        """Retrieve a specific DataContract by ID and fetch the owner's email from Keycloak"""
        try:
            # Fetch the DataContract object from the database
            data_contract = DataContract.objects.get(id=pk)
            
            keycloak_admin = get_keycloak_admin()
            
            # Fetch user information from Keycloak using the owner_id from the DataContract
            owner_id = data_contract.owner_id
            owner_email = None  # Default to None if user not found

            try:
                # Attempt to get user info from Keycloak
                owner_info = keycloak_admin.get_user(owner_id)
                owner_email = owner_info.get('email', None)  # Handle if email is not present
            except Exception:
                # If Keycloak lookup fails, we just return None for the email
                owner_email = None
            
            # Serialize the DataContract
            serializer = DataContractSerializer(data_contract)
            data = serializer.data
            
            # Add the owner's email to the response
            data['owner_email'] = owner_email
            
            return Response(data, status=status.HTTP_200_OK)
        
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
    
    def create(self, request):
        """
           A method used to create a new data contract i postgres database and 
           store its equivalent YAML file in minio bucket
        """
        bucket_name = os.getenv("DATA_CONTRACTS_BUCKET")
        keycloak_admin = get_keycloak_admin()
        owner_id = retrieve_current_user_id(request)

        if owner_id is None:
            return Response({"error": "Failed to retrieve authenticated user ID"}, status=status.HTTP_401_UNAUTHORIZED)

        owner_name = None
        team = None
        try:
            owner_info = keycloak_admin.get_user(owner_id)
            owner_name = owner_info.get('username', None)
            if not owner_name:
                return Response({"error": "Owner username not found in Keycloak"}, status=status.HTTP_404_NOT_FOUND)

            groups = keycloak_admin.get_user_groups(owner_id)
            if groups:
                team = groups[0]['name']
            else:
                team = None

        except Exception as e:
            return Response({"error": f"Failed to fetch user details from Keycloak: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        data = request.data.copy()
        data['owner_id'] = owner_id
        data['owner_name'] = owner_name
        data['team'] = team
        data['version'] = '1.0.0'
        current_date = timezone.now().date()
        data['creation_date'] = current_date
        data['last_update'] = current_date

        serializer = DataContractSerializer(data=data)
        if serializer.is_valid():
            try:
                if not client.bucket_exists(bucket_name):
                    client.make_bucket(bucket_name)
            except S3Error as e:
                return Response({"error": f"MinIO error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            new_data_contract = serializer.save()
            yaml_generator = DataContractYamlGenerator()
            yaml_string = yaml_generator.generateDataContractYaml(new_data_contract, owner_name=owner_name)

            yaml_content = yaml_string.encode('utf-8')
            yaml_file = io.BytesIO(yaml_content)
            length = len(yaml_content)
            object_name = f"{new_data_contract.name}/{new_data_contract.name}.yaml"
            yaml_file.seek(0)

            try:
                client.put_object(
                    bucket_name=bucket_name,
                    object_name=object_name,
                    data=yaml_file,
                    length=length,
                    content_type="application/x-yaml",
                    metadata={"uploaded": f"{timezone.now()}"}
                )
            except S3Error as e:
                logging.error(f"Failed to upload YAML to MinIO: {str(e)}")
                return Response({"error": f"Failed to upload YAML to MinIO: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            return Response(DataContractSerializer(new_data_contract).data, status=status.HTTP_201_CREATED)

        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
    def list_versions(self, request, object_name):
        """
        List all versions of a specific DataContract YAML file in the MinIO bucket.
        The object name is passed directly as part of the URL.
        """
        bucket_name = os.getenv("DATA_CONTRACTS_BUCKET")

        prefix = f"{object_name}/"

        try:
            versions = client.list_objects(
                bucket_name,
                prefix=prefix,
                include_version=True
            )

            version_list = []
            for version in versions:
                version_list.append({
                    'object_name': version.object_name,
                    'version_id': version.version_id,
                    'is_latest': version.is_latest,
                    'last_modified': version.last_modified,
                    'size': version.size,
                    'etag': version.etag,
                })

            return Response(
                {"status": "success", "versions": version_list},
                status=status.HTTP_200_OK
            )

        except S3Error as e:
            return Response(
                {"status": "error", "message": f"Unable to fetch versions for {object_name}: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
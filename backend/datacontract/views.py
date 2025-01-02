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
from utils.decorators import team_org_membership_required
import os
import json
import yaml
import io
import re

def preprocess_yaml(yaml_content: str) -> str:
    """
    Fix common YAML structural issues like improper sequence indentation and invalid inline mappings.
    """
    # Fix cases where a sequence (-) directly follows a key on the same line
    yaml_content = re.sub(r"(\S+):\s*-\s", r"\1:\n  - ", yaml_content)

    # Fix cases where mappings are inline but improperly formatted
    yaml_content = re.sub(r"(\S+):\s+(\S+):", r"\1:\n  \2:", yaml_content)

    # Ensure colons in values are escaped or handled correctly
    yaml_content = re.sub(r":\s*([^:]+)$", r": \1", yaml_content, flags=re.MULTILINE)

    return yaml_content


def validate_and_format_yaml(yaml_content: str) -> str:
    """
    Validate and format YAML content.
    """
    try:
        yaml_data = yaml.safe_load(yaml_content)  # Validate YAML
        formatted_yaml = yaml.dump(yaml_data, sort_keys=False, default_flow_style=False)
        return formatted_yaml
    except yaml.YAMLError as yaml_error:
        raise ValueError(f"Invalid YAML format: {str(yaml_error)}")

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
    
    @team_org_membership_required 
    def list(self, request):
        # Should be uncommented when filtering by team and data product is implemented
        # team = request.GET.get('team')
        # dp = request.GET.get('dataproduct')
        search_name = request.GET.get('search_name')
        
        queryset = DataContract.objects.all()

        # Should be uncommented when filtering by team and data product is implemented

        # Filter queryset based on parameters
        # if team:
        #     queryset = queryset.filter(team=team)
        # if dp:
        #     queryset = queryset.filter(data_product=dp)
        # Case-insensitive search by name
        if search_name:
            queryset = queryset.filter(name__icontains=search_name)        
        
        serializer = DataContractSerializer(queryset, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)
    
    @team_org_membership_required 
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

    @team_org_membership_required 
    def update(self, request, pk=None):
        """Update an existing DataContract and update its YAML file in MinIO."""
        try:
            data_contract = DataContract.objects.get(id=pk)
        except DataContract.DoesNotExist:
            return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)

        # Partially update the fields from the request data
        serializer = DataContractSerializer(data_contract, data=request.data, partial=True)

        if serializer.is_valid():
            # Update the 'last_update' field
            data_contract.last_update = timezone.now().date()

            # Save the changes via the serializer
            updated_contract = serializer.save()

            # Generate new YAML content
            yaml_generator = DataContractYamlGenerator()
            yaml_string = yaml_generator.generateDataContractYaml(updated_contract, owner_name=updated_contract.owner_name)

            # Prepare the YAML file for MinIO
            yaml_content = yaml_string.encode('utf-8')
            yaml_file = io.BytesIO(yaml_content)
            length = len(yaml_content)
            object_name = f"{updated_contract.name}/{updated_contract.name}.yaml"
            yaml_file.seek(0)

            # Define the MinIO bucket name
            bucket_name = os.getenv("DATA_CONTRACTS_BUCKET")

            try:
                # Ensure the bucket exists, or create it
                if not client.bucket_exists(bucket_name):
                    client.make_bucket(bucket_name)

                # Upload the updated YAML to MinIO
                client.put_object(
                    bucket_name=bucket_name,
                    object_name=object_name,
                    data=yaml_file,
                    length=length,
                    content_type="application/x-yaml",
                    metadata={"uploaded": f"{timezone.now()}"}
                )
            except S3Error as e:
                logging.error(f"Failed to upload updated YAML to MinIO: {str(e)}")
                return Response({"error": f"Failed to upload YAML to MinIO: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            # Return the updated contract data
            return Response(serializer.data, status=status.HTTP_200_OK)

        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    @team_org_membership_required 
    def destroy(self, request, pk=None):
        """Delete a DataContract from the database"""
        try:
            data_contract = DataContract.objects.get(id=pk)
            data_contract.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        except DataContract.DoesNotExist:
            return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)
    
    @team_org_membership_required 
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
    def get_object_version(self, request, object_name, version_id, pk=None):
        """
        Get the content of a specific version of a DataContract YAML metadata file in MinIO.
        """
        try:
            # Fetch the DataContract object
            data_contract = DataContract.objects.get(id=pk)

            # Ensure the object_name ends with .yaml
            if not object_name.endswith(".yaml"):
                object_name = f"{object_name}.yaml"

            # Construct the full object path
            object_path = f"{data_contract.name}/{object_name}"
            bucket_name = os.getenv("DATA_CONTRACTS_BUCKET")

            # Ensure the bucket name is set
            if not bucket_name:
                return Response(
                    {"status": "error", "message": "Bucket name is not configured."},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

            # Ensure the version ID is provided
            if not version_id:
                return Response(
                    {"status": "error", "message": "Version ID is required."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Fetch the YAML content for the given version ID
            try:
                obj = client.get_object(bucket_name, object_path, version_id=version_id)
                raw_yaml_content = obj.data.decode("utf-8")

                # Preprocess the YAML to fix structural issues
                preprocessed_yaml = preprocess_yaml(raw_yaml_content)

                # Validate and reformat the YAML content
                try:
                    formatted_yaml_content = validate_and_format_yaml(preprocessed_yaml)
                    return Response(
                        {"status": "success", "yaml_content": formatted_yaml_content},
                        status=status.HTTP_200_OK,
                    )
                except ValueError as e:
                    return Response(
                        {"status": "error", "message": str(e)},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

            except S3Error as e:
                if "NoSuchVersion" in str(e):
                    error_message = "The specified version does not exist."
                else:
                    error_message = f"S3 operation failed: {str(e)}"

                return Response(
                    {"status": "error", "message": f"Unable to fetch the YAML for {object_path} version {version_id}: {error_message}"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

        except DataContract.DoesNotExist:
            return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)
        except Exception as e:
            return Response(
                {"status": "error", "message": f"An unexpected error occurred: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

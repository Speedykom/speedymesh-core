from rest_framework import status
from rest_framework.response import Response
from .serializers import DataContractSerializer
from utils.minio import client
from minio.error import S3Error
from utils.yaml_generator import DataContractYamlGenerator
from rest_framework.viewsets import ViewSet
from data_contract.models import DataContract as DataContractModel
from django.utils import timezone
from django.core.paginator import Paginator, PageNotAnInteger, EmptyPage
from utils.keycloak_auth import get_current_user_teams, get_keycloak_admin, get_team_admins
from utils.keycloak_auth import retrieve_current_user_id
from utils.decorators import team_org_membership_required
import logging
import os
import json
import yaml
import io
import re
import subprocess
#from datacontract import DataContract  
from datacontract.data_contract import DataContract as DataContractCLI
import tempfile
import os
from utils.notification_service import NotificationService

# Define the MinIO bucket name as a global constant 
BUCKET_NAME = os.getenv("DATA_CONTRACTS_BUCKET", "data-contracts")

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

    def __init__(self):
        self.notification_service = NotificationService()
    
    serializer_class = DataContractSerializer
    
    @team_org_membership_required 
    def list(self, request):
        # Should be uncommented when filtering by team and data product is implemented
        # team = request.GET.get('team')
        # dp = request.GET.get('dataproduct')
        search_name = request.GET.get('search_name', '').strip()
        active = request.GET.get('active')
        
        queryset = DataContractModel.objects.all()

        # Should be uncommented when filtering by team and data product is implemented

        # Filter queryset based on parameters
        # if team:
        #     queryset = queryset.filter(team=team)
        # if dp:
        #     queryset = queryset.filter(data_product=dp)
        # Case-insensitive search by name
        if active != "undefined":
            queryset = DataContractModel.objects.filter(status="active")
            
            if search_name != "":
                queryset = queryset.filter(name__icontains=search_name)
            
            queryset = queryset.order_by('-contractCreatedTs')[:5]
            serializer = DataContractSerializer(queryset, many=True)
            return Response(serializer.data, status=status.HTTP_200_OK)

        if search_name:
            queryset = queryset.filter(name__icontains=search_name)
        
        queryset = queryset.order_by('-contractCreatedTs')
        serializer = DataContractSerializer(queryset, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)
    
    @team_org_membership_required 
    def retrieve(self, request, pk=None):
        """Retrieve a specific DataContract by ID and fetch the owner's email from Keycloak"""
        try:
            # Fetch the DataContract object from the database
            data_contract = DataContractModel.objects.get(id=pk)
            
            keycloak_admin = get_keycloak_admin()
            
            # Retrieve the owner id from the data contract team property
            owner_id = next((member.get('userID') for member in data_contract.team if member.get('role') == 'owner'))
            if owner_id:
                try:
                    # Fetch the owner's email from Keycloak
                    owner_info = keycloak_admin.get_user(owner_id)
                    owner_email = owner_info.get('email', None) 
                except Exception:
                    # If Keycloak lookup fails, set the owner email to None
                    owner_email = None
            else:
                owner_email = None
            # Serialize the DataContract
            serializer = DataContractSerializer(data_contract)
            data = serializer.data
            # Add the owner's email to the response
            data['owner_email'] = owner_email
            
            return Response(data, status=status.HTTP_200_OK)
        
        except DataContractModel.DoesNotExist:
            return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)

    @team_org_membership_required 
    def update(self, request, pk=None):
        """Update an existing DataContract and update its YAML file in MinIO."""

        try:
            data_contract = DataContractModel.objects.get(id=pk)
        except DataContractModel.DoesNotExist:
            return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)
        
        # updated user-provided fields 
        updated_data = request.data.copy()

        # updated backend-controlled fields
        major, minor, patch = self.parse_version(data_contract.version)
        new_version = f"{major}.{minor}.{patch + 1}"
        updated_data.update({
            'version': new_version,
        })

        # Partially update the data-contract fields
        serializer = DataContractSerializer(data_contract, data=updated_data, partial=True)

        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        try:
            if not client.bucket_exists(BUCKET_NAME):
                client.make_bucket(BUCKET_NAME)
        except S3Error as e:
            return Response({"error": f"MinIO error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        try:
            # Save the updated DataContract object to the PostgreSQL database
            updated_contract = serializer.save()

            # Generate and upload the updated YAML to MinIO
            yaml_generator = DataContractYamlGenerator()
            yaml_string = yaml_generator.generateODCSDataContractYaml(updated_contract)
            yaml_bytes = yaml_string.encode('utf-8')
            length = len(yaml_bytes)
            object_name = f"{updated_contract.name}/{updated_contract.name}.yaml"
            client.put_object(
                bucket_name=BUCKET_NAME,
                object_name=object_name,
                data=io.BytesIO(yaml_bytes),
                length=length,
                content_type="application/x-yaml",
                metadata={"uploaded": f"{timezone.now()}"}
            )
            # Return the updated data-contract with success message and status code
            return Response({"message": "DataContract updated successfully", "data": DataContractSerializer(updated_contract).data}, status=status.HTTP_200_OK)

        except S3Error as e:
            logging.error(f"Failed to upload updated YAML to MinIO: {str(e)}")
            return Response({"error": f"Failed to upload YAML to MinIO: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @team_org_membership_required 
    def destroy(self, request, pk=None):
        """Delete a DataContract and all its versions from MinIO"""
        try:
            current_user_id = retrieve_current_user_id(request)
            try:
                data_contract = DataContractModel.objects.get(id=pk)
            except DataContractModel.DoesNotExist:
                return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)

            # Role and permission checks
            try:
                # Retrieve the owner id from the data contract team property
                owner_id = next((member.get('userID') for member in data_contract.team if member.get('role') == 'owner'))      
            except (StopIteration, TypeError):
                return Response({"error": "DataContract owner information is missing or invalid."},
                                status=status.HTTP_500_INTERNAL_SERVER_ERROR)
            if current_user_id != owner_id:
                return Response(
                    {"message": "Unauthorized: You do not have permission to delete this DataContract."},
                    status=status.HTTP_401_UNAUTHORIZED
                )
            try:
                keycloak_admin = get_keycloak_admin()
                owner_info = keycloak_admin.get_user(owner_id)
                owner_name = owner_info.get('username')
            except Exception as e:
                return Response({"error": f"Auth failed: {str(e)}"}, status=status.HTTP_401_UNAUTHORIZED)
            
            # Delete all versions of the DataContract from MinIO
            try:
                object_name = f"{data_contract.name}/{data_contract.name}.yaml"

               # List and delete all versions of the object
                versions = client.list_objects(BUCKET_NAME, prefix=object_name, include_version=True)
                for version in versions:
                    client.remove_object(BUCKET_NAME, version.object_name, version_id=version.version_id)
            except S3Error as e:
                return Response({"error": f"Failed to delete MinIO versions: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
            
            contract_name = data_contract.name
            # Delete the DataContract from the database
            data_contract.delete()

            # Retrieve all teams the owner belongs to using the helper function
            user_groups = get_current_user_teams(owner_id)
            unique_admin_ids = set()
            if user_groups:
                for group in user_groups:
                    team_id = group.get('id')  # Assumes each group has an 'id' attribute.
                    admins = get_team_admins(team_id)
                    for admin in admins:
                        if admin['id'] != owner_id:  # Exclude the owner.
                            unique_admin_ids.add(admin['id'])
            
            # Send notifications to all unique team admins
            for admin_id in unique_admin_ids:
                self.notification_service.notify_user_sync(
                    user_id=admin_id,
                    message=f"Data contract '{contract_name}' has been deleted by {owner_name}.",
                    title="Data Contract Deleted",
                    notification_type="DataContractDeleted"
                )
                
            # Notify the owner about the successful deletion
            self.notification_service.notify_user_sync(
                user_id=owner_id,
                message=f"You have successfully deleted the data contract: {contract_name}",
                title="Data Contract Deleted",
                notification_type="SUCCESS"
            )
            return Response(status=status.HTTP_204_NO_CONTENT)

        except Exception as e:
            return Response({"error": f"Unexpected error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @team_org_membership_required 
    def create(self, request):
        """
           A method used to create a new ODCS-compliant data contract in 
           PostgreSQL Database and stores its YAML in MinIO
        """
        keycloak_admin = get_keycloak_admin()

        try:
            owner_id = retrieve_current_user_id(request)
            owner_info = keycloak_admin.get_user(owner_id)
            owner_name = owner_info.get('username')
        except Exception as e:
            return Response({"error": f"Auth failed: {str(e)}"}, status=status.HTTP_401_UNAUTHORIZED)

        # user-provided fields
        data = request.data.copy()

        # backend-controlled fields 
        current_time = timezone.now()
        data.update({
            'api_version': 'v3.0.1',
            'kind': 'DataContract',
            'version': '1.0.0',        # Initial version set by the backend
            'team': [{                 # Add data-contract creator as a team member (role: owner)
                'userID': owner_id,
                'username': owner_name,
                'role': 'owner',
            }],
            'contractCreatedTs': current_time,
        })

        serializer = DataContractSerializer(data=data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        name = serializer.validated_data['name']
        if DataContractModel.objects.filter(name=name).exists():
            return Response(
                {"error": "Data contract with this name already exists"},
                status=status.HTTP_409_CONFLICT  
            )
        try:
            if not client.bucket_exists(BUCKET_NAME):
                client.make_bucket(BUCKET_NAME)
        except S3Error as e:
            return Response({"error": f"MinIO error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        try:
            # Save the new DataContract object to the postgreSQL database
            new_data_contract = serializer.save()

            # Generate and upload YAML on MinIO 
            yaml_generator = DataContractYamlGenerator()
            yaml_string = yaml_generator.generateODCSDataContractYaml(new_data_contract)
            yaml_bytes = yaml_string.encode('utf-8')
            length = len(yaml_bytes)
            object_name = f"{new_data_contract.name}/{new_data_contract.name}.yaml"
            client.put_object(
                bucket_name=BUCKET_NAME,
                object_name=object_name,
                data=io.BytesIO(yaml_bytes),
                length=length,
                content_type="application/x-yaml",
                metadata={"uploaded": f"{timezone.now()}"}
            )
            user_groups = get_current_user_teams(owner_id)
            unique_admin_ids = set()
            if user_groups:
                for group in user_groups:
                    team_id = group.get('id') 
                    admins = get_team_admins(team_id)
                    for admin in admins:
                        if admin['id'] != owner_id:  # Avoid notifying the owner twice.
                            unique_admin_ids.add(admin['id'])
            # Send notifications to all unique team admins.
            for admin_id in unique_admin_ids:
                self.notification_service.notify_user_sync(
                    user_id=admin_id,
                    message=f"New data contract '{new_data_contract.name}' has been created by {owner_name}.",
                    title="New Data Contract",
                    notification_type="DataContractChanged"
                )
                
            self.notification_service.notify_user_sync(
                user_id=owner_id,
                message=f"You have successfully created the data contract: {new_data_contract.name}",
                title="Data Contract Created",
                notification_type="SUCCESS"
            )

            # Return the new created data-contract with success message and status code
            return Response({"message": "DataContract created successfully", "data": DataContractSerializer(new_data_contract).data},status=status.HTTP_201_CREATED)
        except S3Error as e:
            logging.error(f"Failed to upload YAML to MinIO: {str(e)}")
            return Response({"error": f"Failed to upload YAML to MinIO: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        
    def list_versions(self, request, object_name):
        """
        List all versions of a specific DataContract YAML file in the MinIO bucket.
        The object name is passed directly as part of the URL.
        """

        prefix = f"{object_name}/"

        try:
            versions = client.list_objects(
                BUCKET_NAME,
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
            data_contract = DataContractModel.objects.get(id=pk)

            # Ensure the object_name ends with .yaml
            if not object_name.endswith(".yaml"):
                object_name = f"{object_name}.yaml"

            # Construct the full object path
            object_path = f"{data_contract.name}/{object_name}"

            # Ensure the bucket name is set
            if not BUCKET_NAME:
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
                obj = client.get_object(BUCKET_NAME, object_path, version_id=version_id)
                raw_yaml_content = obj.data.decode("utf-8")

                # Validate and reformat the YAML content
                try:
                    formatted_yaml_content = validate_and_format_yaml(raw_yaml_content)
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

        except DataContractModel.DoesNotExist:
            return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)
        except Exception as e:
            return Response(
                {"status": "error", "message": f"An unexpected error occurred: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
    def parse_version(self, version_str):
        #Extract semantic version components
        try:
            return tuple(map(int, version_str.split('.')[:3]))
        except (ValueError, AttributeError):
            return (1, 0, 0) 

    def trigger_validation(self, request, pk=None):
        """
        Validate a DataContract using the `datacontract` Python library.
        """
        try:
            # Fetch YAML content from MinIO
            data_contract = DataContractModel.objects.get(id=pk)
            object_name = f"{data_contract.name}/{data_contract.name}.yaml"
            object = client.get_object(BUCKET_NAME, object_name)

            # Create a temporary file and write YAML content to it
            with tempfile.NamedTemporaryFile(delete=False, suffix=".yaml") as temp_file:
                temp_file.write(object.data)
                temp_file_path = temp_file.name 

            try:
                # Run Validation using DataContract Python library
                data_contract = DataContractCLI(data_contract_file=temp_file_path)
                run = data_contract.test()
            finally:
                if os.path.exists(temp_file_path):
                    os.remove(temp_file_path)

             # Format checks results
            checks_results = [
                {
                    "type": check.type,
                    "name": check.name,
                    "result": check.result.value,
                }
                for check in run.checks
            ]

            # Prepare response data
            response_data = {
                "runId": str(run.runId),
                "dataContractId": run.dataContractId,
                "dataContractVersion": run.dataContractVersion,
                "server": run.server,
                "timestampStart": run.timestampStart.isoformat(),
                "timestampEnd": run.timestampEnd.isoformat(),
                "result": run.result.value,
                "checks": checks_results,
            }

            # Determine response status
            if run.result.value in ['passed', 'failed']:
                status_code = 200
            else:
                status_code = 400

            return Response(response_data, status=status_code)

        except DataContractModel.DoesNotExist:
            return Response({"error": "Data contract not found."}, status=404)
        except Exception as e:
            return Response(
                {"message": "Unexpected error", "error": str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

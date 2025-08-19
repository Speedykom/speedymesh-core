from rest_framework import status
from rest_framework.response import Response
from .serializers import DataContractSerializer
from utils.minio import client
from minio.error import S3Error
from utils.yaml_generator import DataContractYamlGenerator
from rest_framework.viewsets import ViewSet
from rest_framework.views import APIView
from data_contract.models import DataContract as DataContractModel
from data_product.models import DataProduct as DataProductModel, ValidationResult
from django.utils import timezone
from utils.keycloak_auth import get_current_user_teams, get_keycloak_admin, get_team_admins, list_users_with_roles_on_data_product
from utils.keycloak_auth import retrieve_current_user_id
from utils.decorators import team_org_membership_required
import logging
import os
import json
import yaml
import io
import re
#from datacontract import DataContract  
from datacontract.data_contract import DataContract as DataContractCLI
import tempfile
import os
from utils.notification_service import NotificationService
from urllib.parse import unquote
from data_product.serializers import ValidationResultSerializer
from django.conf import settings
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from minio.commonconfig import CopySource
from django.db import transaction
import logging

logger = logging.getLogger(__name__)

# MinIO bucket names as a global constant 
DATA_CONTRACTS_BUCKET_NAME = settings.DATA_CONTRACTS_BUCKET_NAME
DATA_PRODUCTS_BUCKET_NAME = settings.DATA_PRODUCTS_BUCKET_NAME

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

        # Ownership check
        current_user_id = retrieve_current_user_id(request)
        try:
            # Retrieve the owner ID from the data-contract team property
            owner_id = next((member.get('userID') for member in data_contract.team if member.get('role') == 'owner'))
        except (StopIteration, TypeError):
            return Response({"error": "DataContract owner information is missing or invalid"},
                            status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        if current_user_id != owner_id:
            return Response(
                {"message": "Unauthorized: You do not have permission to update this DataContract."},
                status=status.HTTP_401_UNAUTHORIZED
            )

        # Update user-provided fields
        updated_data = request.data.copy()

        # Update backend-controlled fields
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
            if not client.bucket_exists(DATA_CONTRACTS_BUCKET_NAME):
                client.make_bucket(DATA_CONTRACTS_BUCKET_NAME)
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
                bucket_name=DATA_CONTRACTS_BUCKET_NAME,
                object_name=object_name,
                data=io.BytesIO(yaml_bytes),
                length=length,
                content_type="application/x-yaml",
                metadata={"uploaded": f"{timezone.now()}"}
            )

            # Return the updated data-contract with success message and status code
            return Response(
                {
                    "message": "DataContract updated successfully",
                    "data": DataContractSerializer(updated_contract).data
                },
                status=status.HTTP_200_OK
            )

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
                versions = client.list_objects(DATA_CONTRACTS_BUCKET_NAME, prefix=object_name, include_version=True)
                for version in versions:
                    client.remove_object(DATA_CONTRACTS_BUCKET_NAME, version.object_name, version_id=version.version_id)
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
                    notification_type="DataContractChanged"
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
        print("\n\n===== ENTERING DataContractViewSet.create =====")
        # Basic request metadata
        try:
            print(f"Request path: {getattr(request, 'path', '')}")
            print(f"Request method: {getattr(request, 'method', '')}")
            print(f"Content-Type: {getattr(getattr(request, 'content_type', None), 'lower', lambda: None)() if hasattr(request, 'content_type') else getattr(request.META, 'CONTENT_TYPE', None)}")
        except Exception as _meta_e:
            print(f"Warning: could not print request metadata: {str(_meta_e)}")

        # Log payload keys (avoid huge dumps)
        try:
            print(f"Request data type: {type(getattr(request, 'data', None))}")
            print(f"Request data keys: {list(getattr(request, 'data', {}).keys())}")
            name_preview = getattr(request, 'data', {}).get('name')
            status_preview = getattr(request, 'data', {}).get('status')
            print(f"Incoming previews -> name: {name_preview}, status: {status_preview}")
        except Exception as _data_e:
            print(f"Warning: could not inspect request.data: {str(_data_e)}")

        keycloak_admin = get_keycloak_admin()

        try:
            print("Resolving current user for contract ownership...")
            owner_id = retrieve_current_user_id(request)
            print(f"owner_id resolved: {owner_id}")
            owner_info = keycloak_admin.get_user(owner_id)
            owner_name = owner_info.get('username')
            print(f"owner_name: {owner_name}")
        except Exception as e:
            print(f"Auth resolution failed: {str(e)}")
            return Response({"error": f"Auth failed: {str(e)}"}, status=status.HTTP_401_UNAUTHORIZED)

        # user-provided fields
        data = request.data.copy()
        try:
            print(f"User-provided fields keys: {list(data.keys())}")
        except Exception as _keys_e:
            print(f"Warning: could not list user-provided keys: {str(_keys_e)}")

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
            'servers': [{              # Static server configuration
            'server': 'minio-server',
            'type': 's3',
            'endpointUrl': os.getenv("MINIO_ENDPOINT_URL"),
            'bucket': DATA_PRODUCTS_BUCKET_NAME,
            'description': 'MinIO S3 bucket for data storage and validation',
            'format': 'parquet'
            }],
            'contractCreatedTs': current_time,
        })
        try:
            print("Backend-enriched data summary:")
            print(f" - api_version: {data.get('api_version')}")
            print(f" - kind: {data.get('kind')}")
            print(f" - version: {data.get('version')}")
            print(f" - name: {data.get('name')}")
            print(f" - has schema: {'schema' in data}, schema type: {type(data.get('schema'))}")
            print(f" - servers count: {len(data.get('servers', []))}")
            print(f" - description keys: {list((data.get('description') or {}).keys()) if isinstance(data.get('description'), dict) else type(data.get('description'))}")
        except Exception as _enrich_e:
            print(f"Warning: could not print enriched data summary: {str(_enrich_e)}")

        print("Validating DataContractSerializer...")
        serializer = DataContractSerializer(data=data)
        if not serializer.is_valid():
            try:
                print("Serializer validation FAILED. Errors:")
                # Print field-wise errors
                for k, v in (serializer.errors or {}).items():
                    print(f" - {k}: {v}")
            except Exception as _serr_e:
                print(f"Warning: could not iterate serializer errors: {str(_serr_e)}")
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        name = serializer.validated_data['name']
        print(f"Serializer validation OK. Validated name: {name}")
        if DataContractModel.objects.filter(name=name).exists():
            print("Duplicate name detected -> returning 409")
            return Response(
                {"error": "Data contract with this name already exists"},
                status=status.HTTP_409_CONFLICT  
            )
        try:
            if not client.bucket_exists(DATA_CONTRACTS_BUCKET_NAME):
                print(f"MinIO bucket '{DATA_CONTRACTS_BUCKET_NAME}' does not exist. Creating...")
                client.make_bucket(DATA_CONTRACTS_BUCKET_NAME)
            else:
                print(f"MinIO bucket '{DATA_CONTRACTS_BUCKET_NAME}' exists.")
        except S3Error as e:
            print(f"MinIO bucket error: {str(e)}")
            return Response({"error": f"MinIO error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        try:
            # Save the new DataContract object to the postgreSQL database
            print("Saving DataContract to PostgreSQL...")
            new_data_contract = serializer.save()
            print(f"Saved DataContract: id={getattr(new_data_contract, 'id', None)}, name={getattr(new_data_contract, 'name', None)}")

            # Generate and upload YAML on MinIO 
            yaml_generator = DataContractYamlGenerator()
            print("Generating YAML for DataContract...")
            yaml_string = yaml_generator.generateODCSDataContractYaml(new_data_contract)
            print(f"YAML length: {len(yaml_string or '')}")
            yaml_bytes = yaml_string.encode('utf-8')
            length = len(yaml_bytes)
            object_name = f"{new_data_contract.name}/{new_data_contract.name}.yaml"
            print(f"Uploading YAML to MinIO -> bucket={DATA_CONTRACTS_BUCKET_NAME}, object_name={object_name}, length={length}")
            client.put_object(
                bucket_name=DATA_CONTRACTS_BUCKET_NAME,
                object_name=object_name,
                data=io.BytesIO(yaml_bytes),
                length=length,
                content_type="application/x-yaml",
                metadata={"uploaded": f"{timezone.now()}"}
            )
            print("YAML uploaded successfully.")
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
                DATA_CONTRACTS_BUCKET_NAME,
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
            if not DATA_CONTRACTS_BUCKET_NAME:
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
                obj = client.get_object(DATA_CONTRACTS_BUCKET_NAME, object_path, version_id=version_id)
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

    @team_org_membership_required
    def rollback(self, request, pk=None):
        """Roll back to a previous version of a DataContract"""
        try:
            version_id = request.data.get('version_id')
            if not version_id:
                return Response({"error": "Version ID is required"}, status=status.HTTP_400_BAD_REQUEST)
            
            with transaction.atomic():
                data_contract = DataContractModel.objects.select_for_update().get(id=pk)

                # 1. Restore old version by copying it as latest
                try:
                    client.copy_object(
                        bucket_name=DATA_CONTRACTS_BUCKET_NAME,
                        object_name=f"{data_contract.name}/{data_contract.name}.yaml",
                        source=CopySource(
                            bucket_name=DATA_CONTRACTS_BUCKET_NAME,
                            object_name=f"{data_contract.name}/{data_contract.name}.yaml",
                            version_id=version_id
                        )
                    )
                except S3Error as e:
                    if e.code == "NoSuchVersion":
                        return Response({"error": "Specified version does not exist"}, status=status.HTTP_404_NOT_FOUND)
                    raise

                # 2. Fetch restored (latest) version content
                obj = client.get_object(
                    DATA_CONTRACTS_BUCKET_NAME,
                    f"{data_contract.name}/{data_contract.name}.yaml"
                )
                yaml_content = obj.data.decode("utf-8")
                contract_data = yaml.safe_load(yaml_content)
                
                # 3. Normalize schema field
                schema = contract_data.get('schema', {})
                if isinstance(schema, list) and schema:
                    schema = schema[0]
                contract_data['schema'] = schema
                
                # 4. Update DB accordingly
                serializer = DataContractSerializer(
                    data_contract,
                    data=contract_data,
                    partial=False
                )
            
                if not serializer.is_valid():
                    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
                serializer.save()

                return Response(
                    {"message": "DataContract rolled back successfully"},
                    status=status.HTTP_200_OK 
                )
        except DataContractModel.DoesNotExist:
            return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)
        except S3Error as e:
            logger.error(f"MinIO error during rollback: {str(e)}")
            return Response({"error": f"MinIO error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        except Exception as e:
            logger.error(f"Unexpected error during rollback: {str(e)}", exc_info=True)
            return Response({"error": f"Unexpected error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

class MinioWebhookView(APIView):
    def post(self, request):
        channel_layer = get_channel_layer()
        if not request.body:
            return Response({"error": "Empty payload"}, status=400)
        try:
            # Parse webhook payload
            payload = json.loads(request.body.decode('utf-8'))
            bucket = payload['Records'][0]['s3']['bucket']['name']
            object_key = unquote(payload['Records'][0]['s3']['object']['key'])
            if bucket == DATA_PRODUCTS_BUCKET_NAME and object_key.endswith('.parquet'):
                parquet_file_storage_details = {
                    "location": f"s3://{bucket}/{object_key}",
                    "filepath": object_key
                }
                # Extract user-id and data-product-name from object key
                match = re.match(r'^([a-zA-Z0-9_\-]+)/([a-zA-Z0-9_\-]+)/', object_key)
                if not match:
                    return Response({"error": "Invalid object key format"}, status=400)
                user_id, data_product_name = match.groups()
                # Fetch data product and trigger validation
                try:
                    data_product = DataProductModel.objects.get(
                        owner_id=user_id,
                        name=data_product_name,
                    )
                    output_ports = data_product.output_ports
                    # identify assoacited data-contract
                    data_contract_id = data_product.output_ports[0].get('dataContractId', None) if output_ports else None
                    if not data_contract_id:
                        return Response("No associated DataContract found for this DataProduct!", status=400)
                    # Trigger validation for the data-product with the identified associated data-contract
                    validation_result = trigger_validation(data_contract_id, parquet_file_storage_details, data_product.id)
                    if "error" in validation_result:
                        return Response({"error": validation_result["error"]}, status=400)
                    logger.info(f"Validation completed for data product {data_product_name}")
                    # Send WebSocket notification
                    try:
                        async_to_sync(channel_layer.group_send)(
                            f"data_product_{data_product.id}",
                            {
                                "type": "validation_update",
                                "payload": {
                                    "data_product_id": str(data_product.id),
                                    "validation_id": str(validation_result["id"]),
                                },
                            }
                        )
                    except Exception as e:
                        logger.error(f"Failed to send WebSocket notification: {str(e)}")
                    serializer = ValidationResultSerializer(validation_result)
                    return Response(serializer.data, status=200)  
                except (DataProductModel.DoesNotExist):
                    return Response("DataProduct not found", status=404)
                except Exception as e:
                    return Response({"error": f"Unexpected error: {str(e)}"}, status=500)
                
            elif bucket == DATA_CONTRACTS_BUCKET_NAME and object_key.endswith('.yaml'):
                #Trigger validation for all data-products using the new updated data-contract
                data_contract_name = object_key.split('/')[0]
                try:
                    try:
                        data_contract = DataContractModel.objects.get(name=data_contract_name)
                    except DataContractModel.DoesNotExist:
                        return Response({"error": f"Data contract with name {data_contract_name} not found"}, status=status.HTTP_404_NOT_FOUND)
                    data_products = DataProductModel.objects.filter(output_ports__contains=[{"dataContractId": str(data_contract.id)}])
                    if not data_products.exists():
                        return Response({"message": f"No validations triggered Since No data products found associated to the data-contract {data_contract_name} "}, status=404)
                    
                    validation_results = []
                    errors = []
                    for data_product in data_products:
                        owner_id = data_product.owner_id
                        data_product_name = data_product.name
                        filename = f"{data_product_name}.parquet"
                        filepath = f"{owner_id}/{data_product_name}/{filename}"
                        location = f"s3://{DATA_PRODUCTS_BUCKET_NAME}/{filepath}"
                        parquet_file_storage_details = {
                            "location": location,
                            "filepath": filepath
                        }
                        # Trigger validation for each identified data-product
                        validation_result = trigger_validation(data_contract.id, parquet_file_storage_details, data_product.id)
                        if "error" in validation_result:
                            errors.append(validation_result["error"])
                        else: 
                            validation_results.append(validation_result)
                            # Send WebSocket notification
                            try:
                                async_to_sync(channel_layer.group_send)(
                                    f"data_product_{data_product.id}",
                                    {
                                        "type": "validation_update",
                                        "payload": {
                                            "data_product_id": str(data_product.id),
                                            "validation_id": str(validation_result["id"]),
                                        },
                                    }
                                )
                            except Exception as e:
                                logger.error(f"Failed to send WebSocket notification: {str(e)}")
                    if errors:
                        return Response({"errors": errors}, status=400)
                    if validation_results:
                        serializer = ValidationResultSerializer(validation_results, many=True)
                        return Response({"message": "Validation completed", "result": serializer.data}, status=status.HTTP_200_OK)
                except Exception as e:
                    return Response({"error": f"Unexpected error: {str(e)}"}, status=500)
        except Exception as e:
            return Response(f"Error: {str(e)}", status=500)
    
def trigger_validation(data_contract_id, parquet_file_storage_details, data_product_id):
    """
    Validate a DataContract using the `datacontract` Python library and save results to DB.
    """
    try:
        # Fetch YAML content from MinIO
        data_contract = DataContractModel.objects.get(id=data_contract_id)
        data_product = DataProductModel.objects.get(id=data_product_id) if data_product_id else None
        object_name = f"{data_contract.name}/{data_contract.name}.yaml"
        object = client.get_object(DATA_CONTRACTS_BUCKET_NAME, object_name)
        # Read the content from the object
        try:
            object_data = object.read()
        finally:
            object.close()
            object.release_conn()
        data_contract_dict = yaml.safe_load(object_data)
        # Dynamically update the servers field with the provided location and filepath
        updated_servers = data_contract_dict['servers'][0].copy()  # Base server config
        updated_servers.update({
            'location': parquet_file_storage_details["location"],
            'filepath': parquet_file_storage_details["filepath"],
        })
        data_contract_dict['servers'] = [updated_servers]
        # Create a temporary file and write YAML content to it
        with tempfile.NamedTemporaryFile(mode='w', delete=False, suffix=".yaml") as temp_yaml_file:
            yaml.safe_dump(data_contract_dict, temp_yaml_file)
            temp_yaml_file.flush()
            temp_file_path = temp_yaml_file.name
        try:
            # Run Validation using DataContract Python library
            data_contract_cli = DataContractCLI(data_contract_file=temp_file_path)
            run = data_contract_cli.test()
            # Format checks results
            checks_results = [
                {
                    "type": check.type,
                    "name": check.name,
                    "result": check.result.value,
                    "reason": check.reason if hasattr(check, 'reason') else None,
                    "details": {
                        "model": check.model if hasattr(check, 'model') else None,
                        "field": check.field if hasattr(check, 'field') else None,
                        "diagnostics": check.diagnostics if hasattr(check, 'diagnostics') else None,
                    }
                }
                for check in run.checks
            ]
            # Format logs 
            logs = [
                {
                    "level": log.level,
                    "message": log.message,
                    "timestamp": log.timestamp.isoformat()
                }
                for log in run.logs
            ]
            # Prepare details JSON
            details = {
                "server": run.server,
                "logs":logs
            }
            validation_result = {
                "id": str(run.runId),
                "data_contract": data_contract,
                "data_product": data_product,
                "data_contract_version": run.dataContractVersion,
                "timestamp_start": run.timestampStart,
                "timestamp_end": run.timestampEnd,
                "result": run.result.value,
                "checks": checks_results,
                "details": details,
            }

            # Save validation result to database
            ValidationResult.objects.create(**validation_result)

            # Notify consumers on validation failure
            if run.result.value == "failed":
                notification_service = NotificationService()
                #Fetch users with consumer role (includes owner and editor due to composite roles)
                user_roles = list_users_with_roles_on_data_product(data_product_id)
                notifiedUserIds = set()
                for user in user_roles:
                    if any(role in ["owner", "editor", "consumer"] for role in user.get("permissions", [])):
                        notifiedUserIds.add(user["user_id"])
                data_contract_owner_id = next((member.get('userID') for member in data_contract.team if member.get('role') == 'owner'), None)
                if data_contract_owner_id:
                    notifiedUserIds.add(data_contract_owner_id)  # Add data contract owner to notification list
                failure_reasons = [
                    f"{check['name']}: {check['reason'] or 'No reason provided'}"
                    for check in checks_results if check["result"] == "failed"
                ]  
                failure_message = (
                    "\n".join(failure_reasons) 
                    if failure_reasons else "Validation failed without specific reasons."
                )
                formatted_message = (
                    f"DATA PRODUCT '{data_product.name}' (ID: {data_product_id}) failed validation.\n\n"
                    f"❌ FAILURE REASONS: \n{failure_message}\n\n"
                    f"🕒 VALIDATED ON:  {run.timestampEnd.strftime('%B %d, %Y at %H:%M UTC')}"
                )
                # Send notification
                for user_id in notifiedUserIds:
                    try:
                        notification_service.notify_user_sync(
                            user_id=user_id,
                            message=formatted_message,
                            title="Data Contract Validation Failure",
                            notification_type="VALIDATION_FAILURE"
                        )
                    except Exception as e:
                        logger.error(f"Failed to send notification to user {user_id}: {str(e)}")

            return validation_result
        finally:
            if os.path.exists(temp_file_path):
                os.remove(temp_file_path)
    except DataContractModel.DoesNotExist:
        return {"error": "Data contract not found"}
    except Exception as e:
        return {"error": f"Unexpected error: {str(e)}"}

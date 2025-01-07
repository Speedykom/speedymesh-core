from uuid import UUID
from access_request.models import AccessRequest
from core.settings import EMAIL_HOST_USER
from django.core.mail import send_mail
from utils.yaml_generator import DataProductYamlGenerator
from utils.keycloak_auth import get_current_user_name
from urllib.parse import unquote
from rest_framework.viewsets import ViewSet
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.decorators import action
from rest_framework.views import APIView
from rest_framework import status
import re
from minio.error import S3Error
from django.utils import timezone
from utils.minio import client
from .models import DataProduct
from .serializers import DataProductSerializer
from datetime import date
from django.core.exceptions import ImproperlyConfigured
import requests
import logging
from socket import error as socket_error
from utils.keycloak_auth import get_current_user, get_keycloak_admin, get_team_admins, list_data_products_permissions,  list_users_with_roles_on_data_product
from django.core.paginator import Paginator, EmptyPage, PageNotAnInteger
from utils.keycloak_auth import retrieve_current_user_id
from ruamel.yaml import YAML
from yaml.parser import ParserError
from yaml.scanner import ScannerError
import os
import io
from tag.models import Tag
from django.http import JsonResponse
import pandas as pd
from io import BytesIO
from django.core.exceptions import ObjectDoesNotExist
import json
import pandas as pd
import yaml
import pyarrow.parquet as pq
from utils.decorators import team_org_membership_required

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
    def __init__(self):
     self.permitted_characters_regex = re.compile(r'^[^\s!@#$%^&*()+=[\]{}\\|;:\'",<>/?]*$')

    @team_org_membership_required 
    def list(self, request):
        """List all DataProducts"""
        current_user = get_current_user(request)
        page_number = request.GET.get("page", 1)
        listing_filter = request.GET.get("filter", "all")
        search_query = request.GET.get("search", "").lower()
        authorized_data_products = list_data_products_permissions(current_user)
        authorized_ids = [dataproduct["id"] for dataproduct in authorized_data_products]
        if listing_filter == "all":
            # Include public and authorized "teamonly" DataProducts
            data_products = DataProduct.objects.filter(
                access_type="public"
            ) | DataProduct.objects.filter(id__in=authorized_ids)

        elif listing_filter == "private":
            # Include only private DataProducts owned by the user
            data_products = DataProduct.objects.filter(
                access_type="private", owner_id=current_user["id"]
            )

        elif listing_filter == "teamonly":
            data_products = DataProduct.objects.filter(
                access_type="teamonly", id__in=authorized_ids
        )

        elif listing_filter == "public":
            data_products = DataProduct.objects.filter(access_type="public")

        else:
            data_products = DataProduct.objects.filter(id__in=authorized_ids)

        if search_query:
            data_products = data_products.filter(name__icontains=search_query)

        paginator = Paginator(data_products.distinct(), 6)
        try:
            paginated_data_products = paginator.page(page_number)
        except PageNotAnInteger:
            paginated_data_products = paginator.page(1)  # fall back to the first page
        except EmptyPage:
            paginated_data_products = paginator.page(paginator.num_pages)

        serializer = DataProductSerializer(paginated_data_products, many=True)
        response_data = {
            "resources": serializer.data,
            "page": paginated_data_products.number,
            "total_pages": paginator.num_pages,
            "has_next": paginated_data_products.has_next(),
            "has_previous": paginated_data_products.has_previous(),
        }
        return Response(response_data, status=status.HTTP_200_OK)

    @team_org_membership_required 
    def get(self, request, pk=None):
        """Retrieve a specific DataProduct by ID"""
        try:
            current_user = get_current_user(request)
            keycloak_admin = get_keycloak_admin()

            # Fetch DataProduct
            try:
                data_product = DataProduct.objects.get(id=pk)
            except DataProduct.DoesNotExist:
                return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)

            serializer = DataProductSerializer(data_product)

            # Retrieve team, roles, and organization from Keycloak
            try:
                user_groups = keycloak_admin.get_user_groups(current_user["id"])
                if user_groups is None:
                    return Response({"message": "User has no associated groups."}, status=status.HTTP_404_NOT_FOUND)
                organization = next(
                    (group['path'].split("/")[1] for group in user_groups if 'parentGroup' not in group or group['parentGroup'] == "/"),
                    None
                )
                if organization is None:
                    return Response({"message": "Organization not found."}, status=status.HTTP_404_NOT_FOUND)

            except Exception as e:
                return Response({"error": f"Failed to fetch user details from Keycloak: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            # Access control logic
            if data_product.access_type == "public":
                # Public DataProduct - Accessible to everyone (Edit and Delete actions only accessible to owner)
                return Response(serializer.data, status=status.HTTP_200_OK)

            elif data_product.access_type == "private":
                # Private DataProduct - Accessible only to the owner
                if str(data_product.owner_id) == str(current_user["id"]):
                    return Response(serializer.data, status=status.HTTP_200_OK)
                else:
                    return Response({"message": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)

            elif data_product.access_type == "teamonly":
                # Team-only DataProduct - Accessible to the team and roles
                if not (str(data_product.team_id) in current_user["teams"]):
                    # Check for specific roles (viewer/editor)
                    has_viewer_role = f"{data_product.id}_viewer" in current_user["roles"]
                    has_editor_role = f"{data_product.id}_editor" in current_user["roles"]
                    if not (has_viewer_role or has_editor_role):
                        return Response({"message": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)
                return Response(serializer.data, status=status.HTTP_200_OK)

            else:
                # Unknown access type
                return Response({"message": "Invalid access type for DataProduct"}, status=status.HTTP_400_BAD_REQUEST)

        except Exception as e:
            return Response({"error": f"Unexpected error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


    @team_org_membership_required 
    def create(self, request):
        current_user = get_current_user(request)
        bucket_name = os.getenv("DATA_PRODUCTS_BUCKET")
        """Create a new DataProduct (or a new version if it exists)"""
        name = request.data.get('name', '')
        if not self.permitted_characters_regex.match(name):
            return Response(
                {"message": "DataProduct name contains invalid characters."},
                status=status.HTTP_400_BAD_REQUEST
            )
        serializer = DataProductSerializer(data=request.data)

        if DataProduct.objects.filter(name=request.data.get('name')).exists():
            return Response({"message": f"DataProduct '{request.data.get('name')}' already exists."}, status=status.HTTP_400_BAD_REQUEST)

        if serializer.is_valid():
            try:
                # Ensure bucket exists
                if not client.bucket_exists(bucket_name):
                    client.make_bucket(bucket_name)
            except S3Error as e:
                return Response({"error": f"MinIO error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            # Retrieve user information from Keycloak
            owner_id = current_user["id"]
            keycloak_admin = get_keycloak_admin()

            try:
                # Get owner details
                owner_info = keycloak_admin.get_user(owner_id)
                owner_name = owner_info.get('username')
                if owner_name is None:
                    return Response({"error": "Owner username not found in Keycloak"}, status=status.HTTP_404_NOT_FOUND)

                # Get team and organization information
                user_groups = keycloak_admin.get_user_groups(owner_id)
                if user_groups is None:
                    return Response({"message": "User has no associated groups."}, status=status.HTTP_404_NOT_FOUND)
                team_name = request.data.get("team", "")
                team_id = request.data.get("team_id", "")

                # Validate if the current user is member of team_id 
                if not (team_id in current_user["teams"]):
                    return Response({"message": "User not member of the specified team."}, status=status.HTTP_400_BAD_REQUEST)

                organization = next(
                    (group['path'].split("/")[1] for group in user_groups if 'parentGroup' not in group or group['parentGroup'] == "/"),
                    None
                )
                if organization is None:
                    return Response({"message": "Organization not found."}, status=status.HTTP_404_NOT_FOUND)

            except Exception as e:
                return Response({"error": f"Failed to fetch user details from Keycloak: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            # Handle tags
            tags_data = request.data.get('tags', [])
            tag_objects = []
            for tag_id in tags_data:
                try:
                    # Fetch existing tag by UUID
                    tag = Tag.objects.get(id=tag_id)  
                    tag_objects.append(tag)
                except Tag.DoesNotExist:
                    return Response(
                        {"tags": [f"Tag with ID '{tag_id}' does not exist."]},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

            # Save DataProduct
            data_product = serializer.save(
                creation_date=date.today(),
                last_update=date.today(),
                owner_id = owner_id,
                team=team_name,
                team_id=team_id,
                organization=organization,
            )

            # Associate tags
            data_product.tags.set(tag_objects)

            # Generate and upload YAML to MinIO
            yaml_generator = DataProductYamlGenerator()
            yaml_string = yaml_generator.generateDataProductYaml(data_product, owner_name=owner_name)

            yaml_content = yaml_string.encode('utf-8')
            yaml_file = io.BytesIO(yaml_content)
            length = len(yaml_content)
            object_name = f"{owner_id}/{data_product.name}/{data_product.name}.yaml"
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

            dp_viewer_role = {
                "name": f"{data_product.id}_viewer",
                "description": f"With this role, the user can view the data product: {data_product.name}"
            }
            dp_editor_role = {
                "name": f"{data_product.id}_editor",
                "description": f"With this role, the user can edit the data product: {data_product.name}"
            }

            dp_viewer_role = keycloak_admin.create_realm_role(dp_viewer_role)
            dp_editor_role = keycloak_admin.create_realm_role(dp_editor_role)

            dp_viewer_role = keycloak_admin.get_realm_role(dp_viewer_role)
            dp_editor_role = keycloak_admin.get_realm_role(dp_editor_role)
            # Assigning realm roles :
            

            # if the access type is public or teamonly roles are granted to the team
            if data_product.access_type == "teamonly" or data_product.access_type == "public":
                keycloak_admin.assign_group_realm_roles(team_id, [dp_viewer_role])

                team_admins = get_team_admins(team_id)
                for team_admin in team_admins:
                    keycloak_admin.assign_realm_roles(team_admin['id'], [dp_editor_role])
            # Assign the editor role to the current user (owner of the data product)
            # The owner will always have the edit role
            keycloak_admin.assign_realm_roles(current_user["id"], [dp_editor_role])
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        else:
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    @team_org_membership_required 
    def update(self, request, pk=None):
        """Update an existing DataProduct"""
        try:
            data_product = DataProduct.objects.get(id=pk)
        except DataProduct.DoesNotExist:
            return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)
        team = data_product.team
        current_user = get_current_user(request)
        keycloak_admin = get_keycloak_admin()
        team_name = keycloak_admin.get_group(team)["name"]
        if str(current_user["id"]) != str(data_product.owner_id):
            if  not ((str(data_product.team_id) in current_user["teams"]) and ("team_admin" in current_user["roles"])):
                has_editor_role = f"{data_product.id}_editor" in current_user["roles"]
                if not has_editor_role:
                    return Response({"message": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)


        serializer = DataProductSerializer(data_product, data=request.data, partial=True)
        if serializer.is_valid():
            serializer.save(
                last_update=date.today(),
            )
            return Response(serializer.data, status=status.HTTP_200_OK)
        else:
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    @team_org_membership_required 
    def destroy(self, request, pk=None):
        """Delete a DataProduct and all its versions from MinIO"""
        current_user = get_current_user(request)

        try:
            data_product = DataProduct.objects.get(id=pk)
            bucket_name = 'data-products'
            object_name = data_product.name

            if str(current_user["id"]) != str(data_product.owner_id):
                if  not ((str(data_product.team_id) in current_user["teams"]) and ("team_admin" in current_user["roles"])):
                    return Response({"message": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)
            # Delete all versions from MinIO
            try:
                versions = client.list_objects(bucket_name, prefix=object_name, include_version=True)
                for version in versions:
                    client.remove_object(bucket_name, object_name, version_id=version.version_id)
                keycloak_admin = get_keycloak_admin()
                keycloak_admin.delete_realm_role(f"{data_product.id}_viewer")
                keycloak_admin.delete_realm_role(f"{data_product.id}_editor")
            except S3Error as e:
                return Response({"error": f"Failed to delete versions: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            # Delete DataProduct from the DB
            data_product.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        except DataProduct.DoesNotExist:
            return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)

    @action(detail=True, methods=['put'], url_path='request-access')
    def request_access(self, request, pk=None):
        """
        Handle access request for a DataProduct.
        """
        try:
            data_product = DataProduct.objects.get(id=pk)
            data_product_name = data_product.name
            data_product_owner = get_keycloak_admin().get_user(data_product.owner_id)
            current_user = get_current_user(request)
            
            purpose = request.data.get('purpose', '').strip()
            selected_team = request.data.get('selected_team', '').strip()
            
            if (not purpose) or (not selected_team):
                return Response(
                    {"status": "Fail", "message": "purpose or selected team is required"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Check if the access request already exists
            if AccessRequest.objects.filter(
                requester=current_user["id"],
                resource=pk
            ).exists():
                return Response(
                    {"status": "Fail", "message": "Access request already exists."},
                    status=status.HTTP_400_BAD_REQUEST
                )
            else:
                self.save_access_request(pk, data_product.name, purpose, selected_team, current_user, data_product.team)
                self.send_access_request_email(data_product_name, data_product_owner, get_current_user_name(request))
        except DataProduct.DoesNotExist:
            return Response(
                {"status": "Fail", "message": f"DataProduct {data_product.name} not found "},
                status=status.HTTP_404_NOT_FOUND,
            )
        except (ImproperlyConfigured, socket_error) as e:
            return Response({"status": "Fail", "message": f"Email notification failed : {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        return Response({"message": "Access request sent successfully"}, status=status.HTTP_200_OK)

    def send_access_request_email(self, data_product_name, data_product_owner, username):
        subject = f"Access Request for {data_product_name}"
        message = f"User {username} has requested access to the data product {data_product_name}."
        html_message = f"""
            <html>
                <body>
                    <p>Dear <strong>{data_product_owner['firstName']}</strong> <strong>{data_product_owner['lastName']}</strong>,</p>
                    <p>User <strong>{username}</strong> has requested access to the data product <strong>{data_product_name}</strong>.</p>
                    <p>Please review the request and take the necessary actions.</p>
                    <p>Kind regards,</p>
                    <p>SpeedyMesh Team.</p>
                </body>
            </html>
            """
        send_mail(subject, message, EMAIL_HOST_USER, [data_product_owner['email']], html_message=html_message)

    def save_access_request(self, product_id, product_name, purpose, selected_team, current_user, product_team):
        access_request = AccessRequest.objects.create(
                requester=current_user["id"],
                resource=product_id,
                resource_team=product_team,
                resource_type="DATA_PRODUCT",
                status="Pending",
                resource_name=product_name,
                access_type="editing",
                purpose=purpose,
                team_name=selected_team 
            )
        access_request.save()

    def list_object_versions(self, request, object_name, pk=None):
        """
        List all versions of a specific Data Product YAML metadata representation in the MinIO bucket.
        The object name is passed directly as part of the URL.
        """
        #current_user = get_current_user(request)
        data_product = DataProduct.objects.get(id=pk)
            #if not (current_user["team"] == str(data_product.team_id)):
            #    has_viewer_role = f"{data_product.id}_viewer" in current_user["roles"]
            #    has_editor_role = f"{data_product.id}_editor" in current_user["roles"]
            #    has_permission = has_viewer_role or has_editor_role
            #    if not has_permission:
            #        return Response({"message": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)

        owner_id = str(data_product.owner_id)
        object_name = unquote(object_name)
        if not object_name.endswith('.yaml'):
            return Response(
        {"status": "error", "message": "Invalid object name. Must end with .yaml."},
        status=status.HTTP_400_BAD_REQUEST,
        )
        object_path = f"{owner_id}/{data_product.name}/{object_name}"
        bucket_name = os.getenv("DATA_PRODUCTS_BUCKET")
        try:
                versions = client.list_objects(
                    bucket_name,
                    prefix=object_path,
                    include_version=True
                )
                if not versions:
                    return Response(
                    {"status": "success", "versions": [], "message": "No versions found."},
                    status=status.HTTP_200_OK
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

    def transform_yaml_content(self, yaml_content):
        """
        transform YAML content to clean and normalize it before validation.
        """
        transformed_lines = []
        for line in yaml_content.splitlines():
            line = line.rstrip()
            line = line.replace("\t", "  ")
            if ":" in line and not line.strip().startswith("#"):
                key, sep, value = line.partition(":")
                if value.strip() and not (value.strip().startswith('"') or value.strip().startswith("'")):
                    value = value.strip()
                    if any(char in value for char in [":", "{", "}", "[", "]", ",", "&", "*", "#", "?"]):
                        value = f'"{value}"'
                    line = f"{key}{sep} {value}"
            if line.strip():
                transformed_lines.append(line)
        return "\n".join(transformed_lines)

    def validate_yaml(self, yaml_content):
            """
            transform and validate YAML content.
            """
            transformed_content = self.transform_yaml_content(yaml_content)
            yaml = YAML()
            yaml.preserve_quotes = True
            try:
                yaml_data = yaml.load(transformed_content)
                formatted_yaml_stream = io.StringIO()
                yaml.dump(yaml_data, formatted_yaml_stream)
                formatted_yaml = formatted_yaml_stream.getvalue()

                return {"fixed_yaml": formatted_yaml, "parsed_yaml": yaml_data}
            except Exception as e:
                return {"error": f"Validation failed: {str(e)}"}

    def get_object_version(self, request, object_name, version_id, pk=None):
        """
        Get the content of a specific version of a Data Product YAML metadata representation.
        """
        #current_user = get_current_user(request)
        data_product = DataProduct.objects.get(id=pk)
            #if not (current_user["team"] == str(data_product.team_id)):
            #    has_viewer_role = f"{data_product.id}_viewer" in current_user["roles"]
            #    has_editor_role = f"{data_product.id}_editor" in current_user["roles"]
            #    has_permission = has_viewer_role or has_editor_role
            #    if not has_permission:
            #        return Response({"message": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)

        owner_id = str(data_product.owner_id)
        object_name = unquote(object_name)
        object_path = f"{owner_id}/{data_product.name}/{object_name}"

        bucket_name = os.getenv("DATA_PRODUCTS_BUCKET")
        if not version_id:
            return Response(
            {"status": "error", "message": "Version ID is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )
        try:
            # Fetch the YAML content for the given version_id
            # obj = client.get_object(bucket_name, f"{object_name}/{version_id}")
            obj = client.get_object(bucket_name, object_path, version_id=version_id)
            yaml_content = obj.data.decode('utf-8')
            validation_result = self.validate_yaml(yaml_content)
            if "error" in validation_result:
                return Response(
                    {
                        "status": "error",
                        "message": "Invalid YAML content.",
                        "details": validation_result["error"],
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            return Response(
                {
                    "status": "success",
                    "yaml_content": validation_result["fixed_yaml"],
                    "parsed_yaml": validation_result["parsed_yaml"],
                },
                status=status.HTTP_200_OK,
            )
        except DataProduct.DoesNotExist:
            return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)
        except S3Error as e:
            return Response(
                {"status": "error", "message": f"Unable to fetch the YAML for {object_name} version {version_id}: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

class DataProductAssistantView(ViewSet):
    keycloak_scopes = {
        "POST": "data-product:add",
    }

    @action(detail=True, methods=['post'], url_path='query-model')
    def analyse_data(self, request, pk=None):
        try:
            data_product = DataProduct.objects.get(id=pk)
            bucket_name = os.getenv("DATA_PRODUCTS_BUCKET")
            minio_data = self.read_data_from_minio(str(data_product.owner_id), data_product.name)
            
            minio_content = {}
            for file_path in minio_data:
                file_obj = client.get_object(bucket_name, file_path)
                file_data = file_obj.read()
                file_buffer = BytesIO(file_data)
                extension = file_path.split('.')[-1].lower()
                
                type_file = extension if extension in ['parquet', 'csv', 'yaml', 'yml', 'txt', 'json'] else ' '
                
                key = f"{type_file}_data"
                                
                if extension == 'parquet':
                    minio_content[key] = self.read_parquet(file_buffer)
                # elif extension == 'csv':
                #     minio_content[key] = self.read_csv(file_buffer)
                elif extension in ['yaml', 'yml']:
                    minio_content[key] = self.read_yaml(file_buffer)
                # elif extension == 'txt':
                #     minio_content[key] = self.read_txt(file_buffer)
                # elif extension == 'json':
                #     minio_content[key] = self.read_json(file_buffer)
                else:
                    pass
                
        except ObjectDoesNotExist:
            return JsonResponse({"error": "Data product not found"}, status=404)
        except Exception as e:
            return JsonResponse({"error": f"Failed to read data: {str(e)}"}, status=500)
        question = request.data.get("question")
        if not question:
            return JsonResponse({"error": "No question provided"}, status=400)
        
        parquet_data = json.dumps(minio_content.get('parquet_data', {}))
        yaml_data = json.dumps(minio_content.get('yaml_data', {}))
        
        try:
            response = requests.post(
                "http://model_api:1111/query",
                json={"question": question, "parquet_data": parquet_data, "yaml_data": yaml_data},
                timeout=10
            )
            response.raise_for_status()
        except requests.exceptions.RequestException as e:
            return JsonResponse({"error": f"Failed to query model API: {str(e)}"}, status=500)

        try:
            model_response = response.json()
            return JsonResponse(model_response)
        except ValueError:
            return JsonResponse({"error": "Invalid response from model API"}, status=500)    

    def read_data_from_minio(self, user_id, dp_name):
        try:
            bucket_name = os.getenv("DATA_PRODUCTS_BUCKET")
            files = []
            extensions = ('.parquet', '.csv', '.yaml', '.yml', '.xlsx', '.xls', '.txt', '.json')
            objects = client.list_objects(
                bucket_name, 
                prefix=f"{user_id}/{dp_name}/",
            )
            for obj in objects:
                if not obj.object_name.endswith('/') and obj.object_name.lower().endswith(extensions):
                    files.append(obj.object_name)
            return files
        except S3Error as e:
            print(f"Error reading from MinIO: {e}")
            return None
    def read_parquet(self, file_obj):
        table = pq.read_table(file_obj)
        return table.to_pandas().to_dict()
    def read_csv(self, file_obj):
        df = pd.read_csv(file_obj)
        return df.to_dict()
    def read_yaml(self, file_obj):
        return yaml.safe_load(file_obj)
    def read_txt(self, file_obj):
        return file_obj.read().decode('utf-8')
    def read_json(self, file_obj):
        return json.load(file_obj)


# Endpoint for listing data products that the user have access_to
# This endpoint will be used at a later stage
# def list(self, request):
#         """List all DataProducts"""
#         current_user = get_current_user(request)
#         dps = list_data_products_permissions(current_user)
#         dataproduct_ids = [dataproduct["id"] for dataproduct in dps]
#         data_products = DataProduct.objects.filter(id__in=dataproduct_ids)
#         serializer = DataProductSerializer(data_products, many=True)
#         return Response(serializer.data, status=status.HTTP_200_OK)




class DataProductAccessViewSet(ViewSet):
    """
    ViewSet for managing DataProduct objects in DB.
    """

    def get_authorized_entities(self, request, pk=None):

        current_user = get_current_user(request)
        keycloak_admin = get_keycloak_admin()

        data_product = DataProduct.objects.get(id=pk)
        if data_product is None:
            return Response({"status": "bad request"}, status=status.HTTP_400_BAD_REQUEST)

        view_groups = keycloak_admin.get_realm_role_groups(f"{pk}_viewer", query=None, brief_representation=True)
        edit_groups = keycloak_admin.get_realm_role_groups(f"{pk}_editor", query=None, brief_representation=True)
        final_groups = lists_merge(view_groups, edit_groups)


        view_members = keycloak_admin.get_realm_role_members(f"{pk}_viewer", query=None)
        edit_members = keycloak_admin.get_realm_role_members(f"{pk}_editor", query=None)
        final_members = lists_merge(view_members, edit_members)


        return Response({"status": "success", "authorized": {
            "groups": final_groups,
            "members": final_members
            }
            }, status=status.HTTP_200_OK)



def lists_merge(view, edit):
    final_list = []
    for element in view:
        if element in edit:
            element["access_type"] = ["edit", "view"]
        else:
            element["access_type"] = ["view"]
        final_list.append(element)
    for element in edit:
        if element not in view:
            element["access_type"] = ["edit"]
            final_list.append(element)
    return final_list
 
class UsersAccessOnDataProductView(APIView):
    def get(self, request, pk=None):
        """
        Retrieve the list of users with acess rights on a specific DataProduct
        """
        try:

            # get the list of users with their Roles on the Data Product
            user_roles = list_users_with_roles_on_data_product(pk)

            return Response(user_roles, status=status.HTTP_200_OK)

        except Exception as e:
            return Response({"error": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

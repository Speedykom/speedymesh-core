from uuid import UUID
from access_request.models import AccessRequest
from utils.dag_cleanup import delete_druid_datasource, delete_superset_dataset
from core.settings import EMAIL_HOST_USER
from django.core.mail import send_mail
from utils.yaml_generator import DataProductYamlGenerator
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
from .models import DataProduct, ValidationResult
from .serializers import DataProductSerializer, ValidationResultSerializer
from datetime import date
import requests
import logging
from utils.keycloak_auth import get_current_user, get_keycloak_admin, get_team_admins, list_data_products_permissions,  list_users_with_roles_on_data_product
from django.core.paginator import Paginator, EmptyPage, PageNotAnInteger
from utils.keycloak_auth import assign_role_to_team, assign_role_to_user
from ruamel.yaml import YAML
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
from utils.notification_service import NotificationService

logger = logging.getLogger(__name__)

class AirflowInstance:
    url = os.getenv("AIRFLOW_API")
    username = os.getenv("AIRFLOW_USER")
    password = os.getenv("AIRFLOW_PASSWORD")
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
        self.notification_service = NotificationService()

    @team_org_membership_required
    def list(self, request):
        """List all DataProducts"""
        current_user = get_current_user(request)
        page_number = request.GET.get("page", 1)
        listing_filter = request.GET.get("filter", "all")
        tab_filter = request.GET.get("tab", "1")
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

        if tab_filter == "2":
            data_products = data_products.filter(owner_id=current_user["id"])
        elif tab_filter == "3":
            data_products = data_products.filter(team_id__in=current_user["teams"])

        if search_query:
            data_products = data_products.filter(name__icontains=search_query)

        data_products = data_products.order_by('-creation_date')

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
            if not (f"{pk}_viewer" in current_user["roles"]):
               return Response(
                {"message": "Unauthorized"},
                status=status.HTTP_401_UNAUTHORIZED
               )
            # Fetch DataProduct
            try:
                data_product = DataProduct.objects.get(id=pk)
            except DataProduct.DoesNotExist:
                return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)

            serializer = DataProductSerializer(data_product)
            return Response(serializer.data, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({"error": f"Unexpected error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


    @team_org_membership_required
    def create(self, request):
        current_user = get_current_user(request)
        bucket_name = os.getenv("DATA_PRODUCTS_BUCKET")
        name = request.data.get('name', '')
        if not self.permitted_characters_regex.match(name):
            return Response(
                {"message": "DataProduct name contains invalid characters."},
                status=status.HTTP_400_BAD_REQUEST
            )
        serializer = DataProductSerializer(data=request.data)

        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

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
                owner_name = f"{owner_info.get('firstName')} {owner_info.get('lastName')}"
                if not owner_name:
                    owner_name = 'Unknown User'
                # Get team and organization information
                user_groups = keycloak_admin.get_user_groups(owner_id)
                if user_groups is None:
                    return Response({"message": "User has no associated groups."}, status=status.HTTP_404_NOT_FOUND)
                team_name = request.data.get("team", "")
                team_id = request.data.get("team_id", "")
                access_type = request.data.get("access_type", "")

                # Validate if the current user is member of team_id
                if access_type != "private":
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
                owner_name = owner_name,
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
            # Defining OWNER role
            dp_owner_role = {
                "name": f"{data_product.id}_owner",
                "description": f"With this role, the user can have full access to : {data_product.name}"
            }
            keycloak_admin.create_realm_role(dp_owner_role)
            dp_owner_role = keycloak_admin.get_realm_role(dp_owner_role["name"])

            # Defining VIEWER role
            dp_viewer_role = {
                "name": f"{data_product.id}_viewer",
                "description": f"With this role, the user can view the data product: {data_product.name}"
            }
            keycloak_admin.create_realm_role(dp_viewer_role)
            dp_viewer_role = keycloak_admin.get_realm_role(dp_viewer_role["name"])

            # Defining EDITOR role
            dp_editor_role = {
                "name": f"{data_product.id}_editor",
                "description": f"With this role, the user can edit the data product: {data_product.name}"
            }
            keycloak_admin.create_realm_role(dp_editor_role)
            dp_editor_role = keycloak_admin.get_realm_role(dp_editor_role["name"])

            # Defining CONSUMER role
            dp_consumer_role = {
                "name": f"{data_product.id}_consumer",
                "description": f"With this role, the user can consume the data product: {data_product.name}"
            }
            keycloak_admin.create_realm_role(dp_consumer_role)
            dp_consumer_role = keycloak_admin.get_realm_role(dp_consumer_role["name"])


            # Defining the composite relationship between the role
            # owner is composed of: editor - consumer - viewer
            # editor is composed of: viewer - consumer
            # consumer is composed of : viewer
            keycloak_admin.add_composite_realm_roles_to_role(dp_owner_role["name"], [dp_editor_role, dp_consumer_role, dp_viewer_role])
            keycloak_admin.add_composite_realm_roles_to_role(dp_editor_role["name"], [dp_consumer_role, dp_viewer_role])
            keycloak_admin.add_composite_realm_roles_to_role(dp_consumer_role["name"], [dp_viewer_role])
            # Always assing the owner role to the current user
            assign_role_to_user(user_id= current_user["id"], role_name=dp_owner_role["name"])

            # Assing owner to admin
            team_admins = get_team_admins(team_id)
            if data_product.access_type == "public":
                for team_admin in team_admins:
                    assign_role_to_user(user_id=team_admin['id'], role_name=dp_owner_role["name"])
                    # Notify team admins
                    if team_admin['id'] != owner_id:  # To not notify owner twice
                        self.notification_service.notify_user_sync(
                            user_id=team_admin['id'],
                            message=f"New data product '{data_product.name}' has been created in your team by {owner_name}",
                            title="New Data Product",
                            notification_type="DataProductChanged"
                        )

                # Assing editor to the team
                assign_role_to_team(team_id=data_product.team_id, role_name=dp_editor_role["name"])
                # Assign the viewer role to all speedymesh users by adding
                # the viewer role as composing role of public_dataproducts role
                keycloak_admin.add_composite_realm_roles_to_role("public_dataproducts", [dp_viewer_role])

            elif data_product.access_type == "teamonly":
                if data_product.access_type != "private":
                    team_admins = get_team_admins(team_id)
                    for team_admin in team_admins:
                        assign_role_to_user(user_id=team_admin['id'], role_name=dp_owner_role["name"])
                        if team_admin['id'] != owner_id:
                            self.notification_service.notify_user_sync(
                                user_id=team_admin['id'],
                                message=f"New data product '{data_product.name}' has been created in your team by {owner_name}",
                                title="New Data Product",
                                notification_type="DataProductChanged"
                            )
                    assign_role_to_team(team_id=data_product.team_id, role_name=dp_editor_role["name"])

            # Notify owner
                if data_product.access_type == "public":
                    keycloak_admin.add_composite_realm_roles_to_role("public_dataproducts", [dp_viewer_role])


            self.notification_service.notify_user_sync(
                user_id=owner_id,
                message=f"You have successfully created the data product: {data_product.name}",
                title="Data Product Created",
                notification_type="SUCCESS"
            )

            return Response(serializer.data, status=status.HTTP_201_CREATED)
        else:
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    @team_org_membership_required
    def update(self, request, pk=None):
        """Update an existing DataProduct"""
        current_user = get_current_user(request)
        editor_role = f"{pk}_editor"
        owner_role = f"{pk}_owner"
        bucket_name = os.getenv("DATA_PRODUCTS_BUCKET")
        if not any(role in current_user["roles"] for role in [editor_role, owner_role]):
            return Response(
                {"message": "Unauthorized: You do not have permission to edit this DataProduct."},
                status=status.HTTP_401_UNAUTHORIZED
            )

        try:
            data_product = DataProduct.objects.get(id=pk)
        except DataProduct.DoesNotExist:
            return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)

        # If the data product is public, the user cannot edit it to become private or team only
        if data_product.access_type == "public" and request.data["access_type"] != "public":
            return Response({"error": "DataProduct is public, you cannot edit its access type"}, status=status.HTTP_400_BAD_REQUEST)

        serializer = DataProductSerializer(data_product, data=request.data, partial=True)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        try:
            updated_product = serializer.save(
                    last_update=date.today(),
                )
        except Exception as e:
            logging.error(f"Error updating data product: {str(e)}")
            return Response({"error": f"An error occurred during update: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        try:
            # Retrieve owner information from Keycloak
            keycloak_admin = get_keycloak_admin()
            owner_id = str(updated_product.owner_id)
            owner_info = keycloak_admin.get_user(owner_id)
            owner_name = f"{owner_info.get('firstName', '')} {owner_info.get('lastName', '')}"
            if not owner_name.strip():
                owner_name = 'Unknown User'
        except Exception as e:
            logging.error(f"Failed to get owner info: {str(e)}")
            owner_name = 'Unknown User'

        # Generate and upload new YAML version to MinIO
        try:

            if not client.bucket_exists(bucket_name):
                client.make_bucket(bucket_name)

            yaml_generator = DataProductYamlGenerator()
            owner_name = f"{current_user.get('firstName', '')} {current_user.get('lastName', '')}"

            yaml_string = yaml_generator.generateDataProductYaml(updated_product, owner_name=owner_name)

            yaml_content = yaml_string.encode('utf-8')
            yaml_file = io.BytesIO(yaml_content)
            length = len(yaml_content)
            object_name = f"{updated_product.owner_id}/{updated_product.name}/{updated_product.name}.yaml"
            yaml_file.seek(0)

            client.put_object(
                bucket_name=bucket_name,
                object_name=object_name,
                data=yaml_file,
                length=length,
                content_type="application/x-yaml",
                metadata={"uploaded": f"{timezone.now()}"}
            )

            logging.info(f"Successfully uploaded updated YAML to MinIO for {updated_product.name}")

        except (S3Error, Exception) as e:
                error_type = "S3Error" if isinstance(e, S3Error) else "Error"
                logging.error(f"Failed to upload YAML to MinIO ({error_type}): {str(e)}")

        return Response(serializer.data, status=status.HTTP_200_OK)

    @team_org_membership_required
    def destroy(self, request, pk=None):
        """Delete a DataProduct and all its versions from MinIO with role-based access control"""
        """Delete related Airflow DAG, Druid Datasource and Superset dataset """
        current_user = get_current_user(request)

        try:
            data_product = DataProduct.objects.get(id=pk)
        except DataProduct.DoesNotExist:
            return Response({"error": "DataProduct not found"}, status=status.HTTP_404_NOT_FOUND)

        try:
            # 1. Delete Superset dataset and related elements
            try:
                if not delete_superset_dataset(data_product.name):
                    return Response({"error": "Failed to delete Superset dataset"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
            except Exception as e:
                logger.error(f"Error deleting Superset dataset: {str(e)}")
                return Response({"error": "Error occurred while deleting Superset dataset"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            # 2. Delete Druid datasource
            try:
                if not delete_druid_datasource(data_product.name):
                    return Response({"error": "Failed to delete Druid datasource"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
            except Exception as e:
                logger.error(f"Error deleting Druid datasource: {str(e)}")
                return Response({"error": "Error occurred while deleting Druid datasource"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            dag_id = data_product.name

            # 3. Delete Airflow DAG metadata
            try:
                airflow_api_url = f"{AirflowInstance.url}/dags/{dag_id}"
                response = requests.delete(
                    airflow_api_url,
                    auth=(AirflowInstance.username, AirflowInstance.password),
                )
                if response.status_code not in [200, 204, 404]:
                    logger.error(f"Failed to delete Airflow DAG metadata: {response.text}")
                    return Response({"error": "Failed to delete Airflow DAG metadata"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
            except Exception as e:
                logger.error(f"Error deleting Airflow DAG metadata: {str(e)}")
                return Response({"error": "Error occurred while deleting Airflow DAG metadata"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            # 4. Delete Airflow DAG file via Factory endpoint
            try:
                airflow_factory_url = AirflowInstance.url.removesuffix("/api/v1") + "/factory"
                factory_response = requests.delete(
                    airflow_factory_url,
                    params={"dag_id": dag_id},
                    auth=(AirflowInstance.username, AirflowInstance.password),
                )
                if factory_response.status_code not in [200, 404]:
                    logger.error(f"Failed to delete Airflow DAG file: {factory_response.text}")
                    return Response({"error": "Failed to delete Airflow DAG file"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
            except Exception as e:
                logger.error(f"Error deleting Airflow DAG file: {str(e)}")
                return Response({"error": "Error occurred while deleting Airflow DAG file"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            # 5. Delete all versions from MinIO
            bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
            owner_id = current_user["id"]
            base_path = f"{owner_id}/{data_product.name}/"
            try:
                objects = client.list_objects(
                    bucket_name,
                    prefix=base_path,
                    recursive=True,
                    include_version=True
                )
                for obj in objects:
                    client.remove_object(bucket_name, obj.object_name, version_id=obj.version_id)
            except S3Error as e:
                logger.error(f"MinIO deletion error: {str(e)}")
                return Response({"error": f"Failed to delete MinIO objects: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
            except Exception as e:
                logger.error(f"Error during MinIO deletion: {str(e)}")
                return Response({"error": f"Error deleting MinIO objects: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            # 6. Delete Keycloak roles (if applicable, uncomment and adjust)
            # try:
            #     keycloak_admin = get_keycloak_admin()
            #     keycloak_admin.delete_realm_role(f"{data_product.id}_owner")
            #     keycloak_admin.delete_realm_role(f"{data_product.id}_consumer")
            #     keycloak_admin.delete_realm_role(f"{data_product.id}_editor")
            #     keycloak_admin.delete_realm_role(f"{data_product.id}_viewer")
            # except Exception as e:
            #     logger.error(f"Error deleting Keycloak roles: {str(e)}")
            #     return Response({"error": "Failed to delete Keycloak roles"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            # 7. Delete the DataProduct from the database
            data_product.delete()

            # Notify team admins (non-blocking)
            try:
                team_admins = get_team_admins(data_product.team_id)
                for admin in team_admins:
                    self.notification_service.notify_user_sync(
                        user_id=admin['id'],
                        message=f"Data product '{data_product.name}' has been deleted.",
                        title="Data Product Update",
                        notification_type="DataProductChanged"
                    )
            except Exception as e:
                logger.error(f"Error notifying team admins: {str(e)}")

            return Response(status=status.HTTP_204_NO_CONTENT)

        except Exception as e:
            logger.error(f"Unexpected error during deletion process: {str(e)}", exc_info=True)
            return Response({"error": f"Unexpected error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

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

        parquet_data = json.dumps(minio_content.get('parquet_data', {}), default=str)
        # yaml_data = json.dumps(minio_content.get('yaml_data', {}))

        try:
            if request.data.get("suggestion"):
                response = requests.post(
                    "http://model_api:1111/query",
                    json={"parquet_data": parquet_data, "data_type": request.data.get("dataType"), "suggestion": request.data.get("suggestion"), "product_name": data_product.name},
                    timeout=60
                )
            else :
                response = requests.post(
                    "http://model_api:1111/query",
                    json={"question": question, "parquet_data": parquet_data, "data_type": request.data.get("dataType"), "product_name": data_product.name},
                    timeout=60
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
        df = table.to_pandas()
        df = df.replace({pd.NaT: None})
        return df.to_dict()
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

class ValidationResultView(APIView):
    def get(self, request):
        data_product_id = request.query_params.get('data_product_id')
        data_contract_id = request.query_params.get('data_contract_id')
        if not data_product_id or not data_contract_id:
            return Response({"error": "data_product_id and data_contract_id are required"}, status=status.HTTP_400_BAD_REQUEST)

        try:
            # Fetch the latest ValidationResult for the data product, ordered by timestamp_end
            latest_result = ValidationResult.objects.filter(data_product_id=data_product_id).order_by('-timestamp_end').first()

            if not latest_result:
                return Response({"error": "No validation results found"}, status=status.HTTP_404_NOT_FOUND)

            result_data = ValidationResultSerializer(latest_result).data

            return Response(result_data, status=status.HTTP_200_OK)

        except Exception as e:
            logging.error(f"Error fetching validation result: {str(e)}")
            return Response({"error": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


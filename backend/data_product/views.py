import io
import json
import logging
import os
import re
import secrets
from datetime import date, timedelta
from uuid import UUID
from access_request.models import AccessRequest
from utils.dag_cleanup import delete_druid_datasource, delete_superset_dataset
from core.settings import EMAIL_HOST_USER
from django.core.mail import send_mail
from utils.yaml_generator import DataProductYamlGenerator
from utils.hop_pipeline_generator import generate_hop_pipeline, validate_transforms, generate_lightweight_hop_pipeline
from urllib.parse import unquote

import pandas as pd
import pyarrow.parquet as pq
import requests
from ruamel.yaml import YAML

from django.core.exceptions import ObjectDoesNotExist
from django.core.mail import send_mail
from django.core.paginator import Paginator, EmptyPage, PageNotAnInteger
from django.http import JsonResponse, HttpResponse, Http404
from django.utils import timezone
from django.utils.timezone import now

from rest_framework import status
from rest_framework.decorators import action, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.viewsets import ViewSet
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.decorators import action
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
import re
from minio.error import S3Error
from drf_yasg.utils import swagger_auto_schema
from drf_yasg import openapi
from utils.minio import client
from .models import DataProduct, ValidationResult, Tag
from .serializers import DataProductSerializer, ValidationResultSerializer, LightweightDataProductSerializer
from .tasks import trigger_keycloak_role_setup
from datetime import date
import requests
import logging
import json
from utils.keycloak_auth import get_current_user, get_keycloak_admin, get_team_admins, list_data_products_permissions, list_users_with_roles_on_data_product
from django.core.paginator import Paginator, EmptyPage, PageNotAnInteger
from utils.keycloak_auth import assign_role_to_team, assign_role_to_user
from ruamel.yaml import YAML
import os
import io
from supersets.views import SupersetAPI
# AirflowInstance is defined directly in this file
from utils.notification_service import NotificationService

logger = logging.getLogger(__name__)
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
from utils.decorators import team_org_membership_required

from core.settings import EMAIL_HOST_USER

from access_request.models import AccessRequest
from tag.models import Tag

from .models import DataProduct, ValidationResult, AccessToken, ExposedDataProduct
from .serializers import (
    DataProductSerializer,
    ValidationResultSerializer,
    AccessTokenSerializer,
    ExposedDataProductSerializer,
    FileMetadataSerializer,
)
from .tasks import trigger_keycloak_role_setup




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

    @swagger_auto_schema(
        operation_summary="List all data products",
        tags=["Data Products"],
        responses={200: DataProductSerializer(many=True)}
    )
    @team_org_membership_required
    def list(self, request):
        """List all DataProducts"""
        current_user = get_current_user(request)
        page_number = request.GET.get("page", 1)
        listing_filter = request.GET.get("filter", "all")
        tab_filter = request.GET.get("tab", "1")
        search_query = request.GET.get("search", "").lower()
        tags_param = request.GET.get("tags", "")
        tags = tags_param.split(",") if tags_param else []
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
        if len(tags) > 0:
            for tag_id in tags:
                data_products = data_products.filter(tags__id=tag_id)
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

    @swagger_auto_schema(
            operation_summary="Retrieve a specific data product",
            operation_description="Get detailed information about a data product by its ID.",
            tags=["Data Products"],
            responses={
                200: DataProductSerializer,
                404: "Data Product not found"
            },
            manual_parameters=[
                openapi.Parameter(
                    'id',
                    openapi.IN_PATH,
                    description="ID of the data product to retrieve",
                    type=openapi.TYPE_STRING,
                    required=True,
                )
            ],
            security=[{"Bearer": []}],
        )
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
    def check_name(self, request):
        """
        Check if a data product name is available
        """
        name = request.query_params.get('name', '').strip()
        if not name:
            return Response(
                {"message": "Name parameter is required"},
                status=status.HTTP_400_BAD_REQUEST
            )
        if not self.permitted_characters_regex.match(name):
            return Response(
                {
                    "valid": False,
                    "exists": None,
                    "message": "Name contains invalid characters"
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        name_exists = DataProduct.objects.filter(name__iexact=name).exists()
        return Response(
            {
                "valid": True,
                "exists": name_exists,
                "message": "Name already taken" if name_exists else "Name is available"
            },
            status=status.HTTP_200_OK
        )

   
    @team_org_membership_required
    @swagger_auto_schema(
        operation_summary="Create a lightweight data product",
        tags=["Data Products"],
        request_body=LightweightDataProductSerializer,
        responses={201: DataProductSerializer()}
    )
    @action(detail=False, methods=["post"], url_path="create-lightweight")
    @team_org_membership_required
    def create_lightweight(self, request):
        """Create a lightweight data product with minimal required fields"""
        print("\n\n===== ENTERING create_lightweight method =====")
        print(f"Request data: {request.data}")
        try:
            print("Getting current user...")
            current_user = get_current_user(request)
            print(f"Current user: {current_user}")
            
            print("Setting owner information and lightweight flag...")
            request.data["owner_id"] = current_user["id"]
            request.data["is_lightweight"] = True
            
            # Extract data contract information
            print("Extracting data contract information...")
            data_contract_data = request.data.get("data_contract", {})
            print(f"Data contract data: {data_contract_data}")
            
            # Validate and create the data product
            print("Validating data with LightweightDataProductSerializer...")
            serializer = LightweightDataProductSerializer(data=request.data)
            if serializer.is_valid():
                print("Serializer is valid, saving data product...")
                data_product = serializer.save()
                print(f"Data product created with ID: {data_product.id}")
                
                # Create a lightweight pipeline using the data contract
                print("Creating lightweight pipeline...")
                # Convert UUID to string before slicing
                pipeline_name = f"lightweight_{data_product.name}_{str(data_product.id)[:8]}"
                print(f"Pipeline name: {pipeline_name}")
                input_paths = request.data.get("input_paths", {})
                print(f"Input paths: {input_paths}")
                
                # Generate the lightweight pipeline
                print("Generating lightweight Hop pipeline...")
                pipeline_response = generate_lightweight_hop_pipeline(
                    current_user["id"],
                    pipeline_name,
                    data_contract_data,
                    input_paths
                )
                print(f"Pipeline response status: {pipeline_response.status_code}")
                
                # Check if pipeline creation was successful
                if pipeline_response.status_code != status.HTTP_200_OK:
                    # If pipeline creation failed, return the error
                    print(f"Pipeline creation failed with status {pipeline_response.status_code}")
                    # Don't try to access response.content directly as it may be a TemplateResponse
                    # that hasn't been rendered yet
                    try:
                        # For JsonResponse or HttpResponse
                        if hasattr(pipeline_response, 'data'):
                            print(f"Pipeline response data: {pipeline_response.data}")
                        # For TemplateResponse, force rendering first
                        elif hasattr(pipeline_response, 'render'):
                            pipeline_response.render()
                            print(f"Pipeline response content: {pipeline_response.content}")
                    except Exception as e:
                        print(f"Could not log response content: {str(e)}")
                    return pipeline_response
                
                # Update the data product with the pipeline information
                print("Updating data product with pipeline information...")
                data_product.data_pipeline = pipeline_name
                data_product.save()
                print("Data product updated with pipeline information")
                
                # Trigger Airflow DAG for lightweight product
                print("Triggering Airflow DAG for lightweight product...")
                success, message = self._trigger_lightweight_dag(data_product.id)
                print(f"DAG trigger result: success={success}, message={message}")
                
                # Return the created data product
                print("Preparing response data...")
                response_data = {"status": "success", "data_product": DataProductSerializer(data_product).data}
                if not success:
                    print(f"Warning: {message}")
                    response_data["warning"] = f"Product created but pipeline may not have started: {message}"
                else:
                    # Add Superset redirect URL for dashboard creation
                    print("Adding Superset redirect URL...")
                    superset_base_url = os.getenv("SUPERSET_BASE_URL")
                    if superset_base_url:
                        # Remove /api/v1 if present in the URL
                        superset_root_url = re.sub(r"/api/v\d+$", "", superset_base_url)
                        response_data["superset_url"] = f"{superset_root_url}/chart/add"
                        print(f"Superset URL: {response_data['superset_url']}")
                
                print("Returning successful response...")
                print(f"Response data: {response_data}")
                return Response(response_data, status=status.HTTP_201_CREATED)
            else:
                print("Serializer validation failed")
                print(f"Serializer errors: {serializer.errors}")
                return Response(
                    {"status": "error", "errors": serializer.errors},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        except Exception as e:
            print(f"Exception occurred: {str(e)}")
            print(f"Exception type: {type(e)}")
            import traceback
            print(f"Traceback: {traceback.format_exc()}")
            logger.error(f"Error creating lightweight data product: {str(e)}")
            return Response(
                {"status": "error", "message": str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
    
    def _trigger_lightweight_dag(self, data_product_id):
        """Trigger Airflow DAG for lightweight data product processing"""
        try:
            # Get the data product
            try:
                data_product = DataProduct.objects.get(id=data_product_id)
            except DataProduct.DoesNotExist:
                logger.error(f"Data product {data_product_id} not found")
                return False, "Data product not found"
            
            # Prepare DAG parameters
            dag_id = "lightweight_data_product_processing"
            conf = {
                "data_product_id": str(data_product_id),
                "is_lightweight": True,
                "pipeline_name": data_product.data_pipeline,
                "output_name": f"lightweight_{data_product.name}_output"
            }
            
            # Trigger DAG
            airflow_url = AirflowInstance.url
            auth = (AirflowInstance.username, AirflowInstance.password)
            endpoint = f"{airflow_url}/api/v1/dags/{dag_id}/dagRuns"
            
            payload = {
                "conf": conf,
                "note": f"Triggered for lightweight data product {data_product_id}"
            }
            
            # Add retry logic for robustness
            max_retries = 3
            retry_count = 0
            
            while retry_count < max_retries:
                try:
                    response = requests.post(endpoint, json=payload, auth=auth, timeout=10)
                    
                    if response.status_code == 200:
                        # Success - update data product with DAG run information
                        dag_run_data = response.json()
                        dag_run_id = dag_run_data.get("dag_run_id", "")
                        
                        # Update data product with DAG run ID
                        if not data_product.metadata:
                            data_product.metadata = {}
                        
                        if isinstance(data_product.metadata, dict):
                            data_product.metadata["dag_run_id"] = dag_run_id
                            data_product.metadata["dag_status"] = "running"
                            data_product.metadata["superset_sync_pending"] = True
                            data_product.save()
                        
                        logger.info(f"Successfully triggered DAG for lightweight data product {data_product_id}")
                        self.notification_service.send_notification(
                            user_id=data_product.owner_id,
                            title="Pipeline Started",
                            message=f"Lightweight data product pipeline for '{data_product.name}' has been started.",
                            notification_type="info"
                        )
                        
                        # Schedule Superset registration after DAG completes
                        # This will be checked by a periodic task or webhook from Airflow
                        return True, "DAG triggered successfully"
                    else:
                        # Log the error and retry
                        logger.error(f"Failed to trigger DAG (attempt {retry_count+1}): {response.text}")
                        retry_count += 1
                        if retry_count >= max_retries:
                            # Update data product with error information
                            if not data_product.metadata:
                                data_product.metadata = {}
                            
                            if isinstance(data_product.metadata, dict):
                                data_product.metadata["dag_error"] = response.text
                                data_product.metadata["dag_status"] = "failed"
                                data_product.save()
                            
                            self.notification_service.send_notification(
                                user_id=data_product.owner_id,
                                title="Pipeline Error",
                                message=f"Failed to start pipeline for '{data_product.name}'. Please try again later.",
                                notification_type="error"
                            )
                            return False, f"Failed to trigger DAG: {response.text}"
                except requests.exceptions.RequestException as e:
                    # Network error, retry
                    logger.error(f"Network error triggering DAG (attempt {retry_count+1}): {str(e)}")
                    retry_count += 1
                    if retry_count >= max_retries:
                        # Update data product with error information
                        if not data_product.metadata:
                            data_product.metadata = {}
                        
                        if isinstance(data_product.metadata, dict):
                            data_product.metadata["dag_error"] = str(e)
                            data_product.metadata["dag_status"] = "failed"
                            data_product.save()
                        
                        self.notification_service.send_notification(
                            user_id=data_product.owner_id,
                            title="Pipeline Error",
                            message=f"Network error starting pipeline for '{data_product.name}'. Please try again later.",
                            notification_type="error"
                        )
                        return False, f"Network error triggering DAG: {str(e)}"
        except Exception as e:
            logger.error(f"Error triggering DAG: {str(e)}")
            return False, f"Error triggering DAG: {str(e)}"
    
    @action(detail=True, methods=["post"], url_path="check-dag-status")
    @team_org_membership_required
    def check_dag_status(self, request, pk=None):
        """Check DAG status and register Parquet with Superset if DAG completed successfully"""
        try:
            # Get the data product
            try:
                data_product = DataProduct.objects.get(id=pk)
            except DataProduct.DoesNotExist:
                return Response(
                    {"status": "error", "message": f"Data product {pk} not found"},
                    status=status.HTTP_404_NOT_FOUND
                )
            
            # Check if this is a lightweight data product
            if not data_product.is_lightweight:
                return Response(
                    {"status": "error", "message": "Not a lightweight data product"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            # Check if DAG is running
            if not data_product.metadata or not isinstance(data_product.metadata, dict):
                return Response(
                    {"status": "error", "message": "Data product has no metadata"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            dag_status = data_product.metadata.get("dag_status", "")
            dag_run_id = data_product.metadata.get("dag_run_id", "")
            
            if not dag_run_id:
                return Response(
                    {"status": "error", "message": "No DAG run ID found"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            # If DAG is already marked as success and Superset sync is pending, register with Superset
            if dag_status == "success" and data_product.metadata.get("superset_sync_pending", False):
                success, message = self.register_parquet_with_superset(pk)
                if success:
                    return Response(
                        {"status": "success", "message": "Parquet registered with Superset successfully"},
                        status=status.HTTP_200_OK
                    )
                else:
                    return Response(
                        {"status": "error", "message": message},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            
            # If DAG is still running or failed, check status from Airflow
            airflow_url = AirflowInstance.url
            auth = (AirflowInstance.username, AirflowInstance.password)
            endpoint = f"{airflow_url}/api/v1/dags/lightweight_data_product_processing/dagRuns/{dag_run_id}"
            
            try:
                response = requests.get(endpoint, auth=auth, timeout=10)
                
                if response.status_code == 200:
                    dag_run_data = response.json()
                    current_dag_status = dag_run_data.get("state", "")
                    
                    # Update data product metadata with current DAG status
                    data_product.metadata["dag_status"] = current_dag_status.lower()
                    data_product.save()
                    
                    # If DAG completed successfully, register with Superset
                    if current_dag_status.lower() == "success":
                        # Get output path from DAG run configuration or logs
                        # This is a placeholder - in a real implementation, you would extract the output path
                        # from the DAG run logs or configuration
                        data_product.metadata["output_path"] = f"data/lightweight_{data_product.name}_output.parquet"
                        data_product.metadata["superset_sync_pending"] = True
                        data_product.save()
                        
                        success, message = self.register_parquet_with_superset(pk)
                        if success:
                            return Response(
                                {"status": "success", "message": "Parquet registered with Superset successfully"},
                                status=status.HTTP_200_OK
                            )
                        else:
                            return Response(
                                {"status": "error", "message": message},
                                status=status.HTTP_400_BAD_REQUEST
                            )
                    elif current_dag_status.lower() == "failed":
                        # DAG failed, notify user
                        self.notification_service.send_notification(
                            user_id=data_product.owner_id,
                            title="Pipeline Failed",
                            message=f"Lightweight data product pipeline for '{data_product.name}' has failed.",
                            notification_type="error"
                        )
                        return Response(
                            {"status": "error", "message": "DAG failed"},
                            status=status.HTTP_400_BAD_REQUEST
                        )
                    else:
                        # DAG still running
                        return Response(
                            {"status": "pending", "message": f"DAG status: {current_dag_status}"},
                            status=status.HTTP_200_OK
                        )
                else:
                    return Response(
                        {"status": "error", "message": f"Failed to check DAG status: {response.text}"},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            except requests.exceptions.RequestException as e:
                return Response(
                    {"status": "error", "message": f"Network error checking DAG status: {str(e)}"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR
                )
        except Exception as e:
            logger.error(f"Error checking DAG status: {str(e)}")
            return Response(
                {"status": "error", "message": f"Error checking DAG status: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
    
    def register_parquet_with_superset(self, data_product_id):
        """Register output Parquet files with Superset for lightweight data products"""
        try:
            # Get the data product
            try:
                data_product = DataProduct.objects.get(id=data_product_id)
            except DataProduct.DoesNotExist:
                logger.error(f"Data product {data_product_id} not found")
                return False, "Data product not found"
            
            if not data_product.is_lightweight:
                logger.warning(f"Data product {data_product_id} is not a lightweight product")
                return False, "Not a lightweight data product"
            
            # Check if DAG has completed successfully
            if not data_product.metadata or not isinstance(data_product.metadata, dict):
                logger.warning(f"Data product {data_product_id} has no metadata")
                return False, "Data product has no metadata"
            
            dag_status = data_product.metadata.get("dag_status", "")
            if dag_status != "success":
                logger.warning(f"DAG for data product {data_product_id} has not completed successfully: {dag_status}")
                return False, f"DAG status is {dag_status}, not 'success'"
            
            # Check if Superset sync is pending
            if not data_product.metadata.get("superset_sync_pending", False):
                logger.info(f"Superset sync not pending for data product {data_product_id}")
                return False, "Superset sync not pending"
            
            # Get output Parquet file path from metadata
            output_path = data_product.metadata.get("output_path", "")
            if not output_path:
                logger.error(f"No output path found in metadata for data product {data_product_id}")
                return False, "No output path found in metadata"
            
            # Authorize with Superset
            superset_api = SupersetAPI()
            headers = superset_api.authorize({
                "Content-Type": "application/json",
            })
            
            # Create Superset dataset from Parquet file
            superset_base_url = os.getenv("SUPERSET_BASE_URL")
            if not superset_base_url:
                logger.error("SUPERSET_BASE_URL environment variable not set")
                return False, "Superset base URL not configured"
            
            # Create dataset in Superset
            dataset_endpoint = f"{superset_base_url}/dataset/"
            
            # Prepare dataset payload
            dataset_name = f"lightweight_{data_product.name}_dataset"
            schema_name = "public"  # Default schema for Superset
            table_name = os.path.basename(output_path).replace(".parquet", "")
            
            dataset_payload = {
                "database": 1,  # Default database ID in Superset
                "schema": schema_name,
                "table_name": table_name,
                "sql": f"SELECT * FROM {schema_name}.{table_name}",
                "datasource_type": "table",
                "datasource_name": dataset_name,
                "description": f"Dataset for lightweight data product: {data_product.name}"
            }
            
            try:
                # Create dataset in Superset
                dataset_response = requests.post(
                    dataset_endpoint,
                    json=dataset_payload,
                    headers=headers,
                    timeout=10
                )
                
                if dataset_response.status_code == 200 or dataset_response.status_code == 201:
                    # Dataset created successfully
                    dataset_data = dataset_response.json()
                    dataset_id = dataset_data.get("id", "")
                    
                    # Update data product metadata with Superset dataset information
                    data_product.metadata["superset_dataset_id"] = dataset_id
                    data_product.metadata["superset_dataset_name"] = dataset_name
                    data_product.metadata["superset_sync_status"] = "success"
                    data_product.metadata["superset_sync_pending"] = False
                    data_product.save()
                    
                    # Generate Superset redirect URL
                    superset_root_url = re.sub(r"/api/v\d+$", "", superset_base_url)
                    superset_redirect_url = f"{superset_root_url}/chart/add?dataset={dataset_id}"
                    data_product.metadata["superset_redirect_url"] = superset_redirect_url
                    data_product.save()
                    
                    # Send notification to user
                    self.notification_service.send_notification(
                        user_id=data_product.owner_id,
                        title="Dataset Ready",
                        message=f"Lightweight data product '{data_product.name}' is ready for visualization in Superset.",
                        notification_type="success"
                    )
                    
                    logger.info(f"Successfully registered Parquet with Superset for data product {data_product_id}")
                    return True, "Parquet registered with Superset successfully"
                else:
                    # Failed to create dataset
                    error_message = dataset_response.text
                    logger.error(f"Failed to create Superset dataset: {error_message}")
                    
                    # Update data product metadata with error information
                    data_product.metadata["superset_sync_status"] = "failed"
                    data_product.metadata["superset_sync_error"] = error_message
                    data_product.save()
                    
                    # Send notification to user
                    self.notification_service.send_notification(
                        user_id=data_product.owner_id,
                        title="Dataset Creation Failed",
                        message=f"Failed to create dataset for '{data_product.name}' in Superset. Please try again later.",
                        notification_type="error"
                    )
                    
                    return False, f"Failed to create Superset dataset: {error_message}"
            except requests.exceptions.RequestException as e:
                # Network error
                logger.error(f"Network error creating Superset dataset: {str(e)}")
                
                # Update data product metadata with error information
                data_product.metadata["superset_sync_status"] = "failed"
                data_product.metadata["superset_sync_error"] = str(e)
                data_product.save()
                
                # Send notification to user
                self.notification_service.send_notification(
                    user_id=data_product.owner_id,
                    title="Dataset Creation Failed",
                    message=f"Network error creating dataset for '{data_product.name}' in Superset. Please try again later.",
                    notification_type="error"
                )
                
                return False, f"Network error creating Superset dataset: {str(e)}"
        except Exception as e:
            logger.error(f"Error registering Parquet with Superset: {str(e)}")
            return False, f"Error registering Parquet with Superset: {str(e)}"
    
    def create(self, request):
        current_user = get_current_user(request)
        bucket_name = os.getenv("DATA_PRODUCTS_BUCKET")
        name = request.data.get('name', '')

        if DataProduct.objects.filter(name__iexact=name).exists():
            return Response(
                {"message": f"DataProduct '{name}' already exists."},
                status=status.HTTP_400_BAD_REQUEST
            )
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

            trigger_keycloak_role_setup(data_product, current_user, self.notification_service)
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

        # Validate access requirements
        if data_product.access_type not in ["private", "teamonly"]:
            return Response(
                {"error": "Only private or team data products can be deleted"},
                status=status.HTTP_403_FORBIDDEN
            )

        original_access = data_product.access_type
        owner_id = current_user["id"]
        team_id = data_product.team_id
        dag_id = data_product.name

        try:
            # 1. Delete Superset dataset
            if not delete_superset_dataset(data_product.name):
                return Response({"error": "Superset dataset deletion failed"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            # 2. Delete Druid datasource
            if not delete_druid_datasource(data_product.name):
                return Response({"error": "Druid datasource deletion failed"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            # 3. Delete Airflow DAG metadata
            airflow_api_url = f"{AirflowInstance.url}/dags/{dag_id}"
            metadata_response = requests.delete(
                airflow_api_url,
                auth=(AirflowInstance.username, AirflowInstance.password),
            )
            if metadata_response.status_code not in [200, 204, 404]:
                logger.error(f"Airflow metadata deletion failed: {metadata_response.text}")
                return Response({"error": "Airflow DAG metadata cleanup failed"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            # 4. Delete Airflow DAG file
            airflow_factory_url = AirflowInstance.url.removesuffix("/api/v1") + "/factory"
            file_response = requests.delete(
                airflow_factory_url,
                params={"dag_id": dag_id},
                auth=(AirflowInstance.username, AirflowInstance.password),
            )
            if file_response.status_code not in [200, 404]:
                logger.error(f"Airflow file deletion failed: {file_response.text}")
                return Response({"error": "Airflow DAG file cleanup failed"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            # 5. Delete MinIO objects
            bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
            base_path = f"{owner_id}/{data_product.name}/"
            try:
                objects = client.list_objects(bucket_name, prefix=base_path, recursive=True, include_version=True)
                for obj in objects:
                    client.remove_object(bucket_name, obj.object_name, version_id=obj.version_id)
            except S3Error as e:
                logger.error(f"MinIO deletion failed: {str(e)}")
                return Response({"error": f"MinIO cleanup failed: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            # 6. Delete database entry
            data_product.delete()

            # Send notifications for team-only deletions
            if original_access == "teamonly":
                try:
                    # Get recipients (admins + members - owner)
                    keycloak_admin = get_keycloak_admin()
                    team_admins = get_team_admins(team_id)
                    edit_members = keycloak_admin.get_realm_role_members(f"{pk}_editor", query=None)
                    team_members = edit_members

                    recipient_ids = set()
                    for user in team_admins + team_members:
                        if user["id"] != owner_id:
                            recipient_ids.add(user["id"])

                    # Send notifications
                    for user_id in recipient_ids:
                        self.notification_service.notify_user_sync(
                            user_id=user_id,
                            message=f"Team data product '{data_product.name}' was deleted by {current_user['username']}",
                            title="Data Product Deletion",
                            notification_type="team_deletion"
                        )
                except Exception as e:
                    logger.error(f"Notification error: {str(e)}", exc_info=True)

            return Response(status=status.HTTP_204_NO_CONTENT)

        except Exception as e:
            logger.error(f"Deletion process failed: {str(e)}", exc_info=True)
            return Response({"error": f"Deletion failed: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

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

class ValidationResultsView(APIView):
    def get(self, request, pk):
        if not pk:
            return Response({"error": "data_product_id is required"}, status=status.HTTP_400_BAD_REQUEST)
        try:
            history = request.query_params.get('history', 'false').lower() == 'true'
            limit = int(request.query_params.get('limit', 10)) if history else 1
            if limit < 1 or limit > 50:
                return Response({"error": "Limit must be between 1 and 50"}, status=400)

            # Fetch validation results for the data-product ordered by timestamp_end
            validation_results = ValidationResult.objects.filter(data_product_id=pk).order_by('-timestamp_end')[:limit]
            if not validation_results.exists():
                return Response([], status=status.HTTP_200_OK)

            serializer = ValidationResultSerializer(validation_results, many=True)
            return Response(serializer.data, status=status.HTTP_200_OK)

        except ValueError:
            return Response({"error": "Invalid limit parameter"}, status=status.HTTP_400_BAD_REQUEST)


class DataProductTokenViewSet(ViewSet):
    keycloak_scopes = {
        "GET": "data-product:read",
        "POST": "data-product:add",
    }
    
    def read_parquet_from_minio(self, dp_owner_id, dp_name):
        "read the Parquet file associated with the data product id"
        try:
            bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
            extensions = ('.parquet',)
            files = []
                                    
            prefix = f"{dp_owner_id}/{dp_name}/"
            objects = client.list_objects(bucket_name, prefix=prefix, recursive=True)
            for obj in objects:
                if obj.object_name.lower().endswith(extensions):
                    files.append(obj.object_name)

            if files:
                return files[0]
            else:
                return None

        except S3Error as e:
            return None


    def create(self, request, *args, **kwargs):
        "create an access token to share a data product with one click"
        api_key = request.query_params.get("key")

        if api_key != "test123":
            return Response({"error": "invalid api key"}, status=status.HTTP_403_FORBIDDEN)

        data_product_id = kwargs.get("data_product_id")
        token_name = request.data.get('token_name')
        
        try:
            data_product = DataProduct.objects.get(id=data_product_id)
        except DataProduct.DoesNotExist:
            return Response(
                {"error": "data product not found"},
                status=status.HTTP_404_NOT_FOUND
            )

        token = secrets.token_urlsafe(32)
        created_at = now()
        expires_at = created_at + timedelta(hours=24)

        files = self.read_parquet_from_minio(data_product.owner_id, data_product.name)
        if not files:
            return Response(
                {"error": "no files found"},
                status=status.HTTP_404_NOT_FOUND
            )

        download_url = f"/api/external/v1/dataproduct/download/{token}"

        access_token = AccessToken.objects.create(
            owner_id=data_product.owner_id,
            data_product_id=data_product.id,
            data_product_name=data_product.name,
            token_name=token_name,
            token_value=token,
            download_url=download_url,
            created_at=created_at,
            expires_at=expires_at
        )

        serializer = AccessTokenSerializer(access_token)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    def list(self, request, *args, **kwargs):
        "list access tokens for shared products by product ID"
        data_product_id = kwargs.get('data_product_id')

        if not data_product_id:
            return Response(
                {"error": "data_product_id is required"},
                status=status.HTTP_400_BAD_REQUEST
            )

        access_tokens = AccessToken.objects.filter(data_product_id=data_product_id)
        serializer = AccessTokenSerializer(access_tokens, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


    @action(detail=False, methods=['get'], url_path='download/(?P<token>[^/.]+)')
    @permission_classes([AllowAny])
    def download(self, request, token=None):
        """
        public download endpoint that accepts token
        """
        try:
            access_token = AccessToken.objects.get(token_value=token)
            
            if access_token.is_expired():
                return Response(
                    {"error": "token expired"}, 
                    status=status.HTTP_401_UNAUTHORIZED
                )            
            try:
                data_product = DataProduct.objects.get(id=access_token.data_product_id)
            except DataProduct.DoesNotExist:
                return Response(
                    {"error": "the data product associated with this token no longer exists"}, 
                    status=status.HTTP_404_NOT_FOUND
                )
            
            file_path = self.read_parquet_from_minio(data_product.owner_id, data_product.name)
            if not file_path:
                return Response(
                    {"error": "file not found"}, 
                    status=status.HTTP_404_NOT_FOUND
                )
            
            bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
            try:
                response = client.get_object(bucket_name, file_path)
                
                http_response = HttpResponse(
                    response.read(), 
                    content_type='application/octet-stream'
                )
                http_response['Content-Disposition'] = f'attachment; filename="{os.path.basename(file_path)}"'
                return http_response
                
            except S3Error as e:
                print(f"Error downloading file: {e}")
                return Response(
                    {"error": "download failed"}, 
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR
                )
            
        except AccessToken.DoesNotExist:
            return Response(
                {"error": "invalid token"}, 
                status=status.HTTP_404_NOT_FOUND
            )
        except Exception as e:
            print(f"Unexpected error: {e}")
            return Response(
                {"error": "internal server error"}, 
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @action(detail=False, methods=['get'], url_path='generate-link/(?P<token_id>[^/.]+)')
    def generate_download_link(self, request, token_id=None):
        """
        generate a download link for a given access token ID
        """
        try:
            access_token = AccessToken.objects.get(id=token_id)
            
            if access_token.is_expired():
                return Response(
                    {"error": "token expired"}, 
                    status=status.HTTP_401_UNAUTHORIZED
                )
            
            base_url = request.build_absolute_uri('/').rstrip('/')
            download_link = f"{base_url}/api/external/v1/dataproduct/download/{access_token.token_value}/"
            
            return Response({
                "download_link": download_link,
                "expires_at": access_token.expires_at,
                "token_name": access_token.token_name
            })
            
        except AccessToken.DoesNotExist:
            return Response(
                {"error": "token not found"}, 
                status=status.HTTP_404_NOT_FOUND
            )
        except Exception as e:
            print(f"Unexpected error: {e}")
            return Response(
                {"error": "internal server error"}, 
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

class DataProductExposureViewSet(ViewSet):
    def _get_file_from_minio(self, dp_owner_id, dp_name):
        try:
            bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
            prefix = f"{dp_owner_id}/{dp_name}/"
            objects = client.list_objects(bucket_name, prefix=prefix, recursive=True)
            for obj in objects:
                if obj.object_name.lower().endswith('.parquet'):
                    return obj.object_name
            return None
        except S3Error:
            return None

    def _get_file_size(self, file_path):
        try:
            bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
            stat = client.stat_object(bucket_name, file_path)
            return stat.size
        except S3Error:
            return None

    def create(self, request, data_product_id=None):
        api_key = request.query_params.get("key")
        if api_key != "test123":
            return Response({"error": "invalid api key"}, status=status.HTTP_403_FORBIDDEN)

        try:
            data_product = DataProduct.objects.get(id=data_product_id)
        except DataProduct.DoesNotExist:
            return Response({"error": "data product not found"}, status=status.HTTP_404_NOT_FOUND)

        existing = ExposedDataProduct.objects.filter(data_product_id=data_product_id, is_active=True).first()
        if existing and existing.is_accessible():
            return Response({
                "error": "data product is already exposed",
                "existing_exposure": existing.id
            }, status=status.HTTP_409_CONFLICT)

        ExposedDataProduct.objects.filter(data_product_id=data_product_id).update(is_active=False)

        file_path = self._get_file_from_minio(data_product.owner_id, data_product.name)
        if not file_path:
            return Response({"error": "no files found"}, status=status.HTTP_404_NOT_FOUND)

        file_size = self._get_file_size(file_path)
        token = secrets.token_urlsafe(32)

        serializer = ExposedDataProductSerializer(data=request.data)
        if serializer.is_valid():
            exposure = serializer.save(
                owner_id=data_product.owner_id,
                data_product_id=data_product.id,
                data_product_name=data_product.name,
                token_value=token,
                file_size=file_size,
                file_name=os.path.basename(file_path)
            )
            response_data = ExposedDataProductSerializer(exposure).data
            response_data['public_url'] = f"/api/external/v1/exposed/{token}"
            return Response(response_data, status=status.HTTP_201_CREATED)

        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def list(self, request, data_product_id=None):
        if not data_product_id:
            return Response({"error": "data_product_id is required"}, status=status.HTTP_400_BAD_REQUEST)

        exposures = ExposedDataProduct.objects.filter(data_product_id=data_product_id).order_by('-created_at')
        serializer = ExposedDataProductSerializer(exposures, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def revoke_access(self, request, token=None):
        try:
            exposure = ExposedDataProduct.objects.get(token_value=token)
            exposure.delete()
            return Response({"message": "access revoked successfully"}, status=status.HTTP_200_OK)
        except ExposedDataProduct.DoesNotExist:
            return Response({"error": "token not found"}, status=status.HTTP_404_NOT_FOUND)



class PublicDataProductViewSet(ViewSet):
    permission_classes = [AllowAny]

    def _get_file_from_minio(self, dp_owner_id, dp_name):
        try:
            bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
            prefix = f"{dp_owner_id}/{dp_name}/"
            objects = client.list_objects(bucket_name, prefix=prefix, recursive=True)
            for obj in objects:
                if obj.object_name.lower().endswith('.parquet'):
                    return obj.object_name
            return None
        except S3Error:
            return None

    def _convert_parquet_to_format(self, parquet_data, output_format):
        df = pd.read_parquet(io.BytesIO(parquet_data))
        if output_format == 'csv':
            output = io.StringIO()
            df.to_csv(output, index=False)
            return output.getvalue().encode(), 'text/csv'
            
        elif output_format == 'excel':
            for col in df.select_dtypes(include=['datetime64[ns, UTC]', 'datetime64[ns]']).columns:
                if df[col].dt.tz is not None:
                    df[col] = df[col].dt.tz_localize(None)
            
            for col in df.columns:
                if hasattr(df[col].dtype, 'tz') and df[col].dtype.tz is not None:
                    df[col] = df[col].dt.tz_localize(None)
            
            output = io.BytesIO()
            with pd.ExcelWriter(output, engine='openpyxl') as writer:
                df.to_excel(writer, index=False)
            return output.getvalue(), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            
        elif output_format == 'parquet':
            return parquet_data, 'application/octet-stream'
            
        else:
            raise ValueError(f"Unsupported format: {output_format}")

    def retrieve(self, request, token=None):
        try:
            exposure = ExposedDataProduct.objects.get(token_value=token)
            if not exposure.is_accessible():
                return Response({"error": "access expired" if exposure.is_expired() else "access revoked"}, status=403)

            base_url = request.build_absolute_uri('/').rstrip('/')
            
            base_download_url = f"{base_url}/api/external/v1/exposed/{token}/download"
            download_urls = {
                'parquet': f"{base_download_url}?format=parquet",
                'csv': f"{base_download_url}?format=csv", 
                'excel': f"{base_download_url}?format=excel"
            }

            metadata = {
                'data_product_id': exposure.data_product_id,
                'data_product_name': exposure.data_product_name,
                'exposure_name': exposure.exposure_name,
                'file_name': exposure.file_name,
                'file_size': exposure.file_size,
                'format': 'parquet',
                'created_at': exposure.created_at,
                'expires_at': exposure.expires_at,
                'duration': exposure.get_duration_display(),
                'is_expired': exposure.is_expired(),
                'download_urls': download_urls
            }

            serializer = FileMetadataSerializer(metadata)
            return Response(serializer.data)

        except ExposedDataProduct.DoesNotExist:
            return Response({"error": "invalid token"}, status=404)

    def download(self, request, token=None):
        """download with format in query parameter or default to parquet"""
        output_format = request.query_params.get("format", "parquet").lower()
        return self._download_file(request, token, output_format)

    def _download_file(self, request, token, output_format):
        """download file method"""
        
        try:
            exposure = ExposedDataProduct.objects.get(token_value=token)
            if not exposure.is_accessible():
                return Response({"error": "access expired" if exposure.is_expired() else "access revoked"}, status=403)

            data_product = DataProduct.objects.get(id=exposure.data_product_id)

            if output_format not in ['parquet', 'csv', 'excel']:
                return Response({"error": "unsupported format!!! use: parquet, csv, or excel"}, status=400)

            file_path = self._get_file_from_minio(data_product.owner_id, data_product.name)
            if not file_path:
                return Response({"error": "file not found"}, status=404)

            bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
            response = client.get_object(bucket_name, file_path)
            parquet_data = response.read()

            converted_data, content_type = self._convert_parquet_to_format(parquet_data, output_format)
            base_filename = os.path.splitext(exposure.file_name or "file")[0]
            extension = {
                'parquet': '.parquet',
                'csv': '.csv',
                'excel': '.xlsx'
            }[output_format]

            resp = HttpResponse(converted_data, content_type=content_type)
            resp['Content-Disposition'] = f'attachment; filename="{base_filename}{extension}"'
            resp['Content-Length'] = len(converted_data)
            
            return resp

        except ExposedDataProduct.DoesNotExist:
            return Response({"error": "invalid token"}, status=404)
        except S3Error as e:
            logger.error(f"S3Error: {e}")
            return Response({"error": "download failed"}, status=500)
        except ValueError as e:
            return Response({"error": str(e)}, status=400)
        except Exception as e:
            logger.error(f"Unexpected error: {e}", exc_info=True)
            return Response({"error": "internal server error"}, status=500)

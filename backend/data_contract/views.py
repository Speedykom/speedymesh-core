import json
import logging
import os
import re
import tempfile
import threading
import uuid
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import unquote

import magic
import portalocker
import yaml
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer

# from datacontract import DataContract
from datacontract.data_contract import DataContract as DataContractCLI
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import connection, transaction
from django.db.models.deletion import Collector, ProtectedError
from django.utils import timezone
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from minio.error import S3Error
from portalocker.exceptions import LockException
from rest_framework import status
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.viewsets import ViewSet

from core import hooks
from core.permissions import IsKeycloakAuthenticated, IsNotOrganizationAdmin
from data_contract import run_steps, stored_types
from data_contract.models import DataContract as DataContractModel
from data_contract.models import DataContractVersion
from data_contract.notifications import validation_failure_notification
from data_contract.permissions import IsMinioWebhookCaller
from data_contract.versioning import (
    data_contract_object_name,
    matches_current_version,
    publish_data_contract_version,
)
from data_contract.visibility import contract_access, contract_owner_id, may_read_contract
from data_product import conformity as product_conformity
from data_product.datalens_catalogue import data_product_object_key
from data_product.models import DataProduct as DataProductModel
from data_product.models import ValidationResult
from data_product.serializers import ValidationResultSerializer
from utils.audit_logger import log_data_contract_created, log_data_contract_deleted
from utils.clamav import ClamAVScanError, scan_file_for_viruses, virus_scan_unavailable_response
from utils.decorators import object_access_required, team_org_membership_required
from utils.flags import is_true
from utils.keycloak_auth import (
    get_current_user_teams,
    get_keycloak_admin,
    get_team_admins,
    list_users_with_roles_on_data_product,
    retrieve_current_user_id,
)
from utils.minio import client
from utils.notification_i18n import notification_i18n
from utils.notification_service import NotificationService
from utils.schema_import import SchemaImportError, import_schema_file
from utils.upload_limits import uploaded_file_exceeds_limit_response, uploaded_file_is_too_large

from .agent_access import agent_access_changed, agent_access_value, owns_all_governed_products
from .quality import build_dimension_summary, compliance, format_cli_checks
from .serializers import DataContractSerializer

logger = logging.getLogger(__name__)

GOVERNED_PRODUCT_OWNER_REQUIRED = "Only the owner of every governed data product may make this contract change."

# MinIO bucket names as a global constant
DATA_CONTRACTS_BUCKET_NAME = settings.DATA_CONTRACTS_BUCKET_NAME
DATA_PRODUCTS_BUCKET_NAME = settings.DATA_PRODUCTS_BUCKET_NAME


@contextmanager
def validation_lock(lock_path: str, timeout: int = 60):
    # Ensure the directory exists
    Path(lock_path).parent.mkdir(parents=True, exist_ok=True)

    # used portalocker's context manager; mode 'a' to avoid truncating the file. Non-blocking, so portalocker
    # retries until ``timeout`` and then raises LockException; a blocking lock ignores the timeout and can wait
    # forever behind a run that hangs (SPEED-1955).
    lock = portalocker.Lock(lock_path, mode="a", flags=portalocker.LOCK_EX | portalocker.LOCK_NB, timeout=timeout)
    with lock:
        # The lock file's time is when this run started, so the Quality tab can
        # say how long a run has been going, also after a reload (SPEED-1885).
        os.utime(lock_path)
        yield


# How long a check waits for another check in this process before it gives up and is reported as locked. A run
# normally takes seconds; this only bounds a run that hangs, so the checks queued behind it, the synchronous MinIO
# webhook among them, do not wait for it forever.
DATA_CONTRACT_TEST_LOCK_TIMEOUT = 120

_data_contract_test_lock = threading.Lock()


class DataContractTestBusy(Exception):
    """Another data contract check in this process did not finish in time, so this one did not run."""


def run_data_contract_test(data_contract_file, timeout=DATA_CONTRACT_TEST_LOCK_TIMEOUT):
    """Run datacontract-cli's checks on the contract file, never alongside another run in this process.

    soda-core shares state across the process, so two runs at once corrupt each other (SPEED-1955). Raises
    ``DataContractTestBusy`` when another run holds the process for longer than ``timeout`` seconds.
    """
    if not _data_contract_test_lock.acquire(timeout=timeout):
        logger.warning("A data contract check waited %s s for another check in this process and gave up", timeout)
        raise DataContractTestBusy(f"Another data contract check did not finish within {timeout} s")
    try:
        return DataContractCLI(data_contract_file=data_contract_file).test()
    finally:
        _data_contract_test_lock.release()


def validate_and_format_yaml(yaml_content: str) -> str:
    """
    Validate and format YAML content.
    """
    try:
        yaml_data = yaml.safe_load(yaml_content)  # Validate YAML
        formatted_yaml = yaml.dump(yaml_data, sort_keys=False, default_flow_style=False)
        return formatted_yaml
    except yaml.YAMLError as yaml_error:
        raise ValueError(f"Invalid YAML format: {str(yaml_error)}") from yaml_error


def protected_delete_message(error):
    """Why a data contract delete was refused: a product pinned to one of its versions, or an agent-access binding."""
    if any(isinstance(obj, DataProductModel) for obj in error.protected_objects):
        return "DataContract is used by a data product and cannot be deleted."
    return "DataContract governs a data product and cannot be deleted."


def may_roll_back_contract(request, pk=None, *args, **kwargs):
    """Only the owner may roll a contract back to an earlier version.

    Rollback rewrites the current contract from a historical version, so it is
    a mutation and takes the same rule as ``update``. Reading history follows
    ``may_read_contract`` instead.
    """
    if not pk:
        return False
    try:
        data_contract = DataContractModel.objects.get(id=pk)
    except DataContractModel.DoesNotExist:
        return False

    owner_id = contract_owner_id(data_contract)
    if not owner_id:
        return False

    return retrieve_current_user_id(request) == owner_id


class DataContractViewSet(ViewSet):
    """
    ViewSet for creating, retrieving, updating, and deleting DataContract objects in the DB.
    """

    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {
        "GET": "data-contract:read",
        "PUT": "data-contract:update",
        "DELETE": "data-contract:delete",
        "POST": "data-contract:add",
    }

    def __init__(self):
        self.notification_service = NotificationService()

    serializer_class = DataContractSerializer

    @swagger_auto_schema(
        operation_summary="List data contracts",
        operation_description=(
            "Returns the data contracts the caller may read: their own, and those reached through a data product "
            "they may consume. Each carries `access`: `owner`, `team` or `granted`. "
            "Supports optional `search_name`, `active` and `owned` query params."
        ),
        tags=["Data Contracts"],
        manual_parameters=[
            openapi.Parameter(
                "search_name",
                openapi.IN_QUERY,
                type=openapi.TYPE_STRING,
                description="Filter by name (case-insensitive)",
            ),
            openapi.Parameter(
                "active",
                openapi.IN_QUERY,
                type=openapi.TYPE_STRING,
                description="If set, returns only active contracts (latest 5)",
            ),
            openapi.Parameter(
                "owned",
                openapi.IN_QUERY,
                type=openapi.TYPE_STRING,
                description="If `true`, returns only the caller's own contracts",
            ),
        ],
        responses={200: DataContractSerializer(many=True)},
    )
    @team_org_membership_required
    def list(self, request):
        # Should be uncommented when filtering by team and data product is implemented
        # team = request.GET.get('team')
        # dp = request.GET.get('dataproduct')
        search_name = request.GET.get("search_name", "").strip()
        active = request.GET.get("active")
        owned = is_true(request.GET.get("owned"))

        access = contract_access(request, owned_only=owned)
        queryset = DataContractModel.objects.filter(id__in=list(access))

        # Should be uncommented when filtering by team and data product is implemented

        # Filter queryset based on parameters
        # if team:
        #     queryset = queryset.filter(team=team)
        # if dp:
        #     queryset = queryset.filter(data_product=dp)
        # Case-insensitive search by name
        if active != "undefined":
            queryset = queryset.filter(status="active")

            if search_name != "":
                queryset = queryset.filter(name__icontains=search_name)

            queryset = queryset.order_by("-contractCreatedTs")
            serializer = DataContractSerializer(queryset, many=True)
            return Response(self._with_access(serializer.data, access), status=status.HTTP_200_OK)

        if search_name:
            queryset = queryset.filter(name__icontains=search_name)

        queryset = queryset.order_by("-contractCreatedTs")
        serializer = DataContractSerializer(queryset, many=True)
        return Response(self._with_access(serializer.data, access), status=status.HTTP_200_OK)

    @staticmethod
    def _with_access(rows, access):
        for row in rows:
            row["access"] = access.get(str(row.get("id")))
        return rows

    @swagger_auto_schema(
        operation_summary="Retrieve a data contract",
        operation_description="Returns a specific data contract by ID, including the owner's email from Keycloak.",
        tags=["Data Contracts"],
        responses={
            200: DataContractSerializer(),
            404: "Data contract not found",
        },
    )
    @team_org_membership_required
    def retrieve(self, request, pk=None):
        """Retrieve a specific DataContract by ID and fetch the owner's email from Keycloak"""
        try:
            # Fetch the DataContract object from the database
            data_contract = DataContractModel.objects.get(id=pk)
            # A data contract the caller may not read is answered as missing
            if not may_read_contract(request, data_contract):
                return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)

            # Serialize the DataContract
            serializer = DataContractSerializer(data_contract)
            data = serializer.data
            # An assistant never gets the owner's email: it is the owner's personal data (SPEED-1711 review)
            if getattr(request, "mcp", None) is not None:
                return Response(data, status=status.HTTP_200_OK)

            keycloak_admin = get_keycloak_admin()

            # Retrieve the owner id from the data contract team property
            owner_id = contract_owner_id(data_contract)
            if owner_id:
                try:
                    # Fetch the owner's email from Keycloak
                    owner_info = keycloak_admin.get_user(owner_id)
                    owner_email = owner_info.get("email", None)
                except Exception:
                    # If Keycloak lookup fails, set the owner email to None
                    owner_email = None
            else:
                owner_email = None
            # Add the owner's email to the response
            data["owner_email"] = owner_email

            return Response(data, status=status.HTTP_200_OK)

        except DataContractModel.DoesNotExist:
            return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)

    @swagger_auto_schema(
        operation_summary="Check data contract name availability",
        operation_description="Returns whether the given name is available (not already used by another data contract).",
        tags=["Data Contracts"],
        manual_parameters=[
            openapi.Parameter(
                "name",
                openapi.IN_QUERY,
                type=openapi.TYPE_STRING,
                required=True,
                description="Data contract name to check",
            ),
        ],
        responses={
            200: openapi.Schema(
                type=openapi.TYPE_OBJECT,
                properties={
                    "valid": openapi.Schema(type=openapi.TYPE_BOOLEAN),
                    "exists": openapi.Schema(type=openapi.TYPE_BOOLEAN),
                },
            ),
        },
    )
    @team_org_membership_required
    def check_name(self, request):
        """
        Data contract name check: returns {valid: bool, exists: bool}
        - valid=False when name is empty or already exists
        - exists=True when a data contract with the same name exists
        """
        name = (request.query_params.get("name") or "").strip()

        if not name:
            return Response({"valid": False, "exists": False}, status=status.HTTP_200_OK)

        exists = DataContractModel.objects.filter(name__iexact=name).exists()
        return Response({"valid": not exists, "exists": exists}, status=status.HTTP_200_OK)

    @swagger_auto_schema(
        operation_summary="Update a data contract",
        operation_description="Updates an existing data contract. Only the owner can update. Bumps the patch version and uploads a new YAML to MinIO.",
        tags=["Data Contracts"],
        request_body=DataContractSerializer,
        responses={
            200: openapi.Response(description="Data contract updated successfully"),
            400: "Validation error",
            401: "Unauthorized",
            404: "Data contract not found",
            500: "MinIO error",
        },
    )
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
            owner_id = next((member.get("userID") for member in data_contract.team if member.get("role") == "owner"))
        except (StopIteration, TypeError):
            return Response(
                {"error": "DataContract owner information is missing or invalid"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        if current_user_id != owner_id:
            return Response(
                {"message": "Unauthorized: You do not have permission to update this DataContract."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        try:
            if not client.bucket_exists(DATA_CONTRACTS_BUCKET_NAME):
                client.make_bucket(DATA_CONTRACTS_BUCKET_NAME)
        except S3Error as e:
            return Response({"error": f"MinIO error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        try:
            # Locked so concurrent updates cannot compute the same next version
            with transaction.atomic():
                data_contract = DataContractModel.objects.select_for_update().get(id=data_contract.id)

                # Update user-provided fields
                updated_data = request.data.copy()

                # Update backend-controlled fields
                major, minor, patch = self.parse_version(data_contract.version)
                updated_data.update({"version": f"{major}.{minor}.{patch + 1}"})

                # Partially update the data-contract fields
                serializer = DataContractSerializer(data_contract, data=updated_data, partial=True)
                if not serializer.is_valid():
                    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

                # Names are unique in any case.
                new_name = serializer.validated_data.get("name", data_contract.name)
                if (
                    new_name != data_contract.name
                    and DataContractModel.objects.filter(name__iexact=new_name).exclude(id=data_contract.id).exists()
                ):
                    return Response(
                        {"error": "Data contract with this name already exists"}, status=status.HTTP_409_CONFLICT
                    )

                old_custom_properties = data_contract.custom_properties
                new_custom_properties = serializer.validated_data.get("custom_properties", old_custom_properties)
                access_changed = agent_access_changed(old_custom_properties, new_custom_properties)
                if access_changed and not owns_all_governed_products(data_contract, current_user_id):
                    return Response({"detail": GOVERNED_PRODUCT_OWNER_REQUIRED}, status=status.HTTP_403_FORBIDDEN)

                # Saving without changes must not add an identical version
                if matches_current_version(data_contract, serializer.validated_data):
                    return Response(
                        {"message": "No changes to save", "data": DataContractSerializer(data_contract).data},
                        status=status.HTTP_200_OK,
                    )

                updated_contract = serializer.save()
                publish_data_contract_version(updated_contract)
                validate_products_later(updated_contract)
                if access_changed:
                    # No contract update audit event exists yet; the audit row
                    # for agent access changes comes with SPEED-1359.
                    logger.info(
                        "agent access of data contract %s changed by %s on update: %s -> %s",
                        updated_contract.id,
                        current_user_id,
                        agent_access_value(old_custom_properties),
                        agent_access_value(new_custom_properties),
                    )
                hooks.metadata_changed_on_commit("contract", updated_contract.id, "updated")

            # Return the updated data-contract with success message and status code
            return Response(
                {"message": "DataContract updated successfully", "data": DataContractSerializer(updated_contract).data},
                status=status.HTTP_200_OK,
            )

        except S3Error as e:
            logger.exception("Failed to upload updated contract YAML to MinIO")
            return Response(
                {"error": f"Failed to upload YAML to MinIO: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @swagger_auto_schema(
        operation_summary="Delete a data contract",
        operation_description="Deletes a data contract and all its YAML versions from MinIO. Only the owner can delete.",
        tags=["Data Contracts"],
        responses={
            204: "Deleted successfully",
            401: "Unauthorized",
            404: "Data contract not found",
            409: "Data contract governs or is used by a data product",
            500: "Unexpected error",
        },
    )
    @team_org_membership_required
    @transaction.atomic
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
                owner_id = next(
                    (member.get("userID") for member in data_contract.team if member.get("role") == "owner")
                )
            except (StopIteration, TypeError):
                return Response(
                    {"error": "DataContract owner information is missing or invalid."},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )
            if current_user_id != owner_id:
                return Response(
                    {"message": "Unauthorized: You do not have permission to delete this DataContract."},
                    status=status.HTTP_401_UNAUTHORIZED,
                )
            # Lock the row first: a governing-contract binding written at the
            # same time waits for this delete, so the preflight cannot go stale.
            # Then preflight Django's deletion collector so PROTECT denies before
            # any irreversible object-store operation begins.
            list(DataContractModel.objects.select_for_update().filter(pk=data_contract.pk).values_list("pk"))
            try:
                Collector(using=data_contract._state.db).collect([data_contract])
            except ProtectedError as exc:
                return Response({"error": protected_delete_message(exc)}, status=status.HTTP_409_CONFLICT)
            try:
                keycloak_admin = get_keycloak_admin()
                owner_info = keycloak_admin.get_user(owner_id)
                owner_name = owner_info.get("username")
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
                return Response(
                    {"error": f"Failed to delete MinIO versions: {str(e)}"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

            contract_name = data_contract.name

            # Log data contract deletion event before deleting
            log_data_contract_deleted(
                data_contract_id=data_contract.id,
                request=request,
                metadata={"name": data_contract.name, "version": data_contract.version, "status": data_contract.status},
            )

            # Delete the DataContract from the database
            try:
                data_contract.delete()
            except ProtectedError as exc:
                return Response({"error": protected_delete_message(exc)}, status=status.HTTP_409_CONFLICT)
            hooks.metadata_changed_on_commit("contract", pk, "deleted")

            # Retrieve all teams the owner belongs to using the helper function
            user_groups = get_current_user_teams(owner_id)
            unique_admin_ids = set()
            if user_groups:
                for group in user_groups:
                    team_id = group.get("id")  # Assumes each group has an 'id' attribute.
                    admins = get_team_admins(team_id)
                    for admin in admins:
                        if admin["id"] != owner_id:  # Exclude the owner.
                            unique_admin_ids.add(admin["id"])

            # Send notifications to all unique team admins
            for admin_id in unique_admin_ids:
                self.notification_service.notify_user_sync(
                    user_id=admin_id,
                    message=f"Data contract '{contract_name}' has been deleted by {owner_name}.",
                    title="Data Contract",
                    notification_type="DataContractChanged",
                    metadata=notification_i18n(
                        "notifications.dataContract.title",
                        "notifications.dataContract.deletedAdmin",
                        name=contract_name,
                        username=owner_name,
                    ),
                )
            return Response(status=status.HTTP_204_NO_CONTENT)

        except Exception as e:
            return Response({"error": f"Unexpected error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @swagger_auto_schema(
        operation_summary="Create a data contract",
        operation_description="Creates a new ODCS-compliant data contract in PostgreSQL and uploads its YAML to MinIO.",
        tags=["Data Contracts"],
        request_body=DataContractSerializer,
        responses={
            201: openapi.Response(description="Data contract created successfully"),
            400: "Validation error",
            401: "Authentication failed",
            409: "Data contract name already exists",
            500: "MinIO error",
        },
    )
    @team_org_membership_required
    def create(self, request):
        """
        A method used to create a new ODCS-compliant data contract in
        PostgreSQL Database and stores its YAML in MinIO
        """
        # Basic request metadata
        try:
            pass
        except Exception as _meta_e:
            pass

        # Log payload keys (avoid huge dumps)
        try:
            pass
        except Exception as _data_e:
            pass

        keycloak_admin = get_keycloak_admin()

        try:
            owner_id = retrieve_current_user_id(request)
            owner_info = keycloak_admin.get_user(owner_id)
            owner_name = owner_info.get("username")
        except Exception as e:
            return Response({"error": f"Auth failed: {str(e)}"}, status=status.HTTP_401_UNAUTHORIZED)

        # user-provided fields
        data = request.data.copy()
        try:
            pass
        except Exception as _keys_e:
            pass

        # backend-controlled fields
        current_time = timezone.now()
        data.update(
            {
                "api_version": "v3.0.1",
                "kind": "DataContract",
                "version": "1.0.0",  # Initial version set by the backend
                "team": [
                    {  # Add data-contract creator as a team member (role: owner)
                        "userID": owner_id,
                        "username": owner_name,
                        "role": "owner",
                    }
                ],
                "servers": [
                    {  # Static server configuration
                        "server": "minio-server",
                        "type": "s3",
                        "endpointUrl": os.getenv("MINIO_ENDPOINT_URL"),
                        "bucket": DATA_PRODUCTS_BUCKET_NAME,
                        "description": "MinIO S3 bucket for data storage and validation",
                        "format": "parquet",
                    }
                ],
                "contractCreatedTs": current_time,
            }
        )
        try:
            pass
        except Exception as _enrich_e:
            pass
        serializer = DataContractSerializer(data=data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        name = serializer.validated_data["name"]
        if DataContractModel.objects.filter(name__iexact=name).exists():
            return Response({"error": "Data contract with this name already exists"}, status=status.HTTP_409_CONFLICT)
        try:
            if not client.bucket_exists(DATA_CONTRACTS_BUCKET_NAME):
                client.make_bucket(DATA_CONTRACTS_BUCKET_NAME)
        except S3Error as e:
            return Response({"error": f"MinIO error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        try:
            # A failed upload must not leave a data contract without its first version
            with transaction.atomic():
                new_data_contract = serializer.save()
                publish_data_contract_version(new_data_contract)
                hooks.metadata_changed_on_commit("contract", new_data_contract.id, "created")

            user_groups = get_current_user_teams(owner_id)
            unique_admin_ids = set()
            if user_groups:
                for group in user_groups:
                    team_id = group.get("id")
                    admins = get_team_admins(team_id)
                    for admin in admins:
                        if admin["id"] != owner_id:  # Avoid notifying the owner twice.
                            unique_admin_ids.add(admin["id"])
            # Send concise admin notifications only (no verbose owner success notification)
            for admin_id in unique_admin_ids:
                self.notification_service.notify_user_sync(
                    user_id=admin_id,
                    message=f"New data contract '{new_data_contract.name}' has been created by {owner_name}.",
                    title="Data Contract",
                    notification_type="DataContractChanged",
                    metadata=notification_i18n(
                        "notifications.dataContract.title",
                        "notifications.dataContract.createdAdmin",
                        name=new_data_contract.name,
                        username=owner_name,
                    ),
                )

            # Log data contract creation event
            log_data_contract_created(
                data_contract_id=new_data_contract.id,
                request=request,
                metadata={
                    "name": new_data_contract.name,
                    "version": new_data_contract.version,
                    "status": new_data_contract.status,
                },
            )

            # Return the new created data-contract with success message and status code
            return Response(
                {
                    "message": "DataContract created successfully",
                    "data": DataContractSerializer(new_data_contract).data,
                },
                status=status.HTTP_201_CREATED,
            )
        except S3Error as e:
            logger.exception("Failed to upload contract YAML to MinIO")
            return Response(
                {"error": f"Failed to upload YAML to MinIO: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @swagger_auto_schema(
        operation_summary="List YAML versions of a data contract",
        operation_description="Lists all stored versions of the data contract's YAML file in MinIO.",
        tags=["Data Contracts"],
        responses={
            200: openapi.Response(description="List of versions"),
            500: "MinIO error",
        },
    )
    @team_org_membership_required
    def list_versions(self, request, object_name):
        """
        List all versions of a specific DataContract YAML file in the MinIO bucket.
        The object name is passed directly as part of the URL.
        """

        # Bind the route value to a contract that actually exists before it is
        # used as an object-store prefix. Without this the caller picks the
        # prefix and can enumerate any path in the contracts bucket. The
        # sibling endpoint get_object_version is already bound this way.
        data_contract = DataContractModel.objects.filter(name=object_name).first()
        if data_contract is None or not may_read_contract(request, data_contract):
            return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)

        prefix = f"{object_name}/"

        try:
            versions = client.list_objects(DATA_CONTRACTS_BUCKET_NAME, prefix=prefix, include_version=True)

            version_list = []
            for version in versions:
                version_list.append(
                    {
                        "object_name": version.object_name,
                        "version_id": version.version_id,
                        "is_latest": version.is_latest,
                        "last_modified": version.last_modified,
                        "size": version.size,
                        "etag": version.etag,
                    }
                )

            return Response({"status": "success", "versions": version_list}, status=status.HTTP_200_OK)

        except S3Error as e:
            return Response(
                {"status": "error", "message": f"Unable to fetch versions for {object_name}: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @swagger_auto_schema(
        operation_summary="Get a specific YAML version",
        operation_description="Fetches and validates the YAML content of a specific MinIO version of the data contract.",
        tags=["Data Contracts"],
        responses={
            200: openapi.Response(description="YAML content for the version"),
            400: "Version ID missing or invalid YAML",
            404: "Data contract not found",
            500: "MinIO error",
        },
    )
    @team_org_membership_required
    def get_object_version(self, request, object_name, version_id, pk=None):
        """
        Get the content of a specific version of a DataContract YAML metadata file in MinIO.
        """
        try:
            # Fetch the DataContract object
            data_contract = DataContractModel.objects.get(id=pk)
            if not may_read_contract(request, data_contract):
                return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)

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
                    {
                        "status": "error",
                        "message": f"Unable to fetch the YAML for {object_path} version {version_id}: {error_message}",
                    },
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
        # Extract semantic version components
        try:
            return tuple(map(int, version_str.split(".")[:3]))
        except (ValueError, AttributeError):
            return (1, 0, 0)

    @swagger_auto_schema(
        operation_summary="Roll back a data contract to a previous version",
        operation_description="Restores the data contract to a specific MinIO version and updates the database accordingly.",
        tags=["Data Contracts"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["version_id"],
            properties={
                "version_id": openapi.Schema(type=openapi.TYPE_STRING, description="MinIO version ID to roll back to"),
            },
        ),
        responses={
            200: "Rolled back successfully",
            400: "Version ID missing or validation error",
            404: "Data contract or version not found",
            500: "MinIO or unexpected error",
        },
    )
    @team_org_membership_required
    @object_access_required(may_roll_back_contract)
    def rollback(self, request, pk=None):
        """Roll back to a previous version of a DataContract"""
        try:
            version_id = request.data.get("version_id")
            if not version_id:
                return Response({"error": "Version ID is required"}, status=status.HTTP_400_BAD_REQUEST)

            with transaction.atomic():
                data_contract = DataContractModel.objects.select_for_update().get(id=pk)

                # 1. Read the version to restore, from its snapshot when one exists
                restored_from = DataContractVersion.objects.filter(
                    data_contract=data_contract, minio_version_id=version_id
                ).first()
                if restored_from:
                    yaml_content = restored_from.document
                else:
                    # History from before snapshots existed lives only in MinIO
                    try:
                        obj = client.get_object(
                            DATA_CONTRACTS_BUCKET_NAME, data_contract_object_name(data_contract), version_id=version_id
                        )
                    except S3Error as e:
                        if e.code == "NoSuchVersion":
                            return Response(
                                {"error": "Specified version does not exist"}, status=status.HTTP_404_NOT_FOUND
                            )
                        raise
                    yaml_content = obj.data.decode("utf-8")
                contract_data = yaml.safe_load(yaml_content)

                # 2. Normalize schema field
                schema = contract_data.get("schema", {})
                if isinstance(schema, list) and schema:
                    schema = schema[0]
                contract_data["schema"] = schema
                contract_data.setdefault("customProperties", [])

                # 3. A rollback is a new version: never reuse the restored version number
                major, minor, patch = self.parse_version(data_contract.version)
                contract_data["version"] = f"{major}.{minor}.{patch + 1}"

                # 4. Update DB and publish the restored content as the latest version
                serializer = DataContractSerializer(data_contract, data=contract_data, partial=False)

                if not serializer.is_valid():
                    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

                old_custom_properties = data_contract.custom_properties
                new_custom_properties = serializer.validated_data.get("custom_properties", [])
                access_changed = agent_access_changed(old_custom_properties, new_custom_properties)
                team_changed = serializer.validated_data.get("team", data_contract.team) != data_contract.team
                current_user_id = retrieve_current_user_id(request)
                if (access_changed or team_changed) and not owns_all_governed_products(data_contract, current_user_id):
                    return Response({"detail": GOVERNED_PRODUCT_OWNER_REQUIRED}, status=status.HTTP_403_FORBIDDEN)

                updated_contract = serializer.save()
                publish_data_contract_version(updated_contract, restored_from=restored_from)
                validate_products_later(updated_contract)
                if access_changed:
                    # No contract update audit event exists yet; the audit row
                    # for agent access changes comes with SPEED-1359.
                    logger.info(
                        "agent access of data contract %s changed by %s on rollback: %s -> %s",
                        updated_contract.id,
                        current_user_id,
                        agent_access_value(old_custom_properties),
                        agent_access_value(new_custom_properties),
                    )
                hooks.metadata_changed_on_commit("contract", pk, "updated")

                return Response({"message": "DataContract rolled back successfully"}, status=status.HTTP_200_OK)
        except DataContractModel.DoesNotExist:
            return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)
        except S3Error as e:
            logger.error(f"MinIO error during rollback: {str(e)}")
            return Response({"error": f"MinIO error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        except Exception as e:
            logger.error(f"Unexpected error during rollback: {str(e)}", exc_info=True)
            return Response({"error": f"Unexpected error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class MinioWebhookView(APIView):
    # The route is Keycloak-exempt; MinIO is the only intended caller and it
    # must present the shared webhook token (SPEED-1025).
    permission_classes = [IsMinioWebhookCaller]

    @swagger_auto_schema(
        operation_summary="MinIO webhook — trigger data contract validation",
        operation_description="Receives MinIO bucket notifications. Triggers validation when a parquet file is uploaded; data contract YAML uploads are only acknowledged.",
        tags=["Data Contracts"],
        request_body=openapi.Schema(type=openapi.TYPE_OBJECT, description="MinIO S3 event notification payload"),
        responses={
            200: "Validation triggered",
            400: "Invalid payload",
            404: "Data product or contract not found",
            500: "Unexpected error",
        },
    )
    def post(self, request):
        channel_layer = get_channel_layer()
        if not request.body:
            return Response({"error": "Empty payload"}, status=400)
        try:
            # Parse webhook payload
            payload = json.loads(request.body.decode("utf-8"))
            bucket = payload["Records"][0]["s3"]["bucket"]["name"]
            object_key = unquote(payload["Records"][0]["s3"]["object"]["key"])
            if bucket == DATA_PRODUCTS_BUCKET_NAME and object_key.endswith(".parquet"):
                parquet_file_storage_details = {"location": f"s3://{bucket}/{object_key}", "filepath": object_key}
                # Extract user-id and data-product-name from object key
                match = re.match(r"^([a-zA-Z0-9_\-]+)/([a-zA-Z0-9_\-]+)/", object_key)
                if not match:
                    return Response({"error": "Invalid object key format"}, status=400)
                user_id, data_product_name = match.groups()
                # Fetch data product and trigger validation
                try:
                    data_product = DataProductModel.objects.get(
                        team__members__contains=[{"role": "owner", "id": str(user_id)}],
                        name=data_product_name,
                    )
                    if data_product.data_contract_version is None:
                        return Response("No associated DataContract found for this DataProduct!", status=400)
                    validation_result = trigger_validation(
                        data_product.data_contract_version, parquet_file_storage_details, data_product.id
                    )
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
                            },
                        )
                    except Exception as e:
                        logger.error(f"Failed to send WebSocket notification: {str(e)}")
                    serializer = ValidationResultSerializer(validation_result)
                    return Response(serializer.data, status=200)
                except DataProductModel.DoesNotExist:
                    return Response("DataProduct not found", status=404)
                except Exception as e:
                    return Response({"error": f"Unexpected error: {str(e)}"}, status=500)

            elif bucket == DATA_CONTRACTS_BUCKET_NAME and object_key.endswith(".yaml"):
                # Can arrive before the new version commits, so validate_products_later validates instead.
                # Always 200: MinIO retries any other answer.
                return Response({"message": "Data contract upload received"}, status=status.HTTP_200_OK)
        except Exception as e:
            return Response(f"Error: {str(e)}", status=500)


def trigger_validation(data_contract_version, parquet_file_storage_details, data_product_id):
    """
    Validate a data product against the data contract version it uses and save results to DB.

    The version's stored YAML is used, not the latest MinIO object, so a product is always
    checked against exactly the version recorded for it.
    """
    try:
        data_contract = data_contract_version.data_contract
        data_contract_id = data_contract.id
        data_product = DataProductModel.objects.get(id=data_product_id) if data_product_id else None
        data_contract_dict = yaml.safe_load(data_contract_version.document)

        temp_file_path = None
        # Only the run that holds the lock writes and removes the step (SPEED-1885).
        marked_steps = False
        step_run_id = uuid.uuid4().hex
        try:
            with validation_lock(
                os.path.join(tempfile.gettempdir(), f"datacontract_{data_contract_id}.lock"), timeout=60
            ):
                marked_steps = True
                run_steps.mark(data_contract_id, run_steps.PREPARING, data_product_id, step_run_id)
                # Dynamically update the servers field with the provided location and filepath
                updated_servers = data_contract_dict["servers"][0].copy()  # Base server config
                updated_servers.update(
                    {
                        "location": parquet_file_storage_details["location"],
                        "filepath": parquet_file_storage_details["filepath"],
                    }
                )
                data_contract_dict["servers"] = [updated_servers]
                data_contract_dict = stored_types.with_stored_physical_types(
                    data_contract_dict, stored_types.read_stored_column_types(data_contract_dict)
                )

                # Create a temporary file and write YAML content to it
                with tempfile.NamedTemporaryFile(mode="w", delete=False, suffix=".yaml") as temp_yaml_file:
                    yaml.safe_dump(data_contract_dict, temp_yaml_file)
                    temp_yaml_file.flush()
                    temp_file_path = temp_yaml_file.name
                # Run Validation using DataContract Python library. Field
                # presence/type checks match the real file's columns by exact
                # name (case-sensitive, confirmed empirically) -- "id" and
                # "ID" are different fields here, so they must stay different
                # everywhere a data contract's schema is authored or matched.
                run_steps.mark(data_contract_id, run_steps.CHECKING, data_product_id, step_run_id)
                run = run_data_contract_test(temp_file_path)
                run_steps.mark(data_contract_id, run_steps.SAVING, data_product_id, step_run_id)

            # Rule metadata comes from the same pinned version the checks ran against.
            checks_results = format_cli_checks(run.checks, data_contract_dict.get("schema"))
            dimension_summary = build_dimension_summary(checks_results)
            # Format logs
            logs = [
                {"level": log.level, "message": log.message, "timestamp": log.timestamp.isoformat()} for log in run.logs
            ]
            # Prepare details JSON
            details = {"server": run.server, "logs": logs}
            validation_result = {
                "id": str(run.runId),
                "data_contract": data_contract,
                "data_product": data_product,
                "data_contract_version": run.dataContractVersion,
                "timestamp_start": run.timestampStart,
                "timestamp_end": run.timestampEnd,
                "result": run.result.value,
                "checks": checks_results,
                "summary": dimension_summary,
                **compliance(checks_results),
                "details": details,
            }

            # Save validation result to database
            ValidationResult.objects.create(**validation_result)
            # The result is in: the run is over for the person watching it.
            run_steps.clear(data_contract_id, step_run_id)
            marked_steps = False
            hooks.metadata_changed_on_commit("contract", str(data_contract.id), "updated")
            if data_product is not None:
                product_conformity.update_later(data_product, data_contract.schema, checks_results)

            # Notify consumers on validation failure
            if run.result.value == "failed":
                notification_service = NotificationService()
                # Fetch users who own, edit or consume the data product (permissions are DataProductScope values)
                user_roles = list_users_with_roles_on_data_product(data_product_id)
                notifiedUserIds = set()
                for user in user_roles:
                    if any(role in ["own", "edit", "consume"] for role in user.get("permissions", [])):
                        notifiedUserIds.add(user["user_id"])
                data_contract_owner_id = next(
                    (member.get("userID") for member in data_contract.team if member.get("role") == "owner"), None
                )
                if data_contract_owner_id:
                    notifiedUserIds.add(data_contract_owner_id)  # Add data contract owner to notification list
                formatted_message, notification_metadata = validation_failure_notification(
                    data_product, data_product_id, checks_results, run.timestampEnd
                )
                # Send notification
                for user_id in notifiedUserIds:
                    try:
                        notification_service.notify_user_sync(
                            user_id=user_id,
                            message=formatted_message,
                            title="Data Contract Validation Failure",
                            notification_type="VALIDATION_FAILURE",
                            metadata=notification_metadata,
                        )
                    except Exception as e:
                        logger.error(f"Failed to send notification to user {user_id}: {str(e)}")

            return validation_result

        except (LockException, DataContractTestBusy):
            logger.info("Validation skipped: lock busy for data contract %s", data_contract_id)
            return {
                "error": "Validation already running for this data contract. Please try again shortly.",
                "code": "VALIDATION_LOCKED",
            }

        finally:
            if marked_steps:
                run_steps.clear(data_contract_id, step_run_id)
            if temp_file_path and os.path.exists(temp_file_path):
                os.remove(temp_file_path)
    except DataContractModel.DoesNotExist:
        return {"error": "Data contract not found"}
    except Exception as e:
        logger.exception(
            "Unexpected error while validating data contract version %s", getattr(data_contract_version, "pk", None)
        )
        return {"error": f"Unexpected error: {str(e)}"}


VALIDATION_LOCK_ATTEMPTS = 3


def validate_products_later(data_contract):
    """Validate the data contract's products once the new version is committed, off the request."""
    if not DataProductModel.objects.filter(data_contract_version__data_contract=data_contract).exists():
        return
    data_contract_id = data_contract.id
    transaction.on_commit(
        lambda: threading.Thread(target=_validate_products_in_thread, args=(data_contract_id,), daemon=True).start()
    )


def _validate_products_in_thread(data_contract_id):
    try:
        validate_data_contract_products(data_contract_id)
    finally:
        # This thread's own connection; one still inside a transaction (a test running it inline) is not ours.
        if not connection.in_atomic_block:
            connection.close()


def validate_data_contract_products(data_contract_id):
    """Validate each product of the data contract against the version it is linked to now."""
    channel_layer = get_channel_layer()
    product_ids = DataProductModel.objects.filter(data_contract_version__data_contract_id=data_contract_id).values_list(
        "id", flat=True
    )
    for product_id in list(product_ids):
        validation_result = _validate_current_version(product_id)
        if validation_result is None:
            continue
        if "error" in validation_result:
            logger.warning("Validation of data product %s failed: %s", product_id, validation_result["error"])
            continue
        try:
            async_to_sync(channel_layer.group_send)(
                f"data_product_{product_id}",
                {
                    "type": "validation_update",
                    "payload": {"data_product_id": str(product_id), "validation_id": str(validation_result["id"])},
                },
            )
        except Exception as e:
            logger.error(f"Failed to send WebSocket notification: {str(e)}")


def _validate_current_version(product_id):
    # The version is read again on each attempt, so a later edit is never validated against an older version.
    validation_result = None
    for _ in range(VALIDATION_LOCK_ATTEMPTS):
        data_product = (
            DataProductModel.objects.select_related("data_contract_version__data_contract")
            .filter(id=product_id)
            .first()
        )
        if data_product is None or data_product.data_contract_version is None:
            return None
        try:
            filepath = data_product_object_key(data_product)
        except ValidationError:
            logger.warning("Skipping validation of data product %s: its owner cannot be read", product_id)
            return None
        storage_details = {"location": f"s3://{DATA_PRODUCTS_BUCKET_NAME}/{filepath}", "filepath": filepath}
        validation_result = trigger_validation(data_product.data_contract_version, storage_details, data_product.id)
        if validation_result.get("code") != "VALIDATION_LOCKED":
            return validation_result
    return validation_result


# ---------------------------------------------------------------------------
# Schema import preview: POST /api/datacontract/import-file/
# ---------------------------------------------------------------------------

# Extension -> MIME allowlist for schema import: CSV, Parquet, JSON, NDJSON
# or Excel, read as plain tabular data.
_IMPORT_DATA_EXTENSIONS = {
    ".csv": ["text/csv", "text/plain", "application/csv"],
    ".json": ["application/json", "text/plain", "application/x-ndjson"],
    ".ndjson": ["application/x-ndjson", "text/plain"],
    ".parquet": ["application/octet-stream"],
    ".xlsx": [
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "application/octet-stream",
        "application/zip",
    ],
}


_IMPORT_PATH_TOKEN_RE = re.compile(r"(?<![A-Za-z0-9_])[/\\][A-Za-z0-9_./\\-]{1,}")


def _redact_paths(text: str) -> str:
    """Blind absolute filesystem paths in an error message before it reaches a client."""
    if not text:
        return text
    return _IMPORT_PATH_TOKEN_RE.sub("<path>", text)


# Stable machine code for the unexpected-failure 500 body: dependency exception
# text (DuckDB, PyArrow, filesystem) can carry temp paths and SQL fragments, so
# callers get a code they can map, and the details stay in the server log.
SCHEMA_IMPORT_FAILED_CODE = "schema_import_failed"


class ImportSchemaFileView(APIView):
    """POST /api/datacontract/import-file/ -- schema-import preview.

    Infers a schema proposal from an uploaded data file (CSV, Parquet, JSON,
    Excel) and returns it for the frontend wizard to review. Pure preview: it
    creates no DataContract row and writes nothing to MinIO.
    """

    parser_classes = (MultiPartParser,)
    keycloak_scopes = {"POST": "data-contract:add"}
    throttle_scope = "upload"

    @swagger_auto_schema(
        operation_summary="Preview a data contract schema import",
        operation_description=(
            "Infers a schema proposal from an uploaded data file "
            "(CSV, Parquet, JSON, Excel). Nothing is persisted; the caller "
            "reviews the returned proposal (properties, sample rows, warnings) before creating a contract."
        ),
        tags=["Data Contracts"],
        responses={
            200: "Schema proposal (schema name, physical type, properties, sample rows, warnings)",
            400: "Unsupported extension, MIME mismatch or unparseable file",
            403: "Missing data-contract:add scope",
            413: "Uploaded file exceeds the size limit",
            500: "Unexpected failure during import (stable code: schema_import_failed)",
            503: "Virus scanner unavailable",
        },
    )
    def post(self, request, format=None):
        uploaded_file = request.FILES.get("uploadedFile")
        if not uploaded_file:
            return Response(
                {"status": "Fail", "message": "No file uploaded"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if uploaded_file_is_too_large(uploaded_file):
            return uploaded_file_exceeds_limit_response(uploaded_file)

        name = uploaded_file.name
        file_extension = os.path.splitext(name)[1].lower()
        if file_extension not in _IMPORT_DATA_EXTENSIONS:
            return Response(
                {
                    "status": "Fail",
                    "message": (
                        f"Extension {file_extension or '(missing)'} is not supported for schema import. "
                        "Use .csv, .parquet, .json, .ndjson or .xlsx."
                    ),
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Sniff more than the pipeline's 2048 bytes: libmagic needs the OOXML
        # zip layout (word/, [Content_Types].xml) before it classifies an .xlsx
        # as spreadsheetml; under 2KiB it falls back to application/octet-stream
        # and would reject every legitimate upload.
        mime_type = magic.from_buffer(uploaded_file.read(8192), mime=True)
        uploaded_file.seek(0)
        if mime_type not in _IMPORT_DATA_EXTENSIONS[file_extension]:
            return Response(
                {"status": "Fail", "message": f"MIME type {mime_type} not allowed for {file_extension}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            scan_result = scan_file_for_viruses(uploaded_file)
        except ClamAVScanError:
            return virus_scan_unavailable_response()
        if scan_result is not None:
            logger.error(f"Malicious Data Contract import file uploaded : {scan_result}")
            return Response(
                {"errorMessage": f"Malicious File Upload: {scan_result}"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        # seeking to 0 in the uploaded_file because scan_stream does not release the pointer
        uploaded_file.seek(0)

        # The importers take a path, not a stream, so spool the upload to a
        # temp file and delete it in a finally -- on the success and the
        # failure path alike.
        tmp_file_path = None
        try:
            with tempfile.NamedTemporaryFile(mode="wb", delete=False, suffix=file_extension or ".bin") as tmp_file:
                for chunk in uploaded_file.chunks():
                    tmp_file.write(chunk)
                tmp_file_path = tmp_file.name

            proposal = import_schema_file(tmp_file_path, filename=name)
        except SchemaImportError as exc:
            return Response(
                {"status": "Fail", "message": _redact_paths(str(exc))},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except Exception:  # noqa: BLE001 - never leak a traceback to the client
            logger.error("Schema import failed unexpectedly", exc_info=True)
            return Response(
                {"error": "Unexpected error during schema import.", "code": SCHEMA_IMPORT_FAILED_CODE},
                status=500,
            )
        finally:
            if tmp_file_path and os.path.exists(tmp_file_path):
                os.remove(tmp_file_path)

        return Response(proposal.to_dict(), status=status.HTTP_200_OK)

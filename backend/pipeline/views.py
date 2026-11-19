import json
import logging
import os
import re
import time
from datetime import datetime
from io import BytesIO
from urllib.parse import urljoin

import magic
import pandas as pd
import requests
from django.conf import settings
from django.core.paginator import Paginator
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from minio.commonconfig import REPLACE, CopySource
from minio.error import S3Error
from rest_framework import status
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from connection.connectors.dhis2 import PASSWORD_VARIABLE as DHIS2_PASSWORD_VARIABLE
from connection.connectors.dhis2 import USERNAME_VARIABLE as DHIS2_USERNAME_VARIABLE
from connection.services import CONNECTION_PARAMETER
from connection.services import variable_name as connection_variable_name
from core.permissions import IsKeycloakAuthenticated, IsNotOrganizationAdmin
from data_product import conformity as product_conformity
from data_product.access_types import merged_pipeline_access_error
from data_product.models import DataProduct
from hop import manager as hop_manager
from hop.views import read_workspace_state
from pipeline.owner_links import ensure_owner
from pipeline.team_links import SEVERAL_TEAMS_MESSAGE, team_for_user
from process.views import may_access_dag
from utils.aead import AeadError, decrypt_text, encrypt_text
from utils.airflow import get_airflow_client, is_hop_pipeline_task
from utils.audit_logger import log_pipeline_created, log_pipeline_deleted
from utils.clamav import ClamAVScanError, scan_file_for_viruses, virus_scan_unavailable_response
from utils.hop_pipeline_generator import generate_hop_pipeline
from utils.keycloak_auth import (
    DataProductScope,
    get_current_user_id,
    get_user_by_id,
    retrieve_current_user_id,
    user_has_dp_permission,
)
from utils.minio import client
from utils.ssrf_guard import UnsafeURLError, validate_allowlisted_https_url
from utils.update_hpl_file import (
    dhis2_api_root,
    set_pipeline_parameter,
    update_cohis_pipeline_template,
    update_hpl_file_data,
)
from utils.upload_limits import file_too_large_response, uploaded_file_is_too_large

from . import conformity, template_fill
from .external_files import external_files_prefix
from .models import Pipeline
from .validator import check_pipeline_validity

logger = logging.getLogger(__name__)
DHIS2_PASSWORD_CONTEXT = "password:dhis2"
HOP_PASSWORD_CONTEXT = "password:hop"
# What hop-encrypt.sh returns on success, and the only thing worth storing.
HOP_ENCRYPTED_PASSWORD = re.compile(r"Encrypted [0-9a-zA-Z]+")
PIPELINES_BUCKET = "pipelines"


FHIR_TEMPLATE = template_fill.FHIR_TEMPLATE
API_TEMPLATE = template_fill.API_TEMPLATE
ADHMAT_TEMPLATE = template_fill.ADHMAT_TEMPLATE
WEB_FILE_TEMPLATE = template_fill.WEB_FILE_TEMPLATE


def _saved_connection(user_id, connection_id, connector_type, label):
    """The settings of a saved connection of ``connector_type`` that ``user_id`` may use.

    Returns ``(values, None)``, or ``(None, response)`` to send back as is.
    """
    from connection import services as connection_services

    connection = connection_services.get_visible(user_id, connection_id) if user_id else None
    if connection is None or connection.connector_type != connector_type:
        return None, Response(
            {"status": "error", "message": f"Saved {label} connection not found."},
            status=status.HTTP_404_NOT_FOUND,
        )
    try:
        return {**connection_services.values_of(connection), "connection": connection}, None
    except AeadError:
        logger.exception("Could not read the secrets of a saved %s connection", label)
        return None, Response(
            {"status": "error", "message": "Could not read the saved connection."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )


def _saved_dhis2_login(user_id, connection_id):
    return _saved_connection(user_id, connection_id, "dhis2", "DHIS2")


def _fill_from_connection(pipeline, user_id, name, hpl_file_path, fill, connection):
    """Fill the pipeline's copy of its template with ``fill`` and name ``connection`` in it.

    Returns None, or a response to send back after the pipeline was discarded.
    """
    try:
        xml_content = client.get_object("pipelines", hpl_file_path).read()
        updated_content = set_pipeline_parameter(
            fill(xml_content),
            CONNECTION_PARAMETER,
            str(connection.id),
            "Saved SpeedyMesh connection the login is read from at run time",
        )
    except ValueError as unusable:
        discard_created_pipeline(pipeline, user_id, name)
        return Response({"status": "error", "message": str(unusable)}, status=status.HTTP_400_BAD_REQUEST)
    try:
        updated_bytes_io = BytesIO(updated_content.encode("utf-8"))
        client.put_object(
            "pipelines",
            hpl_file_path,
            data=updated_bytes_io,
            length=len(updated_bytes_io.getvalue()),
            content_type="application/xml",
        )
    except Exception:
        discard_created_pipeline(pipeline, user_id, name)
        return Response(
            {"status": "error", "message": "Updating file in Minio failed"},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )
    return None


def pipeline_directory_marker(user_id, name):
    """Return the MinIO object that represents a pipeline's parent directory."""
    return f"pipelines-created/{user_id}/{name}/"


def workspace_unavailable_response(username):
    """Answer for an upload when the user has no running Hop workspace.

    A workspace whose start failed for a classified reason (the image is not
    present on this host, SPEED-912 family) answers 503 with that reason, so the
    caller learns what to fix instead of a 404 that reads like a wrong URL.
    Without a recorded failure the historical 404 stays.
    """
    try:
        state = read_workspace_state(username)
    except Exception:
        logger.warning("could not read the workspace state for %s", username, exc_info=True)
        state = None
    if state and state.get("state") == "error" and state.get("reason"):
        return Response(
            {
                "status": "Fail",
                "message": f"Hop workspace unavailable: {state.get('message', '')}",
                "reason": state["reason"],
            },
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    return Response(
        {"status": "Fail", "message": "user's hop instance not found"},
        status=status.HTTP_404_NOT_FOUND,
    )


class PipelineStorageError(Exception):
    """
    Raised when the Minio-backed pipeline storage cannot be reached or is inconsistent.
    """


def ensure_pipeline_directory_marker(user_id, name):
    """Create the directory marker required by Hop's MinIO VFS when absent.

    Object stores do not have real directories. Hop's MinIO VFS, unlike the
    retired FTP bridge, requires a zero-byte object ending in ``/`` before it
    will save a file beneath that prefix.
    """
    marker = pipeline_directory_marker(user_id, name)
    try:
        client.stat_object(PIPELINES_BUCKET, marker)
    except S3Error as error:
        if error.code not in {"NoSuchKey", "NoSuchObject"}:
            logger.exception("Failed to check pipeline directory marker %s", marker)
            raise PipelineStorageError("Unable to prepare pipeline storage") from error
        try:
            marker_data = BytesIO(b"")
            client.put_object(
                PIPELINES_BUCKET,
                marker,
                data=marker_data,
                length=0,
                content_type="application/x-directory",
            )
        except Exception as put_error:
            logger.exception("Failed to create pipeline directory marker %s", marker)
            raise PipelineStorageError("Unable to prepare pipeline storage") from put_error
    except Exception as error:
        logger.exception("Failed to check pipeline directory marker %s", marker)
        raise PipelineStorageError("Unable to prepare pipeline storage") from error
    return marker


def discard_created_pipeline(pipeline, user_id, name):
    """Remove everything a failed create wrote, storage included.

    The row is created and the template copied into MinIO before the request
    can fail, but every refusal path called ``pipeline.delete()`` only, and
    ``Pipeline`` has no storage cleanup on delete. That left
    ``pipelines-created/{user}/{name}/`` and the copied HPL behind with nothing
    left to reclaim them, since the row that named them is gone (SPEED-1060).

    Cleanup never masks the refusal it is cleaning up after: a storage error
    here is logged, and the caller still answers with the original reason.
    """
    prefix = pipeline_directory_marker(user_id, name)
    try:
        objects = client.list_objects("pipelines", prefix=prefix, recursive=True, include_version=True)
        for obj in objects:
            client.remove_object("pipelines", obj.object_name, version_id=obj.version_id)
    except Exception:
        logger.exception("Failed to remove pipeline storage under %s after a refused create", prefix)

    pipeline.delete()


class EditAccessProcess:
    def __init__(self, file):
        self.file = file
        self.max_retries = 5
        self.retry_interval = 1

    def request_edit(self, path):
        payload = json.dumps(path)
        for attempt in range(self.max_retries):
            try:
                with open(self.file, "w") as config:
                    config.write(payload)
                logger.info(f"File {self.file} successfully written.")
                break

            except (OSError, IOError) as e:
                logger.error(f"Error writing to file {self.file}: {str(e)}")

                if attempt < self.max_retries - 1:
                    logger.info(f"Retrying to write to {self.file} in {self.retry_interval} seconds...")
                    time.sleep(self.retry_interval)
                else:
                    logger.error(f"Failed to write to {self.file} after {self.max_retries} attempts.")
                    raise Exception(f"Failed to edit file {self.file} after {self.max_retries} attempts.") from e

    def remote_request_edit(self, payload):
        for attempt in range(self.max_retries):
            try:
                data = BytesIO(json.dumps(payload).encode("utf-8"))
                client.put_object(
                    "pipelines",
                    self.file.lstrip("/"),
                    data=data,
                    length=data.getbuffer().nbytes,
                )
                break
            except Exception:
                if attempt < self.max_retries - 1:
                    time.sleep(self.retry_interval)
                else:
                    raise Exception(f"Failed to edit file {self.file} after {self.max_retries} attempts.") from None


def _source_fingerprint_of(hpl_file_path):
    """The created pipeline's source fingerprint, or "" when its file can't be read."""
    try:
        return conformity.source_fingerprint(client.get_object("pipelines", hpl_file_path).read())
    except Exception:
        logger.warning("Could not fingerprint the source of %s", hpl_file_path)
        return ""


class PipelineListView(APIView):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {
        "POST": "pipeline:add",
        "GET": "pipeline:read",
    }

    def __init__(self):
        self.permitted_characters_regex = re.compile(r'^[^\s!@#$%^&*()+=[\]{}\\|;:\'",<>/?]*$')

    @swagger_auto_schema(
        operation_summary="List pipelines",
        operation_description="Returns paginated pipelines for the current user. Supports `search`, `filter_field`, `filter_value`, `page`, and `page_size` (-1 returns all) query params.",
        tags=["Pipelines"],
        manual_parameters=[
            openapi.Parameter("page", openapi.IN_QUERY, type=openapi.TYPE_INTEGER),
            openapi.Parameter(
                "page_size", openapi.IN_QUERY, type=openapi.TYPE_STRING, description="Items per page, or -1 for all"
            ),
            openapi.Parameter("search", openapi.IN_QUERY, type=openapi.TYPE_STRING),
            openapi.Parameter("filter_field", openapi.IN_QUERY, type=openapi.TYPE_STRING),
            openapi.Parameter("filter_value", openapi.IN_QUERY, type=openapi.TYPE_STRING),
        ],
        responses={200: openapi.Response(description="Paginated pipeline list")},
    )
    def get(self, request, query=None):
        """Get pipelines with pagination and search"""
        user_id = get_current_user_id(request)
        page = int(request.query_params.get("page", 1))
        page_size = request.query_params.get("page_size", 10)
        # Special value -1 means get all items
        if page_size != "-1":
            page_size = min(int(page_size), 50)
        search_term = request.query_params.get("search", query)
        filter_field = request.query_params.get("filter_field")
        filter_value = request.query_params.get("filter_value")

        try:
            # Query from PostgreSQL using optimized indexes
            queryset = Pipeline.objects.filter(owner_id=user_id)
            if search_term:
                queryset = queryset.filter(name__icontains=search_term)
            if filter_field and filter_value:
                if filter_field.endswith("__ne"):
                    queryset = queryset.exclude(**{filter_field[:-4]: filter_value})
                else:
                    queryset = queryset.filter(**{filter_field: filter_value})
            queryset = queryset.order_by("-created")

            # Handle pagination
            if page_size == "-1":
                # Return all items without pagination
                total_items = queryset.count()
                pipelines = [
                    {
                        "name": p.name,
                        "description": p.description,
                        "check_status": p.check_status,
                        "check_text": p.check_text,
                        "created": p.created.isoformat(),
                    }
                    for p in queryset
                ]

                return Response(
                    {
                        "status": "success",
                        "data": pipelines,
                        "pagination": {
                            "page": 1,
                            "page_size": total_items,
                            "total_items": total_items,
                            "total_pages": 1,
                        },
                    }
                )
            else:
                # Use pagination
                paginator = Paginator(queryset, page_size)
                page_obj = paginator.get_page(page)

                pipelines = [
                    {
                        "name": p.name,
                        "description": p.description,
                        "check_status": p.check_status,
                        "check_text": p.check_text,
                        "created": p.created.isoformat(),
                    }
                    for p in page_obj
                ]

                return Response(
                    {
                        "status": "success",
                        "data": pipelines,
                        "pagination": {
                            "page": page,
                            "page_size": page_size,
                            "total_items": paginator.count,
                            "total_pages": paginator.num_pages,
                        },
                    }
                )
        except Exception as e:
            return Response({"status": "error", "message": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @swagger_auto_schema(
        operation_summary="Create a pipeline from a template",
        operation_description="Creates a new pipeline in MinIO from a selected template. Supports COHIS and DHIS2 integration params.",
        tags=["Pipelines"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["name", "template"],
            properties={
                "name": openapi.Schema(type=openapi.TYPE_STRING),
                "description": openapi.Schema(type=openapi.TYPE_STRING),
                "template": openapi.Schema(type=openapi.TYPE_STRING),
                "password": openapi.Schema(type=openapi.TYPE_STRING),
            },
        ),
        responses={
            201: openapi.Response(description="Pipeline created"),
            400: "Validation error",
            409: "Pipeline already exists, or the owner is in several teams",
            500: "Internal server error",
        },
    )
    def post(self, request):
        """Create a pipeline from a chosen template for a specific user"""
        user_id = retrieve_current_user_id(request)
        name = request.data.get("name")
        description = request.data.get("description")
        template = request.data.get("template")
        password = request.data.get("password")
        dataElements = request.data.get("dataElements")
        period = request.data.get("period")
        orgUnitLevel = request.data.get("orgUnitLevel")
        # The wizard has always sent these two and the backend has always
        # ignored them, leaving every pipeline pointed at the template's own
        # pinned playground host (SPEED-1056).
        dhis2_url = request.data.get("urlName")
        dhis2_user = request.data.get("userName")
        # With a saved connection the pipeline file keeps only variable
        # references to the login; Airflow fills them in for each run
        # (airflow/plugins/speedymesh/connections.py).
        saved_connection = None
        fhir_url = None
        api_url = None
        adhmat_url = None
        file_url = None
        connection_id = request.data.get("connectionId")
        if template == ADHMAT_TEMPLATE:
            if not connection_id:
                return Response(
                    {"status": "error", "message": "Choose a saved ADHMAT connection."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            saved, refusal = _saved_connection(user_id, connection_id, "adhmat", "ADHMAT")
            if refusal is not None:
                return refusal
            saved_connection, adhmat_url = saved["connection"], saved["base_url"]
            try:
                validate_allowlisted_https_url(adhmat_url, settings.ADHMAT_ALLOWED_HOSTS)
            except UnsafeURLError as invalid:
                return Response({"status": "error", "message": str(invalid)}, status=status.HTTP_400_BAD_REQUEST)
        elif connection_id and template == WEB_FILE_TEMPLATE:
            saved, refusal = _saved_connection(user_id, connection_id, "web_file", "web CSV")
            if refusal is not None:
                return refusal
            saved_connection, file_url = saved["connection"], saved["url"]
            try:
                validate_allowlisted_https_url(file_url, settings.WEB_FILE_ALLOWED_HOSTS)
            except UnsafeURLError as invalid:
                return Response({"status": "error", "message": str(invalid)}, status=status.HTTP_400_BAD_REQUEST)
        elif connection_id and template == API_TEMPLATE:
            saved, refusal = _saved_connection(user_id, connection_id, "rest_api", "REST API")
            if refusal is not None:
                return refusal
            saved_connection, api_url = saved["connection"], saved["base_url"]
            try:
                validate_allowlisted_https_url(api_url, settings.REST_API_ALLOWED_HOSTS)
            except UnsafeURLError as invalid:
                return Response({"status": "error", "message": str(invalid)}, status=status.HTTP_400_BAD_REQUEST)
        elif connection_id and template == FHIR_TEMPLATE:
            saved, refusal = _saved_connection(user_id, connection_id, "fhir", "FHIR")
            if refusal is not None:
                return refusal
            saved_connection, fhir_url = saved["connection"], saved["base_url"]
            try:
                validate_allowlisted_https_url(fhir_url, settings.FHIR_ALLOWED_HOSTS)
            except UnsafeURLError as invalid:
                return Response({"status": "error", "message": str(invalid)}, status=status.HTTP_400_BAD_REQUEST)
        elif connection_id:
            saved, refusal = _saved_dhis2_login(user_id, connection_id)
            if refusal is not None:
                return refusal
            saved_connection = saved["connection"]
            dhis2_url, dhis2_user, password = saved["base_url"], saved["username"], saved["password"]
        cohis_token = request.data.get("cohisToken")
        cohis_datasets = request.data.get("cohisDatasets", [])  # Support multiple datasets

        # Backward compatibility: if cohisDataset is provided, use it as a single-item list
        cohis_dataset = request.data.get("cohisDataset")
        if cohis_dataset and not cohis_datasets:
            cohis_datasets = [cohis_dataset]

        # Server-side module policy: reject COHIS pipeline creation when the
        # integration is disabled for this deployment. A COHIS create is any
        # request carrying COHIS parameters or selecting a COHIS template
        requests_cohis = bool(cohis_token or cohis_datasets) or (bool(template) and "cohis" in template.lower())
        if requests_cohis and not settings.COHIS_ENABLED:
            return Response(
                {
                    "status": "error",
                    "code": "COHIS_DISABLED",
                    "message": "COHIS integration is disabled for this deployment.",
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        if not self.permitted_characters_regex.search(name):
            return Response(
                {"status": "Fail", "message": "Pipeline name contains unpermitted characters"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        # A template identifier addresses one object, never a path. Resolution
        # below tries the global prefix first and only then falls back to the
        # caller's own, so a value carrying a separator ("<other-user-id>/name")
        # resolves into someone else's prefix on the first attempt and gets
        # copied. The same regex that guards the pipeline name rejects "/" and
        # "\", which leaves exactly the two shapes the template list endpoint
        # enumerates: a flat global template, or one of the caller's own.
        # Checked here, before the Pipeline row is created, so a rejected
        # request does not leave an orphan record behind.
        if template and not self.permitted_characters_regex.search(template):
            return Response(
                {"status": "Fail", "message": "Template contains unpermitted characters"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        dhis2_parameters = {
            "urlName": dhis2_url,
            "userName": dhis2_user,
            "password": password,
            "dataElements": dataElements,
            "period": period,
            "orgUnitLevel": orgUnitLevel,
        }
        if template in template_fill.DHIS2_TEMPLATES:
            missing = [key for key, value in dhis2_parameters.items() if not value]
            if missing:
                return Response(
                    {
                        "status": "error",
                        "code": "DHIS2_PARAMETERS_REQUIRED",
                        "message": "Missing required DHIS2 parameters: " + ", ".join(missing),
                        "fields": missing,
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            # The server's shape, checked before the row and the MinIO copy
            # exist, so a URL carrying a query string or a fragment (SPEED-1060)
            # is refused with nothing left to clean up. It is a pure string
            # check, so it runs before the allowlist, which resolves the host
            # over the network.
            try:
                dhis2_api_root(dhis2_url)
            except ValueError as invalid:
                return Response(
                    {"status": "error", "message": str(invalid)},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        pipeline_folder = f"pipelines-created/{user_id}/{name}/"
        hpl_file_path = f"{pipeline_folder}{name}.hpl"

        try:
            if not ensure_owner(user_id):
                return Response(
                    {"status": "Fail", "message": "Your account could not be verified. Try again shortly."},
                    status=status.HTTP_503_SERVICE_UNAVAILABLE,
                )
            owner_team = team_for_user(user_id)
            if owner_team.count > 1:
                return Response(
                    {"status": "Fail", "message": SEVERAL_TEAMS_MESSAGE},
                    status=status.HTTP_409_CONFLICT,
                )
            if Pipeline.objects.filter(owner_id=user_id, name=name).exists():
                return Response(
                    {"status": "Fail", "message": f"Pipeline already exists with name {name}"},
                    status=409,
                )
            # Create pipeline in PostgreSQL
            pipeline = Pipeline.objects.create(
                name=name,
                description=description,
                owner_id=user_id,
                team=owner_team.team,
                minio_path=hpl_file_path,
                check_status="pending",
                check_text="",
                connection_id=saved_connection.id if saved_connection else None,
            )
            ensure_pipeline_directory_marker(user_id, name)
            if template:
                template_path = f"templates/{template}"
                try:
                    client.stat_object("pipelines", template_path)
                except Exception:
                    template_path = f"templates/{user_id}/{template}"
                    client.stat_object("pipelines", template_path)

                client.copy_object(
                    "pipelines",
                    hpl_file_path,
                    CopySource("pipelines", template_path),
                    metadata_directive=REPLACE,
                )

            if (password or saved_connection) and dataElements and period and orgUnitLevel:
                if saved_connection:
                    # Nothing to encrypt: the file references the run-time
                    # variables, and the values arrive with each run.
                    password = None
                    encryptedPassword = "${%s}" % connection_variable_name(saved_connection.id, DHIS2_PASSWORD_VARIABLE)
                    file_username = "${%s}" % connection_variable_name(saved_connection.id, DHIS2_USERNAME_VARIABLE)
                else:
                    file_username = dhis2_user
                    try:
                        password_envelope = encrypt_text(
                            password,
                            context=HOP_PASSWORD_CONTEXT,
                        )
                        password = None
                        dockerClient = hop_manager.get_client()
                        container = hop_manager.find_hop_server(dockerClient)
                        if container is None:
                            raise hop_manager.HopServerNotFound(hop_manager.hop_server_reference())
                        command = [
                            # The executor attaches the JMX exporter through
                            # JAVA_TOOL_OPTIONS (in the runtime environment), and every JVM
                            # started in that container inherits it. The long lived
                            # Hop server already holds the agent's port, so a second
                            # JVM aborts in JNI_CreateJavaVM before it reaches main.
                            #
                            # UNSET it, do not blank it. A JVM started with an empty
                            # JAVA_TOOL_OPTIONS still announces "Picked up
                            # JAVA_TOOL_OPTIONS:" on stderr, exec_run merges stderr
                            # into the output unless it is demultiplexed, and this
                            # output is written straight into the pipeline as the
                            # encrypted password. Measured in the container:
                            #   JAVA_TOOL_OPTIONS=       -> "Picked up ..." + "Encrypted ..."
                            #   env -u JAVA_TOOL_OPTIONS -> "Encrypted ..."
                            "env",
                            "-u",
                            "JAVA_TOOL_OPTIONS",
                            "/opt/hop/hop-encrypt.sh",
                            "-hop",
                            decrypt_text(
                                password_envelope,
                                context=HOP_PASSWORD_CONTEXT,
                            ),
                        ]
                        # demux so a future warning on stderr can never be mistaken
                        # for ciphertext, whatever the image decides to print.
                        result = container.exec_run(command, demux=True)
                    except AeadError:
                        raise
                    except hop_manager.HopServerNotFound as missing:
                        discard_created_pipeline(pipeline, user_id, name)
                        return Response(
                            {"status": "error", "message": f"Hop server container not found: no {missing}"},
                            status=500,
                        )
                    except Exception:
                        discard_created_pipeline(pipeline, user_id, name)
                        # Answered 200 with {"status": "error"}, so a broken create
                        # read as a success to anything checking the status code
                        # (SPEED-1060).
                        return Response(
                            {"status": "error", "message": "Docker container error"},
                            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                        )

                    # demux=True makes docker-py return a (stdout, stderr) pair; either
                    # side may be None but the pair is guaranteed. Unpack it directly so
                    # that losing demux in a later refactor raises here, instead of
                    # quietly handing the merged stream back as the password.
                    stdout, stderr = result.output
                    if result.exit_code == 0:
                        encryptedPassword = (stdout or b"").decode().strip()
                        # Hop returns "Encrypted <hash>" and that whole string is the
                        # value the pipeline stores. Anything else means the helper
                        # printed something we would otherwise save as a password.
                        if not HOP_ENCRYPTED_PASSWORD.fullmatch(encryptedPassword):
                            logger.error("The password helper returned an unexpected shape; refusing to store it")
                            discard_created_pipeline(pipeline, user_id, name)
                            return Response(
                                {"status": "error", "message": "Password encryption returned an unexpected result"},
                                status=500,
                            )
                    else:
                        discard_created_pipeline(pipeline, user_id, name)
                        return Response(
                            {
                                "status": "error",
                                "message": f"Password encryption failed: {(stderr or stdout or b'').decode()}",
                            },
                            status=500,
                        )

                response = client.get_object("pipelines", hpl_file_path)
                xml_content = response.read()
                # The allowlist resolves the host, so it runs only once the row
                # and the copy exist. A refusal here removes both, storage
                # included, rather than leaving an orphan prefix behind
                # (SPEED-1060).
                #
                # Gated on the server, not on the template name: this block runs
                # for any template once the four DHIS2 fields are set, and
                # update_hpl_file_data repoints every call at dhis2_url. A user
                # template that reached here unchecked would be written against
                # an internal host with the caller's DHIS2 credentials.
                if dhis2_url:
                    try:
                        validate_allowlisted_https_url(dhis2_url, settings.DHIS2_ALLOWED_HOSTS)
                    except UnsafeURLError as invalid:
                        discard_created_pipeline(pipeline, user_id, name)
                        return Response(
                            {"status": "error", "message": str(invalid)},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                try:
                    updated_content = update_hpl_file_data(
                        xml_content,
                        dataElements,
                        period,
                        orgUnitLevel,
                        base_url=dhis2_url,
                        username=file_username,
                        encrypted_password=encryptedPassword,
                    )
                except ValueError as unusable:
                    discard_created_pipeline(pipeline, user_id, name)
                    return Response(
                        {"status": "error", "message": str(unusable)},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if saved_connection:
                    updated_content = set_pipeline_parameter(
                        updated_content,
                        CONNECTION_PARAMETER,
                        str(saved_connection.id),
                        "Saved SpeedyMesh connection the DHIS2 login is read from at run time",
                    )
                try:
                    updated_bytes_io = BytesIO(updated_content.encode("utf-8"))
                    length = len(updated_bytes_io.getvalue())
                    client.put_object(
                        "pipelines", hpl_file_path, data=updated_bytes_io, length=length, content_type="application/xml"
                    )
                except Exception:
                    discard_created_pipeline(pipeline, user_id, name)
                    return Response(
                        {"status": "error", "message": "Updating file in Minio failed"},
                        status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    )

            # An ADHMAT, FHIR, REST API or web CSV pipeline from a saved connection:
            # the parameters and the columns are written, the login stays a
            # run-time variable.
            if adhmat_url or fhir_url or api_url or file_url:
                address = adhmat_url or fhir_url or api_url or file_url

                def fill(xml):
                    return template_fill.fill(template, xml, request.data, saved_connection, address)

                refusal = _fill_from_connection(pipeline, user_id, name, hpl_file_path, fill, saved_connection)
                if refusal is not None:
                    return refusal

            # Handle COHIS integration
            if cohis_token and cohis_datasets:
                try:
                    # Import COHIS API function
                    from shared_datasets.cohis_api import download_parquet_file_content

                    logger.debug("Starting connector integration for %d datasets", len(cohis_datasets))

                    downloaded_files = []

                    # Download each parquet file from COHIS
                    for cohis_dataset in cohis_datasets:
                        logger.debug("Processing connector dataset")

                        file_content = download_parquet_file_content(cohis_token, cohis_dataset)
                        logger.debug("Downloaded connector file content (%d bytes)", len(file_content))

                        # Save the parquet file to MinIO in the pipeline folder
                        parquet_file_path = f"{pipeline_folder}{cohis_dataset}"
                        if not parquet_file_path.endswith(".parquet"):
                            parquet_file_path += ".parquet"

                        parquet_bytes_io = BytesIO(file_content)
                        client.put_object(
                            "pipelines",
                            parquet_file_path,
                            data=parquet_bytes_io,
                            length=len(file_content),
                            content_type="application/octet-stream",
                        )
                        logger.debug("Saved connector parquet file")
                        downloaded_files.append(cohis_dataset)

                    # Update the pipeline template with COHIS parameters
                    response = client.get_object("pipelines", hpl_file_path)
                    xml_content = response.read()
                    updated_content = update_cohis_pipeline_template(xml_content, cohis_token, downloaded_files)

                    updated_bytes_io = BytesIO(updated_content.encode("utf-8"))
                    length = len(updated_bytes_io.getvalue())
                    client.put_object(
                        "pipelines", hpl_file_path, data=updated_bytes_io, length=length, content_type="application/xml"
                    )
                    logger.debug("Updated pipeline template with %d files", len(downloaded_files))

                except Exception as e:
                    logger.exception("Connector integration failed")
                    import traceback

                    traceback.print_exc()
                    discard_created_pipeline(pipeline, user_id, name)
                    return Response(
                        {"status": "error", "message": f"COHIS integration failed: {str(e)}"},
                        status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    )

            valid_pipeline, check_text = check_pipeline_validity(name, user_id)
            pipeline.check_status = "success" if valid_pipeline else "failed"
            pipeline.check_text = check_text
            pipeline.template = template or ""
            if saved_connection and template in template_fill.CONNECTION_TEMPLATES:
                pipeline.source_fingerprint = _source_fingerprint_of(hpl_file_path)
            pipeline.save()

            # Log pipeline creation event
            log_pipeline_created(
                pipeline_id=pipeline.id,
                request=request,
                metadata={
                    "pipeline_name": pipeline.name,
                    "description": pipeline.description,
                    "template": template,
                    "creation_method": "template",
                },
            )

            return Response({"status": "success"}, status=status.HTTP_200_OK)
        except AeadError:
            logger.exception("Unable to process pipeline password")
            if "pipeline" in locals():
                discard_created_pipeline(pipeline, user_id, name)
            return Response(
                {
                    "status": "error",
                    "message": "Unable to process pipeline password",
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        except Exception as e:
            if "pipeline" in locals():
                discard_created_pipeline(pipeline, user_id, name)
            return Response({"status": "error", "message": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class MergePipelineCreateView(APIView):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {
        "POST": "pipeline:add",
    }

    @swagger_auto_schema(
        operation_summary="Create a merge pipeline",
        operation_description="Creates a new merge pipeline combining two or more data products into one Hop pipeline.",
        tags=["Pipelines"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["name", "dataProducts"],
            properties={
                "name": openapi.Schema(type=openapi.TYPE_STRING),
                "dataProducts": openapi.Schema(type=openapi.TYPE_ARRAY, items=openapi.Schema(type=openapi.TYPE_OBJECT)),
            },
        ),
        responses={
            201: openapi.Response(description="Merge pipeline created"),
            400: "Fewer than two data products selected",
            409: "Pipeline already exists, or the owner is in several teams",
            500: "Internal server error",
        },
    )
    def post(self, request):
        """Endpoint for creating a merge pipeline based on user input."""
        user_id = retrieve_current_user_id(request)
        name = request.data.get("name")
        data_products = request.data.get("dataProducts")

        # Ensure at least two data products selected
        if not isinstance(data_products, list) or len(data_products) < 2:
            return Response(
                {"status": "Fail", "message": "At least two data products must be selected."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not ensure_owner(user_id):
            return Response(
                {"status": "Fail", "message": "Your account could not be verified. Try again shortly."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        owner_team = team_for_user(user_id)
        if owner_team.count > 1:
            return Response(
                {"status": "Fail", "message": SEVERAL_TEAMS_MESSAGE},
                status=status.HTTP_409_CONFLICT,
            )

        # Check if pipeline already exists
        if Pipeline.objects.filter(owner_id=user_id, name=name).exists():
            return Response(
                {
                    "status": "Fail",
                    "message": f"A pipeline with the name '{name}' already exists.",
                },
                status=status.HTTP_409_CONFLICT,
            )

        # Do this before writing any per-user input objects: legacy Hop
        # workspaces are read-only until their owner completes migration.
        try:
            hop_client = hop_manager.get_client()
            username = get_user_by_id(user_id)["username"]
            hop_instance_string = hop_manager.hop_instance_label(username)
            hop_instance = hop_manager.find_current_container(hop_client, hop_instance_string)
        except hop_manager.WorkspaceMigrationRequired:
            return Response(
                {"status": "Fail", "message": "Upgrade your Hop workspace before changing pipeline files."},
                status=status.HTTP_409_CONFLICT,
            )
        if not hop_instance:
            return workspace_unavailable_response(username)
        if hop_instance.status != "running":
            return Response(
                {"status": "Fail", "message": "User's hop instance is not running"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        input_paths = {}
        schemas = {}
        merged_from = []

        for data_product in data_products:
            dag_id = dag_display_name = data_product["name"]
            data_product_instance = DataProduct.objects.get(name=dag_id)
            if not user_has_dp_permission(request, str(data_product_instance.id), DataProductScope.CONSUME):
                return Response(
                    {"status": "Fail", "message": f"You do not have permission to use data product '{dag_id}'."},
                    status=status.HTTP_403_FORBIDDEN,
                )
            # Kept on the pipeline so a product made from it can never be wider
            # than the narrowest of these (SPEED-1441).
            merged_from.append({"id": str(data_product_instance.id), "access_type": data_product_instance.access_type})
            owner_id = data_product_instance.owner_key()
            data_product_path = f"{owner_id}/{dag_display_name}/{dag_id}.parquet"
            pipeline_input_path = f"{external_files_prefix(user_id)}{dag_id}.parquet"
            try:
                # The schema Hop needs for the generated pipeline's input fields is
                # the file's own columns, not whatever the client claims (SPEED-1080):
                # read them straight off the Parquet object being merged in.
                parquet_object = client.get_object("data-products", data_product_path)
                dataframe = pd.read_parquet(BytesIO(parquet_object.read()))
                schemas[dag_id] = {"dimensions": dataframe.columns.tolist()}

                copy_source = CopySource("data-products", data_product_path)
                client.copy_object("pipelines", pipeline_input_path, copy_source)
                input_paths[dag_id] = f"${{PROJECT_HOME}}/external_files/{dag_id}.parquet"

            except Exception as e:
                logger.error(f"Error while copying file {data_product_path}: {e}")
                return Response(
                    {"status": "Fail", "message": f"Error copying file: {str(e)}"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )
        # A product of the caller's may already run under this pipeline name, made
        # before the merge existed, and a product check never sees it again. Such
        # a product cannot be narrowed, so the merge is what gives way (SPEED-1441).
        # This is the one place that decides it: answer differently here to change it.
        conflict = merged_pipeline_access_error(user_id, name, merged_from)
        if conflict:
            return Response({"status": "Fail", "message": conflict}, status=status.HTTP_400_BAD_REQUEST)
        # Sync the external parquet files into the already generation-gated Hop container.
        try:
            copied = hop_manager.sync_external_files(hop_instance, user_id, storage_client=client)
            logger.info("%d external file(s) synced from MinIO", copied)
        except Exception as e:
            logger.error("Error syncing external files into Hop container: %s", e)
            return Response(
                {"status": "Fail", "message": "Error syncing files into Hop container."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        try:
            # Create pipeline in PostgreSQL
            pipeline = Pipeline.objects.create(
                name=name,
                owner_id=user_id,
                team=owner_team.team,
                minio_path=f"pipelines-created/{user_id}/{name}/{name}.hpl",
                check_status="pending",
                check_text="",
                merged_from=merged_from,
            )

            ensure_pipeline_directory_marker(user_id, name)
            generate_hop_pipeline(user_id=user_id, name=name, input_paths=input_paths, schema_fields=schemas)

            valid_pipeline, check_text = check_pipeline_validity(name, user_id)
            pipeline.check_status = "success" if valid_pipeline else "failed"
            pipeline.check_text = check_text
            pipeline.save()

            # Log pipeline creation event
            log_pipeline_created(
                pipeline_id=pipeline.id,
                request=request,
                metadata={
                    "pipeline_name": pipeline.name,
                    "creation_method": "merge_pipeline",
                    "data_products_count": len(data_products) if data_products else 0,
                },
            )

            return Response(
                {"status": "Success", "message": "Merge pipeline created successfully."}, status=status.HTTP_200_OK
            )
        except Exception as e:
            logger.error("Error creating merged pipeline: %s", e)
            if "pipeline" in locals():
                discard_created_pipeline(pipeline, user_id, name)
            return Response({"status": "Fail", "message": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class PipelineCheckNameView(APIView):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {"GET": "pipeline:read"}

    def get(self, request):
        name = (request.query_params.get("name") or "").strip()
        if not name:
            return Response({"valid": False, "exists": False}, status=status.HTTP_200_OK)
        user_id = get_current_user_id(request)
        exists = Pipeline.objects.filter(owner_id=user_id, name__iexact=name).exists()
        return Response({"valid": not exists, "exists": exists}, status=status.HTTP_200_OK)


class PipelineDetailView(APIView):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {
        "GET": "pipeline:read",
        "PUT": "pipeline:update",
        "DELETE": "pipeline:delete",
    }

    @swagger_auto_schema(
        operation_summary="Get pipeline details",
        operation_description="Returns details for a specific pipeline and opens it in the Hop Web UI editor.",
        tags=["Pipelines"],
        responses={
            200: openapi.Response(description="Pipeline details"),
            404: "Pipeline not found",
            500: "Internal server error",
        },
    )
    def get(self, request, name=None):
        """Endpoint for getting details of pipeline"""
        try:
            user_id = retrieve_current_user_id(request)
            username = get_user_by_id(user_id)["username"]
            remote_file = f"/opened-pipelines/{user_id}/explorer-perspective.list"
            hop_instance_string = f"hop_instance_of_{username}"

            # Get pipeline from PostgreSQL
            pipeline = Pipeline.objects.get(owner_id=user_id, name=name)

            hop_client = hop_manager.get_client()
            try:
                user_hop_container = hop_manager.find_current_container(hop_client, hop_instance_string)
            except hop_manager.WorkspaceMigrationRequired:
                return Response(
                    {"status": "error", "message": "Upgrade your Hop workspace before opening pipeline files."},
                    status=status.HTTP_409_CONFLICT,
                )

            try:
                # A rejected legacy workspace must not mutate MinIO. Backfill the
                # VFS directory marker only after the workspace generation gate.
                ensure_pipeline_directory_marker(user_id, name)

                # Store a credential-free VFS path and place the explorer list in
                # the running workspace through the Docker archive API.
                url = f"minio://pipelines/pipelines-created/{user_id}/{name}/{name}.hpl"
                payload = {"names": [url]}
                edit_hop = EditAccessProcess(file=remote_file)
                edit_hop.remote_request_edit(payload)

                if not user_hop_container:
                    logger.info(f"no container found with hop_instance label: {hop_instance_string}")
                elif user_hop_container.status != "running":
                    logger.info(
                        f"container with hop_instance {hop_instance_string} is not running (status: {user_hop_container.status})"
                    )
                else:
                    hop_manager.copy_minio_object_to_container(
                        user_hop_container,
                        "pipelines",
                        remote_file.lstrip("/"),
                        "/usr/local/tomcat/webapps/ROOT/audit/default",
                        storage_client=client,
                    )
                    hop_manager.sync_external_files(user_hop_container, user_id, storage_client=client)
                    logger.info("successfully opened pipeline in Hop Web UI")
            except PipelineStorageError:
                raise
            except Exception as error:
                logger.exception("Failed to prepare pipeline %s for Hop", name)
                raise PipelineStorageError("Unable to open pipeline storage") from error

            response_data = {
                "name": pipeline.name,
                "description": pipeline.description,
                "check_status": pipeline.check_status,
                "check_text": pipeline.check_text,
                "created": pipeline.created.isoformat(),
                "instance": hop_instance_string,
            }

            return Response(response_data, status=status.HTTP_200_OK)

        except Pipeline.DoesNotExist:
            return Response({"status": "error", "message": "Pipeline not found"}, status=status.HTTP_404_NOT_FOUND)
        except PipelineStorageError:
            return Response(
                {"status": "error", "message": "Unable to open pipeline storage. Please retry shortly."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        except Exception:
            logger.exception("Failed to open pipeline %s", name)
            return Response(
                {"status": "error", "message": "Unable to open pipeline. Please retry shortly."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @swagger_auto_schema(
        operation_summary="Update a pipeline",
        operation_description="Updates pipeline metadata and re-validates the pipeline file.",
        tags=["Pipelines"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            properties={
                "description": openapi.Schema(type=openapi.TYPE_STRING),
                "created": openapi.Schema(type=openapi.TYPE_STRING, format="date-time"),
            },
        ),
        responses={
            200: "Updated successfully",
            404: "Pipeline not found",
            500: "Internal server error",
        },
    )
    def put(self, request, name=None):
        user_id = retrieve_current_user_id(request)
        try:
            pipeline = Pipeline.objects.get(owner_id=user_id, name=name)
            fields = ["description", "created"]
            for field in fields:
                if field in request.data:
                    setattr(pipeline, field, request.data[field])

            valid_pipeline, check_text = check_pipeline_validity(name, user_id)
            pipeline.check_status = "success" if valid_pipeline else "failed"
            pipeline.check_text = check_text
            pipeline.save()

            return Response(
                {
                    "status": "success",
                    "check_status": pipeline.check_status,
                    "check_text": pipeline.check_text,
                },
                status=status.HTTP_200_OK,
            )

        except Pipeline.DoesNotExist:
            return Response({"status": "error", "message": "Pipeline not found"}, status=status.HTTP_404_NOT_FOUND)
        except Exception as e:
            return Response({"status": "error", "message": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @swagger_auto_schema(
        operation_summary="Delete pipeline local file",
        operation_description="Deletes the local HOP pipeline file from the server filesystem.",
        tags=["Pipelines"],
        responses={
            200: "Deleted successfully",
            400: "Name is required",
            404: "File not found",
            500: "Deletion error",
        },
    )
    def delete(self, request, name=None):
        """
        Endpoint for deleting a pipeline from local file system after downloading it from Minio
        """
        if not name:
            return Response(
                {"status": "fail", "message": "Pipeline name is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        local_file_path = f"/hop/pipelines/{name}.hpl"

        if os.path.exists(local_file_path):
            try:
                os.remove(local_file_path)
                return Response(
                    {
                        "status": "success",
                        "message": f"Pipeline {name} deleted successfully.",
                    },
                    status=status.HTTP_200_OK,
                )
            except Exception as e:
                return Response(
                    {"status": "error", "message": f"Error deleting file: {str(e)}"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )
        else:
            return Response(
                {"status": "fail", "message": f"Pipeline file {name}.hpl not found."},
                status=status.HTTP_404_NOT_FOUND,
            )


class PipelineDownloadView(APIView):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {
        "GET": "pipeline:read",
    }

    @swagger_auto_schema(
        operation_summary="Download a pipeline",
        operation_description="Downloads the .hpl pipeline file from MinIO for the current user.",
        tags=["Pipelines"],
        responses={
            200: openapi.Response(description="Pipeline .hpl file (binary)"),
            500: "Download failed",
        },
    )
    def get(self, request, name=None):
        """Download a specific pipeline."""
        user_id = retrieve_current_user_id(request)
        try:
            # Check if the pipeline exists
            client_response = client.get_object("pipelines", f"pipelines-created/{user_id}/{name}/{name}.hpl")

            # Read the data from the response
            data = client_response.read()

            # Set response headers for file download
            response = Response(data, content_type="application/octet-stream")
            response["Content-Disposition"] = f'attachment; filename="{name}.hpl"'
            return response
        except Exception as e:
            return Response(
                {
                    "status": "Fail",
                    "message": f"Failed to download pipeline {name}: {str(e)}",
                },
                status=status.HTTP_404_NOT_FOUND,
            )
        finally:
            client_response.close()
            client_response.release_conn()


class PipelineUploadView(APIView):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    parser_classes = (MultiPartParser,)
    keycloak_scopes = {
        "POST": "pipeline:add",
        "GET": "pipeline:read",
    }

    def __init__(self):
        self.permitted_characters_regex = re.compile(r'^[^\s!@#$%^&*()+=[\]{}\\|;:\'",<>/?]*$')

    @swagger_auto_schema(
        operation_summary="Upload a pipeline file",
        operation_description="Uploads a user-provided .hpl pipeline file to MinIO and validates it.",
        tags=["Pipelines"],
        responses={
            200: "Upload successful",
            400: "Validation error or malicious file",
            413: "Uploaded file exceeds the configured size limit",
            409: "Pipeline already exists, or the owner is in several teams",
            503: "Virus scanner unavailable",
            500: "Internal server error",
        },
    )
    def post(self, request, format=None):
        """Endpoint for uploading a pipeline"""
        name = request.data.get("name")
        description = request.data.get("description")
        uploaded_file = request.FILES.get("uploadedFile")
        if not uploaded_file:
            return Response(
                {"status": "Fail", "message": "No file uploaded"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if uploaded_file_is_too_large(uploaded_file):
            return file_too_large_response()

        user_id = retrieve_current_user_id(request)

        try:
            scan_result = scan_file_for_viruses(uploaded_file)
        except ClamAVScanError:
            return virus_scan_unavailable_response()
        if scan_result is not None:
            logger.error(f"Malicious Pipeline uploaded : {scan_result}")
            return Response(
                {"errorMessage": f"Malicious File Upload: {scan_result}"}, status=status.HTTP_400_BAD_REQUEST
            )
        # seeking to 0 in the uploaded_file because scan_stream does not release the pointer
        uploaded_file.seek(0)

        if not self.permitted_characters_regex.search(name):
            return Response(
                {
                    "status": "Fail",
                    "message": "Pipeline name contains unpermitted characters",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            if not ensure_owner(user_id):
                return Response(
                    {"status": "Fail", "message": "Your account could not be verified. Try again shortly."},
                    status=status.HTTP_503_SERVICE_UNAVAILABLE,
                )
            owner_team = team_for_user(user_id)
            if owner_team.count > 1:
                return Response(
                    {"status": "Fail", "message": SEVERAL_TEAMS_MESSAGE},
                    status=status.HTTP_409_CONFLICT,
                )
            # Check if pipeline already exists
            if Pipeline.objects.filter(owner_id=user_id, name=name).exists():
                return Response(
                    {"status": "Fail", "message": f"Pipeline already exists with name {name}"},
                    status=409,
                )

            # Create pipeline in PostgreSQL
            pipeline = Pipeline.objects.create(
                name=name,
                description=description,
                owner_id=user_id,
                team=owner_team.team,
                minio_path=f"pipelines-created/{user_id}/{name}/{name}.hpl",
                check_status="pending",
                check_text="",
            )

            # Save to Minio
            ensure_pipeline_directory_marker(user_id, name)
            client.put_object(
                bucket_name="pipelines",
                object_name=pipeline.minio_path,
                data=uploaded_file,
                length=uploaded_file.size,
            )

            # Validate pipeline
            valid_pipeline, check_text = check_pipeline_validity(name, user_id)
            pipeline.check_status = "success" if valid_pipeline else "failed"
            pipeline.check_text = check_text
            pipeline.save()

            # Log pipeline creation event
            log_pipeline_created(
                pipeline_id=pipeline.id,
                request=request,
                metadata={
                    "pipeline_name": pipeline.name,
                    "description": pipeline.description,
                    "creation_method": "upload",
                    "file_size": uploaded_file.size,
                },
            )

            return Response({"status": "success"}, status=status.HTTP_200_OK)

        except Exception as e:
            if "pipeline" in locals():
                discard_created_pipeline(pipeline, user_id, name)
            return Response({"status": "error", "message": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class PipelineUploadExternalFilesView(APIView):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    parser_classes = (MultiPartParser,)
    keycloak_scopes = {
        "POST": "pipeline:add",
        "GET": "pipeline:read",
    }

    def __init__(self):
        self.permitted_characters_regex = re.compile(r'^[^\s!@#$%^&*()+=[\]{}\\|;:\'",<>/?]*$')

    @swagger_auto_schema(
        operation_summary="Upload an external file for a pipeline",
        operation_description="Uploads a data file (.csv, .xlsx, .parquet, etc.) to a pipeline's external files folder in MinIO and syncs it to the Hop container.",
        tags=["Pipelines"],
        responses={
            200: "File uploaded successfully",
            400: "Validation error or malicious file",
            413: "Uploaded file exceeds the configured size limit",
            404: "Hop instance not found",
            503: "Hop instance not running, or virus scanner unavailable (see 'code')",
            500: "Internal server error",
        },
    )
    def post(self, request, format=None):
        """Endpoint for uploading an external file to an existing pipeline"""
        uploaded_file = request.FILES.get("uploadedFile")
        if not uploaded_file:
            return Response(
                {"status": "Fail", "message": "No file uploaded"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if uploaded_file_is_too_large(uploaded_file):
            return file_too_large_response()

        user_id = get_current_user_id(request)
        username = get_user_by_id(user_id)["username"]
        hop_instance_string = hop_manager.hop_instance_label(username)
        try:
            hop_client = hop_manager.get_client()
            hop_instance = hop_manager.find_current_container(hop_client, hop_instance_string)
        except hop_manager.WorkspaceMigrationRequired:
            return Response(
                {"status": "Fail", "message": "Upgrade your Hop workspace before uploading external files."},
                status=status.HTTP_409_CONFLICT,
            )
        if not hop_instance:
            return workspace_unavailable_response(username)
        if hop_instance.status != "running":
            return Response(
                {"status": "Fail", "message": "User's hop instance is not running"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        name = uploaded_file.name
        file_extension = os.path.splitext(name)[1]
        if not file_extension:
            return Response(
                {"status": "Fail", "message": "Uploaded file does not have a valid extension"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        ALLOWED_EXTENSIONS = {
            ".xls": ["application/vnd.ms-excel", "application/x-ole-storage"],
            ".xlsx": ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
            ".csv": ["text/csv", "text/plain"],
            ".xml": ["application/xml", "text/xml", "text/plain"],
            ".json": ["application/json", "text/plain"],
            ".parquet": ["application/octet-stream"],
        }

        if file_extension not in ALLOWED_EXTENSIONS:
            return Response(
                {"status": "Fail", "message": f"Extension {file_extension} not allowed"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        mime_type = magic.from_buffer(uploaded_file.read(2048), mime=True)
        uploaded_file.seek(0)
        if mime_type not in ALLOWED_EXTENSIONS[file_extension]:
            return Response(
                {"status": "Fail", "message": f"MIME type {mime_type} not allowed for {file_extension}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Stage the upload under the owning user, mirroring the object name
        # built below. Without the user component two tenants uploading the same
        # filename share one host path: the second write replaces the first
        # file, and the put_object that follows reads it back and stores the
        # wrong tenant's content under the second tenant's prefix.
        local_save_path = f"/hop/pipelines/{external_files_prefix(user_id)}{name}"

        # Scan the file for viruses
        try:
            scan_result = scan_file_for_viruses(uploaded_file)
        except ClamAVScanError:
            return virus_scan_unavailable_response()
        if scan_result is not None:
            logger.error(f"Malicious Pipeline uploaded: {scan_result}")
            return Response(
                {"errorMessage": f"Malicious File Upload: {scan_result}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Reset the file pointer after scanning
        uploaded_file.seek(0)

        # Check for unpermitted characters in the name
        if not self.permitted_characters_regex.search(name):
            return Response(
                {"status": "Fail", "message": "Pipeline name contains unpermitted characters"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            os.makedirs(os.path.dirname(local_save_path), exist_ok=True)
            with open(local_save_path, "wb") as local_file:
                for chunk in uploaded_file.chunks():
                    local_file.write(chunk)

            object_name = f"{external_files_prefix(user_id)}{name}"
            client.put_object(
                bucket_name="pipelines",
                object_name=object_name,
                data=open(local_save_path, "rb"),
                length=os.path.getsize(local_save_path),
            )

            copied = hop_manager.sync_external_files(hop_instance, user_id, storage_client=client)
            logger.info("%d external file(s) synced from MinIO", copied)
            return Response({"status": "success"}, status=status.HTTP_200_OK)
        except Exception:
            logger.exception("Failed to upload pipeline external files")
            return Response(
                {"status": "Fail", "message": "Error processing the uploaded file"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class PipelineDeleteView(APIView):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {
        "DELETE": "pipeline:delete",
    }

    @swagger_auto_schema(
        operation_summary="Delete a pipeline",
        operation_description="Deletes a pipeline from PostgreSQL and MinIO. First deactivates all related Airflow DAGs.",
        tags=["Pipelines"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            properties={
                "dags": openapi.Schema(
                    type=openapi.TYPE_ARRAY,
                    items=openapi.Schema(type=openapi.TYPE_STRING),
                    description="List of DAG IDs to deactivate before deletion",
                ),
            },
        ),
        responses={
            200: "Deleted successfully",
            404: "Pipeline not found",
            500: "Deletion failed",
        },
    )
    def delete(self, request, name=None):
        """
        Endpoint for deleting a pipeline with atomic operations between PostgreSQL and Minio
        """
        # The caller names the pipeline in the route and the DAGs in the body,
        # and neither was checked before Airflow was told to pause them. Any
        # authenticated caller could therefore pause another tenant's DAGs, and
        # it worked even for a pipeline name that does not exist, because the
        # ownership lookup happened further down. Establish both first.
        user_id = get_current_user_id(request)
        dag_ids = request.data.get("dags", [])

        # A data product is built on its pipeline, so a pipeline in use is not deleted. Checked
        # before anything is paused, backed up or removed from storage.
        in_use_by = (
            DataProduct.objects.filter(pipeline__owner_id=user_id, pipeline__name=name)
            .values_list("name", flat=True)
            .first()
        )
        if in_use_by:
            return Response(
                {
                    "status": "error",
                    "message": f"Pipeline {name} is used by the data product '{in_use_by}'; "
                    "delete or change the data product first.",
                },
                status=status.HTTP_409_CONFLICT,
            )

        if dag_ids:
            if not Pipeline.objects.filter(owner_id=user_id, name=name).exists():
                # Nothing of this caller's is being deleted, so nothing of
                # anyone's gets paused.
                return Response(
                    {"status": "error", "message": f"Pipeline {name} not found"},
                    status=status.HTTP_404_NOT_FOUND,
                )

            foreign = [dag_id for dag_id in dag_ids if not self._dag_runs_pipeline(request, dag_id, name)]
            if foreign:
                # A client that names a DAG belonging to something else is
                # either broken or probing. Refuse the whole call rather than
                # quietly pausing the subset that happens to match.
                logger.warning(
                    "Refusing pipeline delete: %d of %d named processes do not run this pipeline",
                    len(foreign),
                    len(dag_ids),
                )
                return Response(
                    {"status": "error", "message": "One or more named processes do not run this pipeline"},
                    status=status.HTTP_403_FORBIDDEN,
                )

        result = self._deactivate_processes(dag_ids)
        if result["status"] == "failed":
            return Response(
                {"status": "failed", "message": result["message"]},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        # Back up and then delete the pipeline
        # Define object paths
        hpl_object_name = f"pipelines-created/{user_id}/{name}/{name}.hpl"
        timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
        backup_hpl_object_name = f"pipelines-deleted/{user_id}/{name}_{timestamp}/{name}.hpl"

        # Check Minio first
        minio_exists = True
        try:
            client.stat_object("pipelines", hpl_object_name)
        except Exception:
            minio_exists = False

        # Check PostgreSQL
        try:
            pipeline = Pipeline.objects.get(owner_id=user_id, name=name)
            postgres_exists = True
        except Pipeline.DoesNotExist:
            postgres_exists = False
            if not minio_exists:
                return Response(
                    {"status": "error", "message": f"Pipeline {name} not found in both database and storage"},
                    status=status.HTTP_404_NOT_FOUND,
                )

        # If files exist in Minio, try to backup first
        if minio_exists:
            try:
                client.copy_object(
                    "pipelines",
                    backup_hpl_object_name,
                    CopySource("pipelines", hpl_object_name),
                )
            except Exception:
                logger.exception("Pipeline backup failed")
                return Response(
                    {
                        "status": "error",
                        "message": "Unable to backup files",
                    },
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

        success_response = {"status": "success", "minio_deleted": False, "postgres_deleted": False}

        # Delete from Minio if exists
        if minio_exists:
            try:
                objects = client.list_objects(
                    "pipelines", prefix=f"pipelines-created/{user_id}/{name}/", include_version=True
                )
                for obj in objects:
                    client.remove_object("pipelines", obj.object_name, version_id=obj.version_id)
                success_response["minio_deleted"] = True
            except Exception:
                logger.exception("Failed to delete pipeline from MinIO")
                # Don't return here, still try to delete from PostgreSQL if it exists

        # Delete from PostgreSQL if exists
        if postgres_exists:
            try:
                product_conformity.clear_for_pipeline(user_id, name)
                pipeline.delete()
                success_response["postgres_deleted"] = True
            except Exception:
                logger.exception("Failed to delete pipeline from PostgreSQL")
                # If Minio deletion succeeded but PostgreSQL failed, this is a critical error
                if success_response["minio_deleted"]:
                    return Response(
                        {
                            "status": "error",
                            "message": "Critical: Files deleted but database record remains",
                        },
                        status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    )
            else:
                # Record the completed deletion only after PostgreSQL succeeds.
                try:
                    log_pipeline_deleted(
                        pipeline_id=pipeline.id,
                        request=request,
                        metadata={
                            "pipeline_name": pipeline.name,
                            "description": pipeline.description,
                            "minio_deleted": success_response["minio_deleted"],
                        },
                    )
                except Exception:
                    logger.exception("Failed to log pipeline deletion audit event")

        if success_response["minio_deleted"] or success_response["postgres_deleted"]:
            return Response(success_response, status=status.HTTP_200_OK)
        else:
            return Response(
                {
                    "status": "error",
                    "message": "Failed to delete pipeline from both storage and database",
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    def _dag_runs_pipeline(self, request, dag_id, pipeline_name):
        """Whether this Airflow DAG is the caller's and actually runs the named pipeline.

        A DAG runs a pipeline when it carries a Hop pipeline operator task named
        after the pipeline's file, which is the same signal process.views uses
        to build the list the portal shows. That name is only unique per owner,
        so on its own it would let a caller pause someone else's DAG that runs
        a pipeline of the same name (SPEED-1722). The DAG must also be the
        caller's, by the rule every other process endpoint applies. Anything
        this cannot confirm counts as "no", so an Airflow that will not answer
        denies the pause instead of allowing it.
        """
        if not isinstance(dag_id, str) or not dag_id:
            return False
        try:
            if may_access_dag(request, dag_id) is not True:
                return False
            answer = get_airflow_client().get(f"/dags/{dag_id}/tasks")
            if not answer.ok:
                return False
            tasks = answer.json().get("tasks") or []
        except Exception:
            logger.exception("Could not confirm a process is the caller's pipeline; refusing to pause it")
            return False
        return any(
            is_hop_pipeline_task(task) and task.get("task_id") == f"{pipeline_name}.hpl"
            for task in tasks
            if isinstance(task, dict)
        )

    def _deactivate_processes(self, dag_ids):
        if dag_ids is not None and dag_ids:
            all_successful = True
            messages = []
            deactivated_processes = []

            for dag_id in dag_ids:
                result = self._set_process_status(dag_id, True)
                if result["status"] == "failed":
                    all_successful = False
                    messages.append(result["message"])
                else:
                    deactivated_processes.append(dag_id)

            if all_successful:
                return {"status": "success"}
            else:
                # reactivate all deactivated processes
                for dag_id in deactivated_processes:
                    reactivation_result = self._set_process_status(dag_id, False)
                    messages.append(reactivation_result["message"])
                return {
                    "status": "failed",
                    "message": "One or more process deactivation failed.",
                    "errors": messages,
                }
        return {"status": "success"}

    def _set_process_status(self, dag_id, is_deactivated):
        try:
            # deactivate the process status
            airflow_toggle_response = get_airflow_client().patch(f"/dags/{dag_id}", json={"is_paused": is_deactivated})

            if airflow_toggle_response.ok:
                return {"status": "success"}
            else:
                return {
                    "status": "failed",
                    "message": f"Failed to update process status for {dag_id}",
                }
        except Exception as e:
            return {
                "status": "failed",
                "message": f"Exception occured while updating process status {dag_id}: {str(e)}",
            }


class TemplateView(APIView):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {
        "GET": "pipeline:read",
        "POST": "pipeline:add",
    }

    @swagger_auto_schema(
        operation_summary="List pipeline templates",
        operation_description="Returns available .hpl pipeline templates from MinIO (global and user-specific). Supports optional `query` search.",
        tags=["Pipelines"],
        responses={200: openapi.Response(description="List of templates")},
    )
    def get(self, request, query: str = None):
        """Return hop templates from minio bucket"""
        user_id = retrieve_current_user_id(request)
        pipelines_templates = []

        try:
            # Function to process template objects
            # "own" marks the templates a user uploaded, so the wizard can
            # list them apart from the ones SpeedyMesh ships.
            def process_templates(templates, prefix, own=False):
                return [
                    {"name": template.object_name.removeprefix(prefix), "own": own}
                    for template in templates
                    if template.object_name.endswith(".hpl")
                    and (
                        not query
                        or re.search(re.escape(query), template.object_name.removeprefix(prefix), re.IGNORECASE)
                    )
                ]

            # Fetch global templates
            global_templates = client.list_objects("pipelines", prefix="templates/")
            pipelines_templates.extend(process_templates(global_templates, "templates/"))

            # Fetch user-specific templates
            if user_id:
                user_templates = client.list_objects("pipelines", prefix=f"templates/{user_id}/")
                pipelines_templates.extend(process_templates(user_templates, f"templates/{user_id}/", own=True))

            if not settings.COHIS_ENABLED:
                pipelines_templates = [t for t in pipelines_templates if "cohis" not in t["name"].lower()]

            return Response({"status": "success", "data": pipelines_templates}, status=200)
        except Exception as e:
            return Response(
                {"status": "error", "message": f"Unable to fetch templates: {e}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @swagger_auto_schema(
        operation_summary="Save a pipeline as a template",
        operation_description="Copies an existing pipeline to the templates folder in MinIO.",
        tags=["Pipelines"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            properties={"name": openapi.Schema(type=openapi.TYPE_STRING)},
        ),
        responses={
            200: "Saved as template",
            404: "Pipeline not found",
            500: "Internal server error",
        },
    )
    def post(self, request):
        user_id = retrieve_current_user_id(request)
        name = request.data.get("name", None)
        try:
            hpl_object_name = f"pipelines-created/{user_id}/{name}/{name}.hpl"
            # save pipeline file as Template in Minio
            client.copy_object(
                "pipelines",
                f"templates/{user_id}/{name}.hpl",
                CopySource("pipelines", hpl_object_name),
            )
            return Response({"status": "success"}, status=status.HTTP_200_OK)
        except Pipeline.DoesNotExist:
            return Response(
                {"status": "error", "message": f"Pipeline {name} not found"},
                status=status.HTTP_404_NOT_FOUND,
            )
        except Exception as e:
            return Response(
                {"status": "error", "message": f"Unable to save pipeline {name} as Template: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class DHIS2View(APIView):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {
        "POST": "pipeline:read",
    }

    def _make_request(
        self,
        base_url,
        endpoint,
        username,
        password_envelope,
    ):
        try:
            validate_allowlisted_https_url(base_url, settings.DHIS2_ALLOWED_HOSTS)
        except UnsafeURLError as e:
            return {"status": "error", "message": str(e)}

        url = urljoin(self._api_root(base_url), endpoint)
        password = decrypt_text(
            password_envelope,
            context=DHIS2_PASSWORD_CONTEXT,
        )
        try:
            response = requests.get(url, auth=(username, password), allow_redirects=False, timeout=30)
            response.raise_for_status()
            return response.json()
        except requests.exceptions.RequestException as e:
            # Say which call failed and how. A bare exception string turns into
            # a 500 with no hint, and the three pickers in the wizard simply
            # stay disabled with nothing on screen to explain it (SPEED-1049).
            upstream = getattr(getattr(e, "response", None), "status_code", None)
            detail = "DHIS2 answered {}".format(upstream) if upstream else str(e)
            logger.warning("DHIS2 request to %s failed: %s", endpoint, detail)
            return {"status": "error", "message": detail, "upstream_status": upstream}

    @staticmethod
    def _api_root(base_url: str) -> str:
        """The server root the endpoints below are joined onto.

        Every endpoint here already starts with ``api/``, and the field asks for
        a domain, but the documented examples end in ``/api/`` and that is what
        people paste. Joined naively that produces ``/api/api/...``, DHIS2
        answers 404 and the wizard shows an unexplained 500 (SPEED-1049).
        """
        root = base_url if base_url.endswith("/") else base_url + "/"
        if root.endswith("/api/"):
            root = root[: -len("api/")]
        return root

    def get_resources(self, base_url, username, password_envelope):
        endpoint = "api/resources.json"
        return self._make_request(
            base_url,
            endpoint,
            username,
            password_envelope,
        )

    def get_data_elements(self, base_url, username, password_envelope):
        endpoint = "api/dataElements?paging=false"
        return self._make_request(
            base_url,
            endpoint,
            username,
            password_envelope,
        )

    def get_organisation_units_levels(
        self,
        base_url,
        username,
        password_envelope,
    ):
        endpoint = "api/organisationUnitLevels?paging=false"
        return self._make_request(
            base_url,
            endpoint,
            username,
            password_envelope,
        )

    @swagger_auto_schema(
        operation_summary="Query DHIS2 resources",
        operation_description="Proxies requests to a DHIS2 instance. Supports `resource` path param: `resources`, `dataElements`, `organisationUnitLevels`.",
        tags=["Pipelines"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["base_url", "username", "password"],
            properties={
                "base_url": openapi.Schema(type=openapi.TYPE_STRING),
                "username": openapi.Schema(type=openapi.TYPE_STRING),
                "password": openapi.Schema(type=openapi.TYPE_STRING),
            },
        ),
        responses={
            200: openapi.Response(description="DHIS2 resource data"),
            400: "Missing or invalid params",
        },
    )
    def post(self, request, resource: str = None):
        """Query DHIS2 without exposing credentials in a URL."""
        base_url = request.data.get("base_url")
        username = request.data.get("username")
        password = request.data.get("password")
        # A saved connection replaces all three; its password never reaches the browser.
        connection_id = request.data.get("connection_id")
        if connection_id:
            saved, refusal = _saved_dhis2_login(retrieve_current_user_id(request), connection_id)
            if refusal is not None:
                return refusal
            base_url, username, password = saved["base_url"], saved["username"], saved["password"]
        if not base_url or not username or not password:
            return Response(
                {"status": "error", "message": "base_url, username, and password are required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            validate_allowlisted_https_url(base_url, settings.DHIS2_ALLOWED_HOSTS)
        except UnsafeURLError as e:
            return Response(
                {"status": "error", "message": str(e)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        resource_handlers = {
            "resources": self.get_resources,
            "dataElements": self.get_data_elements,
            "organisationUnitLevels": self.get_organisation_units_levels,
        }
        resource_handler = resource_handlers.get(resource)
        if resource_handler is None:
            return Response(
                {
                    "status": "error",
                    "message": "Invalid resource specified",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            password_envelope = encrypt_text(
                password,
                context=DHIS2_PASSWORD_CONTEXT,
            )
            password = None
            data = resource_handler(
                base_url,
                username,
                password_envelope,
            )
        except AeadError:
            logger.exception("Unable to process DHIS2 password")
            return Response(
                {
                    "status": "error",
                    "message": "Unable to process DHIS2 password",
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        if "status" in data and data["status"] == "error":
            return Response(data, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        return Response(data, status=status.HTTP_200_OK)

"""The Hop editor's helper panel: the pipeline check and a test of the saved pipeline."""

import logging

from drf_yasg.utils import swagger_auto_schema
from minio.error import S3Error
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from core.permissions import IsKeycloakAuthenticated, IsNotOrganizationAdmin
from utils.aead import AeadError
from utils.keycloak_auth import retrieve_current_user_id
from utils.minio import client

from . import checks, sample_run
from .models import Pipeline

logger = logging.getLogger(__name__)
TAGS = ["Pipeline"]


def _error(message, http_status):
    return Response({"status": "error", "message": message}, status=http_status)


class PipelineChecksView(APIView):
    """What the saved pipeline still needs, step by step."""

    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {"GET": "pipeline:read"}

    @swagger_auto_schema(operation_summary="Check a saved pipeline, step by step", tags=TAGS)
    def get(self, request, name):
        user_id = retrieve_current_user_id(request)
        if not user_id:
            return _error("Could not determine current user", status.HTTP_401_UNAUTHORIZED)
        pipeline = Pipeline.objects.filter(owner_id=user_id, name=name).only("minio_path").first()
        if pipeline is None:
            return _error("Pipeline not found.", status.HTTP_404_NOT_FOUND)
        try:
            xml = client.get_object("pipelines", pipeline.minio_path).read()
        except S3Error:
            return _error("The pipeline file could not be read.", status.HTTP_404_NOT_FOUND)
        try:
            found = checks.check(xml)
        except Exception:
            logger.warning("Pipeline %s could not be checked", pipeline.id, exc_info=True)
            return _error("The pipeline file could not be read.", status.HTTP_422_UNPROCESSABLE_ENTITY)
        return Response({"ready": not checks.blocking(found), "checks": found})


class PipelineSavedTestRunView(APIView):
    """Start a test run of the saved pipeline; poll it at test-run/<id>/."""

    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    # The same scope as the wizard's test run, whose result endpoint this shares.
    keycloak_scopes = {"POST": "pipeline:add"}

    @swagger_auto_schema(operation_summary="Test a saved pipeline on a few rows", tags=TAGS)
    def post(self, request, name):
        user_id = retrieve_current_user_id(request)
        if not user_id:
            return _error("Could not determine current user", status.HTTP_401_UNAUTHORIZED)
        try:
            pipeline, variables = sample_run.prepare_saved(user_id, name)
        except sample_run.SampleRunRefused as refused:
            return _error(str(refused), refused.status)
        except S3Error:
            return _error("The pipeline file could not be read.", status.HTTP_404_NOT_FOUND)
        except AeadError:
            logger.exception("Could not read the secrets of a connection for a test run")
            return _error("Could not read the saved connection.", status.HTTP_500_INTERNAL_SERVER_ERROR)
        try:
            run_id = sample_run.start(user_id, pipeline, variables)
        except sample_run.SampleRunRefused as refused:
            return _error(str(refused), refused.status)
        return Response({"id": run_id, "status": "waiting"}, status=status.HTTP_202_ACCEPTED)

"""The wizard's test run: start one, then poll for its result (see sample_run.py)."""

import logging

from drf_yasg.utils import swagger_auto_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from core.permissions import IsKeycloakAuthenticated, IsNotOrganizationAdmin
from utils.aead import AeadError
from utils.keycloak_auth import retrieve_current_user_id

from . import sample_run

logger = logging.getLogger(__name__)
TAGS = ["Pipeline"]


def _error(message, http_status):
    return Response({"status": "error", "message": message}, status=http_status)


class PipelineTestRunView(APIView):
    """Start a test run of the pipeline the wizard is about to create."""

    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {"POST": "pipeline:add"}

    @swagger_auto_schema(operation_summary="Test a pipeline on a few rows before creating it", tags=TAGS)
    def post(self, request):
        user_id = retrieve_current_user_id(request)
        if not user_id:
            return _error("Could not determine current user", status.HTTP_401_UNAUTHORIZED)
        try:
            pipeline, variables = sample_run.prepare(user_id, request.data)
        except sample_run.SampleRunRefused as refused:
            return _error(str(refused), refused.status)
        except AeadError:
            logger.exception("Could not read the secrets of a connection for a test run")
            return _error("Could not read the saved connection.", status.HTTP_500_INTERNAL_SERVER_ERROR)
        try:
            run_id = sample_run.start(user_id, pipeline, variables)
        except sample_run.SampleRunRefused as refused:
            return _error(str(refused), refused.status)
        return Response({"id": run_id, "status": "waiting"}, status=status.HTTP_202_ACCEPTED)


class PipelineTestRunDetailView(APIView):
    """The state of a test run: waiting, running, passed, failed or timed_out."""

    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {"GET": "pipeline:add"}

    @swagger_auto_schema(operation_summary="Read a pipeline test run's state", tags=TAGS)
    def get(self, request, run_id):
        state = sample_run.state_of(str(run_id), retrieve_current_user_id(request))
        if state is None:
            return _error("Test run not found.", status.HTTP_404_NOT_FOUND)
        return Response(state)

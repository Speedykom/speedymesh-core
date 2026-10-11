"""Caller check for the run-time endpoint Airflow uses (pattern of data_contract/permissions.py).

The route is on the Keycloak exempt list because its caller is the Airflow
worker, not a user. Airflow presents ``CONNECTION_RUNTIME_TOKEN`` as a bearer,
and that is the only credential the route accepts. Without a usable token
every call is refused rather than the route reverting to open.
"""

import hmac
import logging
import os

from rest_framework import status
from rest_framework.exceptions import APIException
from rest_framework.permissions import BasePermission

logger = logging.getLogger(__name__)

TOKEN_ENV = "CONNECTION_RUNTIME_TOKEN"
MIN_TOKEN_LENGTH = 32


class RuntimeEndpointNotConfigured(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "Connection run-time access is not configured on this deployment."
    default_code = "connection_runtime_not_configured"


class IsConnectionRuntimeCaller(BasePermission):
    message = "Connection run-time token missing or invalid."

    def has_permission(self, request, view):
        expected = os.getenv(TOKEN_ENV, "").strip()
        if len(expected) < MIN_TOKEN_LENGTH:
            logger.error(
                "Connection run-time call refused: %s is unset or shorter than %d characters",
                TOKEN_ENV,
                MIN_TOKEN_LENGTH,
            )
            raise RuntimeEndpointNotConfigured()
        scheme, _, presented = request.headers.get("Authorization", "").partition(" ")
        if scheme.lower() != "bearer":
            return False
        return hmac.compare_digest(presented.strip().encode("utf-8"), expected.encode("utf-8"))

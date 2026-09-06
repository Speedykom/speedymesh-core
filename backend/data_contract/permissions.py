"""Caller check for the MinIO bucket-notification webhook (SPEED-1025).

The webhook route is on the Keycloak exempt list because its caller is MinIO,
not a user. MinIO presents the shared ``MINIO_WEBHOOK_TOKEN`` (configured as
``auth_token`` on the ``notify_webhook`` target) as a bearer, and that is the
only credential the route accepts. Without a usable token every call is
refused rather than the route reverting to open.
"""

import hmac
import logging
import os

from rest_framework import status
from rest_framework.exceptions import APIException
from rest_framework.permissions import BasePermission

logger = logging.getLogger(__name__)

TOKEN_ENV = "MINIO_WEBHOOK_TOKEN"
# Short enough to be guessed is the same as absent; ``openssl rand -hex 32``
# gives 64 characters.
MIN_TOKEN_LENGTH = 32


class WebhookNotConfigured(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "MinIO webhook is not configured on this deployment."
    default_code = "webhook_not_configured"


def _configured_token():
    return os.getenv(TOKEN_ENV, "").strip()


class IsMinioWebhookCaller(BasePermission):
    """Allow only a request carrying the configured webhook token as a bearer."""

    message = "MinIO webhook token missing or invalid."

    def has_permission(self, request, view):
        expected = _configured_token()
        if len(expected) < MIN_TOKEN_LENGTH:
            logger.error(
                "MinIO webhook refused: %s is unset or shorter than %d characters",
                TOKEN_ENV,
                MIN_TOKEN_LENGTH,
            )
            raise WebhookNotConfigured()
        scheme, _, presented = request.headers.get("Authorization", "").partition(" ")
        if scheme.lower() != "bearer":
            return False
        return hmac.compare_digest(presented.strip().encode("utf-8"), expected.encode("utf-8"))

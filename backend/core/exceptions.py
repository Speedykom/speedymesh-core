from __future__ import annotations

import logging

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler

from utils.airflow import AirflowError

log = logging.getLogger(__name__)


def exception_handler(exc, context):
    """AirflowError means Airflow itself is unreachable or misbehaving, not a
    fault in this service — surface it as 502 Bad Gateway so clients (and
    monitoring) can tell the two apart instead of both reading as a 500."""
    if isinstance(exc, AirflowError):
        log.error("Airflow request failed: %s", exc)
        return Response(
            {"detail": "Airflow is currently unavailable. Please try again later."},
            status=status.HTTP_502_BAD_GATEWAY,
        )
    return drf_exception_handler(exc, context)

import logging

import pyclamd
from django.conf import settings
from rest_framework import status
from rest_framework.response import Response

VIRUS_SCAN_UNAVAILABLE_CODE = "virus_scan_unavailable"
VIRUS_SCAN_UNAVAILABLE_MESSAGE = (
    "Virus scanning service is unavailable. Please try again later."
)


class ClamAVScanError(Exception):
    """Raised when ClamAV is enabled but could not be reached to scan a file."""


_scanning_disabled_warned = False


def _warn_scanning_disabled_once():
    """Records once per process that uploads are being accepted unscanned."""
    global _scanning_disabled_warned
    if not _scanning_disabled_warned:
        _scanning_disabled_warned = True
        logging.warning(
            "ClamAV is disabled (CLAMAV_ENABLED is not true) — "
            "file uploads are accepted without virus scanning."
        )


def scan_file_for_viruses(uploaded_file):
    """
    Scans uploaded_file with ClamAV.
    """
    if not settings.CLAMAV_ENABLED:
        _warn_scanning_disabled_once()
        return None
    try:
        cd = pyclamd.ClamdNetworkSocket(host=settings.CLAMAV_HOST, port=settings.CLAMAV_PORT)
        return cd.scan_stream(uploaded_file.read())
    except ClamAVScanError:
        raise
    except Exception as exc:
        logging.error(f"ClamAV scan failed: {exc}")
        raise ClamAVScanError(str(exc)) from exc


def virus_scan_unavailable_response():
    """503 response for an enabled-but-unreachable ClamAV, shared by all upload views."""
    return Response(
        {
            "errorMessage": VIRUS_SCAN_UNAVAILABLE_MESSAGE,
            "code": VIRUS_SCAN_UNAVAILABLE_CODE,
        },
        status=status.HTTP_503_SERVICE_UNAVAILABLE,
    )

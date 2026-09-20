import logging

import pyclamd
from django.conf import settings
from rest_framework import status
from rest_framework.response import Response

logger = logging.getLogger(__name__)

VIRUS_SCAN_UNAVAILABLE_CODE = "virus_scan_unavailable"
VIRUS_SCAN_UNAVAILABLE_MESSAGE = "Virus scanning service is unavailable. Please try again later."
DEFAULT_CLAMAV_TIMEOUT_SECONDS = 10


class ClamAVScanError(Exception):
    """Raised when ClamAV could not be reached to scan a file."""


def _clamd():
    """A bounded-socket-timeout ClamdNetworkSocket (pyclamd defaults to None, which
    would let a hung scanner block a worker forever)."""
    timeout = getattr(settings, "CLAMAV_TIMEOUT_SECONDS", DEFAULT_CLAMAV_TIMEOUT_SECONDS)
    return pyclamd.ClamdNetworkSocket(host=settings.CLAMAV_HOST, port=settings.CLAMAV_PORT, timeout=timeout)


def scan_file_for_viruses(uploaded_file):
    """
    Scans uploaded_file with ClamAV. Always scans — there is no way to
    disable virus scanning; an unreachable scanner raises ClamAVScanError
    rather than letting the file through unscanned. A ``None`` scan result is
    confirmed with a follow-up pingbecause pyclamd returns ``None`` both for a clean
    verdict and when the scanner closes without replying; a truncated exchange
    must not read as "scanned".
    """
    try:
        cd = _clamd()
        result = cd.scan_stream(uploaded_file.read())
        if result is None:
            # ``scan_stream`` also returns None when the peer closed without a verdict;
            # only report "clean" if the daemon is still serving.
            if not cd.ping():
                raise ClamAVScanError("ClamAV did not confirm the scan result")
        return result
    except ClamAVScanError:
        raise
    except Exception as exc:
        logger.error("ClamAV scan failed error_type=%s", type(exc).__name__)
        raise ClamAVScanError(str(exc)) from exc


def ping_clamav():
    """
    Verifies ClamAV is reachable
    """
    try:
        cd = _clamd()
        if not cd.ping():
            raise ClamAVScanError("ClamAV did not respond to ping")
    except ClamAVScanError:
        raise
    except Exception as exc:
        raise ClamAVScanError(str(exc)) from exc


def virus_scan_unavailable_response():
    """503 response for an unreachable ClamAV, shared by all upload views."""
    return Response(
        {
            "errorMessage": VIRUS_SCAN_UNAVAILABLE_MESSAGE,
            "code": VIRUS_SCAN_UNAVAILABLE_CODE,
        },
        status=status.HTTP_503_SERVICE_UNAVAILABLE,
    )

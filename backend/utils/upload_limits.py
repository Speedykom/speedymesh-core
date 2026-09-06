from django.conf import settings
from rest_framework import status
from rest_framework.response import Response

FILE_TOO_LARGE_CODE = "file_too_large"


def uploaded_file_is_too_large(uploaded_file):
    """Return whether one uploaded file exceeds the application policy."""
    return uploaded_file.size > settings.UPLOAD_MAX_FILE_SIZE_BYTES


def file_too_large_response():
    """Stable API response shared by all upload endpoints."""
    max_bytes = settings.UPLOAD_MAX_FILE_SIZE_BYTES
    max_mib = max_bytes / (1024 * 1024)
    return Response(
        {
            "code": FILE_TOO_LARGE_CODE,
            "errorMessage": f"The file exceeds the {max_mib:g} MiB limit.",
            "maxBytes": max_bytes,
        },
        status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
    )

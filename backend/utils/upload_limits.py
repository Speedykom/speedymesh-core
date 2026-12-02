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


def uploaded_file_exceeds_limit_response(uploaded_file):
    """Return a response when an uploaded file exceeds the upload limit.

    Message format: "This file uploaded is {{fileSize}}, which exceeds the {{maxSize}} MB upload limit.
    Please choose a smaller file and try again."
    """
    file_size_bytes = uploaded_file.size
    max_bytes = settings.UPLOAD_MAX_FILE_SIZE_BYTES
    file_size_mb = file_size_bytes / (1024 * 1024)
    max_mb = max_bytes / (1024 * 1024)
    return Response(
        {
            "code": FILE_TOO_LARGE_CODE,
            "errorMessage": f"This file uploaded is {file_size_mb:.2f} MB, which exceeds the {max_mb:.0f} MB upload limit. Please choose a smaller file and try again.",
            "maxBytes": max_bytes,
        },
        status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
    )

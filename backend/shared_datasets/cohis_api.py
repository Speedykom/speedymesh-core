from urllib.parse import urljoin

import requests
from django.conf import settings

BASE_URL = settings.COHIS_BASE_URL


def _normalize_base_url(base_url: str) -> str:
    """Normalize the base URL to ensure it ends with a slash for proper URL joining."""
    if not base_url.endswith("/"):
        base_url += "/"
    return base_url


def list_user_parquet_files(token: str, base_url: str = None):
    """
    List user parquet files from COHIS API.

    Args:
        token: Bearer token for authentication
    """
    base_url = _normalize_base_url(BASE_URL)
    url = urljoin(base_url, "datasets/")
    headers = {"Authorization": f"Bearer {token}"}
    response = requests.get(url, headers=headers, allow_redirects=False, timeout=settings.OUTBOUND_HTTP_TIMEOUT)
    response.raise_for_status()
    result = response.json()
    # Return the allowed_objects list from the response
    return result.get("allowed_objects", [])


def download_parquet_file_content(token: str, file_name: str):
    """
    Download parquet file content from COHIS API.

    Args:
        token: Bearer token for authentication
        file_name: Name of the parquet file to download
    """
    base_url = _normalize_base_url(BASE_URL)
    url = urljoin(base_url, f"datasets/{file_name}/download/")
    headers = {"Authorization": f"Bearer {token}"}
    response = requests.get(
        url, headers=headers, stream=True, allow_redirects=False, timeout=settings.OUTBOUND_HTTP_TIMEOUT
    )
    response.raise_for_status()
    return response.content

import requests
from django.conf import settings
from urllib.parse import urljoin

# Keep the default base URL for backward compatibility
DEFAULT_BASE_URL = getattr(settings, "COHIS_BASE_URL")

def _normalize_base_url(base_url: str) -> str:
    """Normalize the base URL to ensure it ends with a slash for proper URL joining."""
    if not base_url.endswith('/'):
        base_url += '/'
    return base_url

def list_user_parquet_files(token: str, base_url: str = None):
    """
    List user parquet files from COHIS API.
    
    Args:
        token: Bearer token for authentication
        base_url: Optional custom base URL. If not provided, uses default from settings.
    """
    if base_url is None:
        base_url = DEFAULT_BASE_URL
    
    base_url = _normalize_base_url(base_url)
    url = urljoin(base_url, "datasets/")
    headers = {"Authorization": f"Bearer {token}"}
    response = requests.get(url, headers=headers)
    response.raise_for_status()
    result = response.json()
    # Return the allowed_objects list from the response
    return result.get("allowed_objects", [])

def download_parquet_file_content(token: str, file_name: str, base_url: str = None):
    """
    Download parquet file content from COHIS API.
    
    Args:
        token: Bearer token for authentication
        file_name: Name of the parquet file to download
        base_url: Optional custom base URL. If not provided, uses default from settings.
    """
    if base_url is None:
        base_url = DEFAULT_BASE_URL
    
    base_url = _normalize_base_url(base_url)
    url = urljoin(base_url, f"datasets/{file_name}/download/")
    headers = {"Authorization": f"Bearer {token}"}
    response = requests.get(url, headers=headers, stream=True)
    response.raise_for_status()
    return response.content

import requests
from django.conf import settings

BASE_URL = getattr(settings, "COHIS_BASE_URL")

def list_user_parquet_files(token: str):
    url = BASE_URL + "datasets/"
    headers = {"Authorization": f"Bearer {token}"}
    response = requests.get(url, headers=headers)
    response.raise_for_status()
    result = response.json()
    # Return the allowed_objects list from the response
    return result.get("allowed_objects", [])

def download_parquet_file_content(token: str, file_name: str):
    url = BASE_URL + f"datasets/{file_name}/download/"
    headers = {"Authorization": f"Bearer {token}"}
    response = requests.get(url, headers=headers, stream=True)
    response.raise_for_status()
    return response.content

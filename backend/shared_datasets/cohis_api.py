import requests
from django.conf import settings

BASE_URL = getattr(settings, "COHIS_BASE_URL")

def list_user_parquet_files(token: str):
    url = BASE_URL + "api/datasets/"
    headers = {"Authorization": f"Bearer {token}"}
    response = requests.get(url, headers=headers)
    response.raise_for_status()
    return response.json()

def download_parquet_file_content(token: str, file_name: str):
    url = BASE_URL + f"api/datasets/{file_name}/download/"
    headers = {"Authorization": f"Bearer {token}"}
    response = requests.get(url, headers=headers, stream=True)
    response.raise_for_status()
    # Return the raw bytes for the file (no decoding)
    return response.raw.read()

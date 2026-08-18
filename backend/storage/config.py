import os

from django.utils.functional import SimpleLazyObject
from minio import Minio

MINIO_ENDPOINT = os.getenv("MINIO_URL")
MINIO_PORT = os.getenv("MINIO_PORT")
MINIO_ACCESS_KEY = os.getenv("MINIO_ACCESS_KEY")
MINIO_SECRET_KEY = os.getenv("MINIO_SECRET_KEY")


def _build_client():
    return Minio(endpoint=MINIO_ENDPOINT, access_key=MINIO_ACCESS_KEY, secret_key=MINIO_SECRET_KEY, secure=False)


MinioClient = SimpleLazyObject(_build_client)

import os

from django.utils.functional import SimpleLazyObject
from minio import Minio


class MinioInstance:
    url = os.getenv("MINIO_URL")
    access_key = os.getenv("MINIO_ACCESS_KEY")
    secret_key = os.getenv("MINIO_SECRET_KEY")


def _build_client():
    return Minio(
        MinioInstance.url, access_key=MinioInstance.access_key, secret_key=MinioInstance.secret_key, secure=False
    )


client = SimpleLazyObject(_build_client)

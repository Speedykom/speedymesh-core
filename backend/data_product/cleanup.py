"""Retryable resource cleanup after the database deletion has committed."""

import os

import requests
from django.db import transaction

from data_product.models import DataProduct, DataProductCleanup
from utils import airflow_factory
from utils.dag_cleanup import delete_superset_dataset
from utils.minio import client


def cleanup_data_product(product_id):
    # Serialize retries. If this worker dies, the record survives and all
    # operations below tolerate resources which have already been removed.
    with transaction.atomic():
        cleanup = DataProductCleanup.objects.select_for_update().filter(pk=product_id).first()
        if cleanup is None:
            return
        if DataProduct.objects.filter(name=cleanup.name).exists():
            raise RuntimeError("Cleanup requires reconciliation: a product has reused this name")
        if not delete_superset_dataset(cleanup.name):
            raise RuntimeError("Superset dataset deletion failed")
        response = requests.delete(
            f"{os.getenv('AIRFLOW_API')}/dags/{cleanup.name}",
            auth=(os.getenv("AIRFLOW_USER"), os.getenv("AIRFLOW_PASSWORD")),
            timeout=30,
        )
        if response.status_code not in (200, 204, 404):
            raise RuntimeError("Airflow DAG metadata cleanup failed")
        response = airflow_factory.delete_config(cleanup.name)
        if response.status_code not in (200, 404):
            raise RuntimeError("Airflow DAG file cleanup failed")
        objects = client.list_objects(
            cleanup.bucket, prefix=f"{cleanup.owner_id}/{cleanup.name}/", recursive=True, include_version=True
        )
        for obj in objects:
            client.remove_object(cleanup.bucket, obj.object_name, version_id=obj.version_id)
        cleanup.delete()

"""Retryable resource cleanup after the database deletion has committed."""

from django.db import transaction
from keycloak.exceptions import KeycloakGetError

from core.user_id import get_current_user_id, get_current_user_name
from data_product.models import DataProduct, DataProductCleanup
from utils.airflow import get_airflow_client
from utils.dag_cleanup import delete_superset_dataset
from utils.keycloak_auth import get_keycloak_admin
from utils.minio import client


def _owner_username(owner_id):
    """The owner's username, None only when Keycloak says the owner no longer exists.

    Any other failure raises, so a Keycloak outage keeps the cleanup pending
    instead of running it as another account that may see fewer objects.
    """
    try:
        return get_keycloak_admin().get_user(owner_id).get("username") or None
    except KeycloakGetError as exc:
        if exc.response_code == 404:
            return None
        raise


def _superset_subject(owner_id, fallback):
    """Who the Superset cleanup acts as, as (username, user id) for a token bound to that id.

    The owner while they exist, so a deletion by an editor still removes the
    owner's objects and a retry acts the same. If the owner is gone: the caller
    of this request, else the account an operator named for the retry
    (retry_data_product_cleanup --superset-user). (None, None) when there is
    nobody, so the cleanup stays pending with that reason (SPEED-1769).
    """
    owner_username = _owner_username(owner_id)
    if owner_username:
        return owner_username, owner_id
    caller = (get_current_user_name(), get_current_user_id())
    if all(caller):
        return caller
    return fallback or (None, None)


def cleanup_data_product(product_id, fallback_subject=None):
    owner_id = DataProductCleanup.objects.filter(pk=product_id).values_list("owner_id", flat=True).first()
    if owner_id is None:
        return
    # Looked up before the row lock below, so a slow Keycloak never holds it.
    subject, expected_sub = _superset_subject(owner_id, fallback_subject)
    # Serialize retries. If this worker dies, the record survives and all
    # operations below tolerate resources which have already been removed.
    with transaction.atomic():
        cleanup = DataProductCleanup.objects.select_for_update().filter(pk=product_id).first()
        if cleanup is None:
            return
        if DataProduct.objects.filter(name=cleanup.name).exists():
            raise RuntimeError("Cleanup requires reconciliation: a product has reused this name")
        if not subject:
            raise RuntimeError(
                "The owner no longer exists; retry with retry_data_product_cleanup --superset-user <username>"
            )
        if not delete_superset_dataset(cleanup.name, subject, expected_sub):
            raise RuntimeError("Superset dataset deletion failed")
        airflow = get_airflow_client()
        response = airflow.delete(f"/dags/{cleanup.name}")
        if response.status_code not in (200, 204, 404):
            raise RuntimeError("Airflow DAG metadata cleanup failed")
        response = airflow.factory_delete(cleanup.name)
        if response.status_code not in (200, 404):
            raise RuntimeError("Airflow DAG file cleanup failed")
        objects = client.list_objects(
            cleanup.bucket, prefix=f"{cleanup.owner_id}/{cleanup.name}/", recursive=True, include_version=True
        )
        for obj in objects:
            client.remove_object(cleanup.bucket, obj.object_name, version_id=obj.version_id)
        cleanup.delete()

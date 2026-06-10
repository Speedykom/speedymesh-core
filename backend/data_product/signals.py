from django.db.models.signals import post_save, post_delete
from django.dispatch import receiver

from .models import DataProduct, DataspacePublication


def _sync_published_flag(data_product: DataProduct) -> None:
    """
    Set is_published_to_dataspace=True iff at least one APPROVED publication
    exists for the product. Uses update() to avoid recursion and skip
    auto_now/last_update side-effects.

    Revocation (status → REVOKED) and hard deletion are both handled here:
    - Revocation  → post_save fires, no APPROVED row remains → flag cleared.
    - Deletion    → post_delete fires, same query, same outcome.
    A product published to multiple dataspaces stays True until the last
    APPROVED publication is either revoked or deleted.

    We always write unconditionally rather than guarding on the in-memory
    instance value: update() writes only to the DB, so the Python object
    drifts stale across consecutive signal calls on the same instance, which
    would cause the guard to silently skip a needed update.
    """
    has_approved = data_product.publications.filter(
        status=DataspacePublication.Status.APPROVED
    ).exists()

    DataProduct.objects.filter(pk=data_product.pk).update(
        is_published_to_dataspace=has_approved
    )


@receiver(post_save, sender=DataspacePublication)
def on_publication_saved(sender, instance, **kwargs):
    _sync_published_flag(instance.data_product)


@receiver(post_delete, sender=DataspacePublication)
def on_publication_deleted(sender, instance, **kwargs):
    # instance.data_product is still accessible after deletion of the
    # publication row because the FK points to DataProduct (not vice-versa).
    _sync_published_flag(instance.data_product)

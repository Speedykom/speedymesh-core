from django.db import models
from django.utils import timezone


class Organization(models.Model):
    """Local copy of a Keycloak organization (a top-level group).

    Keycloak stays the source of truth. Rows are written by
    ``utils.keycloak_directory_sync`` when the app creates or renames an
    organization and by ``manage.py sync_keycloak_directory`` for everything
    else, never edited by hand. The primary key is the Keycloak group id, not
    a generated one, so anything that already carries that id can point here
    later without a data rewrite.
    """

    id = models.UUIDField(primary_key=True, editable=False)
    name = models.CharField(max_length=255, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    synced_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name

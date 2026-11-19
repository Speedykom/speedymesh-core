from django.db import models
from django.utils import timezone


class User(models.Model):
    """Local copy of a Keycloak user.

    This is a Keycloak mirror, not the Django auth user: ``AUTH_USER_MODEL`` is
    unset and ``auth.User`` stays unused, so the two tables (``auth_user`` and
    ``users_user``) are unrelated.

    Keycloak stays the source of truth. Rows are written by
    ``utils.keycloak_directory_sync`` when an account is created through an
    invitation and by ``manage.py sync_keycloak_directory`` for everything else,
    never edited by hand. The primary key is the Keycloak user id (the token
    ``sub``), which ``Pipeline.owner_id`` and the owner ids stored on Data
    Products already carry, so they can point here later without a data rewrite.
    Usernames can be changed in Keycloak, so ``username`` is indexed but not the key.

    ``email`` and the names are personal data: do not log them.
    """

    id = models.UUIDField(primary_key=True, editable=False)
    username = models.CharField(max_length=255, db_index=True)
    email = models.CharField(max_length=255, blank=True, default="")
    first_name = models.CharField(max_length=255, blank=True, default="")
    last_name = models.CharField(max_length=255, blank=True, default="")
    enabled = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    synced_at = models.DateTimeField(default=timezone.now)
    # Set when Keycloak no longer has the user but another table (a Data Product's
    # owner) still points here, so the row is kept. Cleared when the user returns.
    missing_since = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["username"]

    def __str__(self):
        return self.username

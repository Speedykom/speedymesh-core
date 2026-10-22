import uuid

from django.db import models
from django.db.models import Q


class Connection(models.Model):
    """A saved source system (DHIS2, FHIR, a database...) people reuse.

    Non-secret settings live in ``config``. Passwords, tokens and client secrets
    live in ``secret`` as one AEAD envelope bound to this row's id
    (``connection.services.secret_context``), so a ciphertext copied onto
    another row does not decrypt. Secrets are write-only through the API.

    A connection belongs either to the person who created it (``scope=user``)
    or to a Keycloak team (``scope=team``), in which case every member of that
    team can see, use and edit it.
    """

    SCOPE_USER = "user"
    SCOPE_TEAM = "team"
    SCOPE_CHOICES = [(SCOPE_USER, "Only me"), (SCOPE_TEAM, "Team")]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=120)
    description = models.TextField(blank=True, default="")
    connector_type = models.CharField(max_length=40)
    config = models.JSONField(default=dict, blank=True)
    secret = models.TextField(blank=True, default="")

    scope = models.CharField(max_length=10, choices=SCOPE_CHOICES)
    owner_id = models.UUIDField(db_index=True)
    team_id = models.CharField(max_length=64, blank=True, default="", db_index=True)
    team_name = models.CharField(max_length=255, blank=True, default="")

    created_by = models.UUIDField()
    updated_by = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    last_test_ok = models.BooleanField(null=True, blank=True)
    last_test_message = models.TextField(blank=True, default="")
    last_tested_at = models.DateTimeField(null=True, blank=True)
    # The server the last passing test reached: DHIS2 version and system
    # name, or FHIR version and server software. Empty after a failed test.
    last_test_server = models.JSONField(blank=True, default=dict)

    class Meta:
        db_table = "connection_connection"
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["owner_id", "name"],
                condition=Q(scope="user"),
                name="connection_unique_personal_name",
            ),
            models.UniqueConstraint(
                fields=["team_id", "name"],
                condition=Q(scope="team"),
                name="connection_unique_team_name",
            ),
        ]

    def __str__(self):
        return f"Connection(name={self.name}, type={self.connector_type}, scope={self.scope})"

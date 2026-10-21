import uuid

from django.db import models


class DataLensWorkspace(models.Model):
    """The durable workspace one authenticated person owns in one deployment.

    Governed DataLens sessions name a workspace by id. The owner is the identity
    Core authenticated -- deployment, issuer and subject -- never a key the
    browser supplies. The id is generated once and never edited, so a saved
    analysis keeps pointing at the same workspace across sessions.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    deployment_id = models.CharField(max_length=128)
    identity_issuer = models.CharField(max_length=512)
    subject = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "ai_fabric_datalens_workspace"
        constraints = [
            models.UniqueConstraint(
                fields=["deployment_id", "identity_issuer", "subject"],
                name="uniq_datalens_workspace_owner",
            ),
            # An empty part would make unrelated identities collide on one row.
            models.CheckConstraint(
                check=models.Q(deployment_id__gt="", identity_issuer__gt="", subject__gt=""),
                name="datalens_workspace_owner_not_empty",
            ),
        ]

    def __str__(self):
        return str(self.id)

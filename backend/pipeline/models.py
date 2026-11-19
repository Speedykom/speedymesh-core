import uuid

from django.db import models


class Pipeline(models.Model):
    """
    Pipeline model optimized for read-heavy operations:
    - Individual field indexes on frequently queried fields (name, owner)
    - Composite indexes for common query patterns
    - Minimal indexes to reduce write overhead while maintaining read performance

    Query patterns optimized for:
    1. Listing user's pipelines by date (most common operation)
    2. Looking up specific pipeline by name for a user
    3. Filtering pipelines by status
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=255, db_index=True)
    description = models.TextField(blank=True)
    # The Keycloak user mirror row; the column is still ``owner_id``, so ``owner_id=`` filters
    # and creates keep working. PROTECT: the directory sync keeps a user a pipeline still has.
    owner = models.ForeignKey("users.User", on_delete=models.PROTECT, db_column="owner_id", related_name="pipelines")
    # The owner's team when the pipeline was made; later membership changes do not move it.
    # Empty for an owner with no team (an organization admin, say) and until a pipeline made by
    # the previous release is linked (manage.py link_pipeline_teams).
    team = models.ForeignKey("team.Team", null=True, blank=True, on_delete=models.PROTECT, related_name="pipelines")
    created = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    # Minio storage information
    minio_path = models.CharField(max_length=512)

    # Pipeline status and validation
    check_status = models.CharField(max_length=50)
    check_text = models.TextField()

    # The saved connection (connection app) a generated pipeline reads its
    # source through; None for pipelines that carry their own credentials.
    connection_id = models.UUIDField(null=True, blank=True, db_index=True)
    # The template the pipeline was created from, and for one read through a
    # saved connection the fingerprint of how it reads its source then
    # (pipeline/conformity.py): what a conformity badge compares against.
    template = models.CharField(max_length=255, blank=True, default="")
    source_fingerprint = models.CharField(max_length=64, blank=True, default="")

    # The data products a merge pipeline was built from, as [{"id", "access_type"}]
    # with the access type they had at merge time. None for every other kind of
    # pipeline, and for merges made before this was recorded. A data product made
    # from this pipeline cannot be wider than the narrowest of them (SPEED-1441).
    merged_from = models.JSONField(null=True, blank=True)

    class Meta:
        db_table = "pipeline_pipeline"
        indexes = [
            models.Index(fields=["owner", "name"]),  # Composite index for user's pipeline lookups
            models.Index(fields=["owner", "-created"]),  # For listing user's pipelines by date
        ]
        index_together = [
            ["owner", "name", "check_status"],  # for filtered views
        ]
        unique_together = [["owner", "name"]]  # Prevent duplicate names per user

    def __str__(self):
        return f"Pipeline(name={self.name}, user={self.owner_id})"

    def get_absolute_url(self):
        return f"/api/pipelines/{self.id}/"

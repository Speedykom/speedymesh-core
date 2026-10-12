import uuid

from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone


class DataContract(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    api_version = models.CharField(max_length=10, default="v3.0.1")
    kind = models.CharField(max_length=20, default="DataContract")
    name = models.CharField(max_length=150, unique=True)
    version = models.CharField(max_length=20)  # Format: major.minor.patch
    description = models.JSONField(default=dict)  # purpose/limitations/usage
    status = models.CharField(
        max_length=20, choices=[("draft", "Draft"), ("active", "Active"), ("deprecated", "Deprecated")], default="draft"
    )
    team = models.JSONField(default=list, help_text="Team members and roles")  # Team & Roles
    schema = models.JSONField(
        null=False, blank=False, help_text="ODCS schema objects and properties"
    )  # The schema of the data contract
    servers = models.JSONField(default=list, blank=True)
    custom_properties = models.JSONField(default=list, blank=True)
    contractCreatedTs = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "datacontract_datacontract"

    def __str__(self):
        return f"{self.name} (v{self.version})"

    def save(self, *args, **kwargs):
        update_fields = kwargs.get("update_fields")
        saves_schema = self._state.adding or update_fields is None or "schema" in update_fields
        existing_schema = None
        if saves_schema and not self._state.adding:
            existing_schema = type(self).objects.filter(pk=self.pk).values_list("schema", flat=True).first()
        if saves_schema:
            from .quality import QualityRuleValidationError, assign_rule_ids, validate_unique_rule_names

            try:
                if self._state.adding or self.schema != existing_schema:
                    validate_unique_rule_names(self.schema)
                self.schema = assign_rule_ids(self.schema, self.id, existing_schema=existing_schema)
            except QualityRuleValidationError as exc:
                raise ValidationError({"schema": str(exc)}) from exc
        super().save(*args, **kwargs)

    @property
    def current_version(self):
        # Versions are append-only and published with each change, so the current one shares the version number.
        return self.versions.filter(version=self.version).first()


class ImmutableDataContractVersionError(Exception):
    pass


class DataContractVersion(models.Model):
    """An immutable snapshot of one data contract version, as uploaded to MinIO."""

    # The MinIO copy can be re-uploaded (new version id) without the content changing.
    MUTABLE_FIELDS = frozenset({"minio_version_id"})

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    # Cascades until data contracts are soft deleted; then this should become PROTECT.
    data_contract = models.ForeignKey(DataContract, on_delete=models.CASCADE, related_name="versions")
    version = models.CharField(max_length=20)
    # Stored as text, not JSON: jsonb reorders keys, which would change the YAML bytes and the checksum.
    document = models.TextField(help_text="ODCS YAML exactly as uploaded to MinIO")
    checksum = models.CharField(max_length=64, help_text="sha256 of the document")
    minio_version_id = models.CharField(max_length=255, null=True, blank=True)
    restored_from = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.SET_NULL, related_name="restorations"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "datacontract_datacontractversion"
        ordering = ["created_at"]
        constraints = [
            models.UniqueConstraint(fields=["data_contract", "version"], name="unique_data_contract_version"),
        ]

    def __str__(self):
        return f"{self.data_contract_id} (v{self.version})"

    def save(self, *args, **kwargs):
        if self._state.adding:
            if self.restored_from and self.restored_from.data_contract_id != self.data_contract_id:
                raise ValidationError("A data contract version can only restore a version of the same data contract.")
        else:
            update_fields = kwargs.get("update_fields")
            if update_fields is None or not set(update_fields) <= self.MUTABLE_FIELDS:
                raise ImmutableDataContractVersionError("Data contract versions cannot be changed once created.")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        # Deleting the data contract still cascades: the collector bypasses this method.
        raise ImmutableDataContractVersionError("Data contract versions cannot be deleted on their own.")

import uuid
from datetime import timedelta

from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import JSONField
from django.utils.timezone import now

from domain.models import Domain
from tag.models import Tag

from . import legacy_columns


# ODCS dataProduct model
class DataProduct(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    api_version = models.CharField(max_length=20, default="v1.0.0")
    kind = models.CharField(max_length=40, default="DataProduct")
    name = models.CharField(max_length=255, unique=True)
    version = models.CharField(max_length=20, default="1.0.0")
    description = JSONField(default=dict)  # purpose/limitations/usage
    creation_date = models.DateField(auto_now_add=True)
    created_at = models.DateTimeField(
        auto_now_add=True,
        null=True,
        help_text="Exact creation time; empty for products created before this field existed.",
    )
    last_update = models.DateField(auto_now=True)
    # Retired: the output port is built from the data contract link. Retained for schema compatibility.
    output_ports = JSONField(default=list)
    # The data contract version the product uses: set on creation, moved forward with each new version.
    data_contract_version = models.ForeignKey(
        "data_contract.DataContractVersion",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="data_products",
    )
    input_ports = JSONField()
    consumers = models.TextField()
    # The pipeline this product is built on, one of its owner's. It replaces the free-text
    # ``data_pipeline`` name, whose column stays in the table for the slot running the previous
    # release (0033; ``save`` keeps it written) and which ``data_pipeline`` below still reads as the
    # pipeline's name. Nullable: many products have none, and the previous release inserts without
    # it (``manage.py link_data_product_pipelines`` fills it in). A pipeline belongs to one product.
    pipeline = models.OneToOneField(
        "pipeline.Pipeline", null=True, blank=True, on_delete=models.PROTECT, related_name="data_product"
    )
    # Links to the Keycloak mirror. They replace the ``team`` JSON, the owner stored inside
    # it and the ``organization`` text, whose columns stay in the table for the slot running
    # the previous release (0030; ``legacy_columns`` keeps them written). Nullable because
    # that release still inserts products without them; ``manage.py link_data_products``
    # fills them in.
    team = models.ForeignKey("team.Team", null=True, blank=True, on_delete=models.PROTECT, related_name="data_products")
    owner = models.ForeignKey(
        "users.User", null=True, blank=True, on_delete=models.PROTECT, related_name="data_products"
    )
    domain = models.ForeignKey(Domain, on_delete=models.SET_NULL, null=True, blank=True, related_name="data_products")
    access_type = models.TextField()
    enable_preview = models.BooleanField(default=False)
    metadata = JSONField(default=dict)
    # The conformity badge as of the latest contract validation
    # (data_product/conformity.py); None when the product's pipeline doesn't
    # read a saved DHIS2 or FHIR connection.
    conformity = JSONField(null=True, blank=True, default=None)
    tags = models.ManyToManyField(
        Tag, related_name="data_products", blank=True, help_text="Tags associated with the data product."
    )

    class Meta:
        db_table = "dataproduct_dataproduct"

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        update_fields = kwargs.get("update_fields")
        touches_pipeline = update_fields is None or "pipeline" in update_fields
        # A product the previous release made has its name in the legacy column and no link yet, so
        # a save must not blank the name until the link command has linked it (writing an empty
        # name is only needed when a link was removed).
        if touches_pipeline and (self.pipeline_id is not None or getattr(self, "_saved_pipeline_id", None)):
            legacy_columns.write_pipeline(self.pk, self.data_pipeline)
        self._saved_pipeline_id = self.pipeline_id

    @classmethod
    def from_db(cls, db, field_names, values):
        instance = super().from_db(db, field_names, values)
        # The link as loaded, so ``save`` can tell a cleared link from one that was never set.
        instance._saved_pipeline_id = instance.__dict__.get("pipeline_id")
        return instance

    @property
    def data_pipeline(self) -> str:
        """The linked pipeline's name, as the API has always shown it; empty for no pipeline."""
        return self.pipeline.name if self.pipeline_id else ""

    def owner_key(self) -> str:
        """The owner's id as text. Raises ``ValidationError`` for a product with no owner, as
        the ``owner_id`` property did before the owner became a link (``owner_id`` is now the
        link's UUID, or ``None``)."""
        if self.owner_id:
            return str(self.owner_id)
        raise ValidationError("A data product must have an owner.")

    def team_key(self) -> str:
        """The team's id as text; raises ``ValidationError`` for a product with no team."""
        if self.team_id:
            return str(self.team_id)
        raise ValidationError("A data product must belong to a team.")

    @property
    def organization(self) -> str:
        """The name of the team's organization; empty for a product with no team."""
        return self.team.organization.name if self.team_id else ""

    @property
    def data_contract(self):
        # Read through the pinned version so the two can never disagree.
        version = self.data_contract_version
        return version.data_contract if version else None

    @property
    def owner_name(self) -> str:
        if self.owner is not None and self.owner.username:
            return self.owner.username
        raise ValidationError("A data product's owner must have a username.")

    @property
    def team_snapshot(self) -> dict:
        """The team as the API, the YAML and the lineage have always shown it:
        ``{id, name, members: [owner]}``, built from the linked Team and User rows."""
        team = self.team
        if team is None:
            return {}
        members = []
        owner = self.owner
        if owner is not None:
            members.append({"id": str(owner.id), "name": owner.username, "role": "owner", "username": owner.username})
        return {"id": str(team.id), "name": team.name, "members": members}


class AgentAccessContractBinding(models.Model):
    product = models.OneToOneField(DataProduct, on_delete=models.CASCADE, related_name="agent_access_binding")
    contract = models.ForeignKey(
        "data_contract.DataContract", on_delete=models.PROTECT, related_name="governing_data_products"
    )
    set_by = models.CharField(max_length=255)
    set_at = models.DateTimeField(auto_now=True)

    def __str__(self) -> str:
        return f"{self.product_id} -> {self.contract_id}"


class DataProductCleanup(models.Model):
    """Durable external cleanup recorded in the same commit as product deletion."""

    data_product_id = models.UUIDField(primary_key=True)
    name = models.CharField(max_length=255)
    owner_id = models.CharField(max_length=255)
    bucket = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class ValidationResult(models.Model):
    id = models.CharField(max_length=100, primary_key=True)
    data_contract = models.ForeignKey("data_contract.DataContract", on_delete=models.CASCADE)
    data_product = models.ForeignKey("DataProduct", on_delete=models.CASCADE)
    data_contract_version = models.CharField(max_length=50)
    timestamp_start = models.DateTimeField()
    timestamp_end = models.DateTimeField()
    result = models.CharField(max_length=50)
    checks = models.JSONField(default=list)
    summary = models.JSONField(default=dict)
    # The run's compliance (data_contract.quality.compliance), kept with it so
    # the catalogue can sort and filter on the score and every screen words it
    # the same way ("9 of 10 checks passed"). The score is null when no check ran.
    compliance_score = models.FloatField(null=True, blank=True)
    passed_checks = models.PositiveIntegerField(default=0)
    ran_checks = models.PositiveIntegerField(default=0)
    not_run_checks = models.PositiveIntegerField(default=0)
    details = models.JSONField(default=dict, blank=True)  # Flexible field for extra validation metadata

    class Meta:
        db_table = "dataproduct_validationresult"

    def __str__(self):
        return f"ValidationResult(run_id={self.id}, result={self.result})"


# What a list of products shows of each product's latest validation run: its
# status and compliance, never its checks or logs.
LATEST_VALIDATION_FIELDS = (
    "result",
    "compliance_score",
    "passed_checks",
    "ran_checks",
    "not_run_checks",
    "timestamp_end",
)


def with_latest_validation(products):
    """Annotate each product with its latest validation run (latest_<field>), in the same query.

    A product that was never validated gets None for every field, so a list of
    products costs one query however many it holds.
    """
    latest = ValidationResult.objects.filter(data_product=models.OuterRef("pk")).order_by("-timestamp_end")
    return products.annotate(
        **{f"latest_{field}": models.Subquery(latest.values(field)[:1]) for field in LATEST_VALIDATION_FIELDS}
    )


class AccessToken(models.Model):
    owner_id = models.UUIDField()
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    data_product_id = models.UUIDField(null=True, blank=True)
    token_name = models.CharField(max_length=255, blank=True, null=True, unique=True)
    token_value = models.TextField()
    download_url = models.URLField(max_length=500)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()

    def __str__(self):
        return self.token_name or str(self.id)

    def save(self, *args, **kwargs):
        if not self.expires_at:
            from django.utils.timezone import now

            if not self.created_at:
                self.created_at = now()
            self.expires_at = self.created_at + timedelta(hours=24)
        super().save(*args, **kwargs)

    def is_expired(self):
        from django.utils.timezone import now

        return now() > self.expires_at


class ExposedDataProduct(models.Model):
    """
    model for exposed data products
    """

    DURATION_CHOICES = [
        ("30m", "30 minutes"),
        ("24h", "24 hours"),
        ("1w", "1 week"),
        ("forever", "Forever"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner_id = models.UUIDField()
    data_product_id = models.UUIDField()
    data_product_name = models.CharField(max_length=255, blank=True, null=True)
    token_value = models.CharField(max_length=64, unique=True)
    exposure_name = models.CharField(max_length=255, blank=True, null=True)
    duration = models.CharField(max_length=10, choices=DURATION_CHOICES, default="24h")
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True)

    file_size = models.BigIntegerField(null=True, blank=True)  # bytes please convert to kb/mb in frontend
    file_name = models.CharField(max_length=255, blank=True, null=True)

    class Meta:
        db_table = "exposed_data_products"
        unique_together = ["data_product_id", "is_active"]

    def __str__(self):
        return self.exposure_name or str(self.data_product_id)

    def save(self, *args, **kwargs):
        if not self.expires_at and self.duration != "forever":
            duration_mapping = {
                "30m": timedelta(minutes=30),
                "24h": timedelta(hours=24),
                "1w": timedelta(weeks=1),
            }
            if not self.created_at:
                self.created_at = now()
            self.expires_at = self.created_at + duration_mapping[self.duration]
        super().save(*args, **kwargs)

    def is_expired(self):
        if self.duration == "forever":
            return False
        return now() > self.expires_at if self.expires_at else False

    def is_accessible(self):
        return self.is_active and not self.is_expired()

import uuid
from datetime import timedelta

from django.conf import settings
from django.contrib.postgres.indexes import GinIndex
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import JSONField
from django.utils.timezone import now

from domain.models import Domain
from tag.models import Tag


# ODCS dataProduct model
class DataProduct(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    api_version = models.CharField(max_length=20, default="v1.0.0")
    kind = models.CharField(max_length=40, default="DataProduct")
    name = models.CharField(max_length=255, unique=True)
    version = models.CharField(max_length=20, default="1.0.0")
    description = JSONField(default=dict)  # purpose/limitations/usage
    creation_date = models.DateField(auto_now_add=True)
    last_update = models.DateField(auto_now=True)
    output_ports = JSONField(default=list)
    input_ports = JSONField()
    consumers = models.TextField()
    data_pipeline = models.TextField()
    organization = models.TextField()
    team = JSONField(default=dict)
    domain = models.ForeignKey(Domain, on_delete=models.SET_NULL, null=True, blank=True, related_name="data_products")
    access_type = models.TextField()
    enable_preview = models.BooleanField(default=False)
    metadata = JSONField(default=dict)
    is_published_to_dataspace = models.BooleanField(
        default=False,
        help_text="Set to True when the product is published to a Dataspace.",
    )
    tags = models.ManyToManyField(
        Tag, related_name="data_products", blank=True, help_text="Tags associated with the data product."
    )

    class Meta:
        db_table = "dataproduct_dataproduct"
        indexes = [GinIndex(fields=["team"], name="dataprod_team_gin")]

    def __str__(self):
        return self.name

    @property
    def owner_id(self) -> str:
        team = self.team or {}
        for m in team.get("members") or []:
            if (m or {}).get("role") == "owner" and m.get("id"):
                return str(m["id"])
        raise ValidationError("team.members must contain exactly one owner with an 'id'.")

    @property
    def owner_name(self) -> str:
        team = self.team or {}
        for m in team.get("members") or []:
            if (m or {}).get("role") == "owner":
                name = (m or {}).get("name")
                if name:
                    return str(name)
                break
        raise ValidationError("team.members must contain an owner with a non-empty 'name'.")

    @property
    def team_id(self) -> str:
        team_id = (self.team or {}).get("id")
        if team_id:
            return str(team_id)
        raise ValidationError("team.id must be set.")


class ValidationResult(models.Model):
    id = models.CharField(max_length=100, primary_key=True)
    data_contract = models.ForeignKey("data_contract.DataContract", on_delete=models.CASCADE)
    data_product = models.ForeignKey("DataProduct", on_delete=models.CASCADE)
    data_contract_version = models.CharField(max_length=50)
    timestamp_start = models.DateTimeField()
    timestamp_end = models.DateTimeField()
    result = models.CharField(max_length=50)
    checks = models.JSONField(default=list)
    details = models.JSONField(default=dict, blank=True)  # Flexible field for extra validation metadata

    class Meta:
        db_table = "dataproduct_validationresult"

    def __str__(self):
        return f"ValidationResult(run_id={self.id}, result={self.result})"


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


class DataspacePublication(models.Model):
    class Status(models.TextChoices):
        PENDING_APPROVAL = "pending_approval", "Pending Approval"
        APPROVED = "approved", "Approved"
        REVOKED = "revoked", "Revoked"

    class Visibility(models.TextChoices):
        LISTED = "listed", "Listed"
        UNLISTED = "unlisted", "Unlisted"

    data_product = models.ForeignKey(DataProduct, on_delete=models.CASCADE, related_name="publications")
    dataspace_id = models.CharField(max_length=255)
    asset_id = models.UUIDField(default=uuid.uuid4, unique=True)
    published_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    published_at = models.DateTimeField(auto_now_add=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING_APPROVAL)
    policy_template_ref = models.CharField(max_length=255, blank=True, default="")
    policy_content = models.JSONField(
        default=dict,
        blank=True,
        help_text=(
            "Full ODRL policy document (JSON-LD). When set, this is returned verbatim "
            "by GET /assets/{id}/policy. When empty, a minimal policy is generated from "
            "policy_template_ref."
        ),
    )
    visibility = models.CharField(max_length=10, choices=Visibility.choices, default=Visibility.LISTED)
    sovereign_tenant = models.ForeignKey(
        "tenant_mgmt.SovereignTenant",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="publications",
        help_text="The sovereign tenant (independent DID/VC identity) this publication is attributed to, if any.",
    )

    class Meta:
        db_table = "dataproduct_dataspacepublication"
        constraints = [
            models.UniqueConstraint(
                fields=["data_product", "dataspace_id"],
                condition=models.Q(status="approved"),
                name="unique_approved_publication_per_dataspace",
            )
        ]

    def __str__(self):
        return f"{self.data_product} -> {self.dataspace_id} ({self.status})"


class DataspaceTransfer(models.Model):
    """A data transfer managed by the SpeedyMesh adapter under a negotiated
    agreement. State machine and wire shape follow the Adapter API contract
    for the Adapter API, NOT raw Dataspace Protocol."""

    class State(models.TextChoices):
        REQUESTED = "REQUESTED"  # accepted; not yet preparing
        PROVISIONING = "PROVISIONING"  # adapter is preparing data
        STARTED = "STARTED"  # bytes are flowing
        COMPLETED = "COMPLETED"  # delivered and acknowledged
        FAILED = "FAILED"  # terminal failure; error populated
        TERMINATED = "TERMINATED"  # cancelled before completion

    class DataPlane(models.TextChoices):
        HTTP_PULL = "HTTP-PULL"
        HTTP_PUSH = "HTTP-PUSH"
        S3 = "S3"
        FHIR_PUSH = "FHIR-PUSH"

    # States in which the transfer has reached a terminal outcome.
    TERMINAL_STATES = frozenset({State.COMPLETED, State.FAILED, State.TERMINATED})

    # Allowed forward transitions. Terminal states accept nothing further.
    _ALLOWED_TRANSITIONS = {
        State.REQUESTED: {State.PROVISIONING, State.STARTED, State.FAILED, State.TERMINATED},
        State.PROVISIONING: {State.STARTED, State.FAILED, State.TERMINATED},
        State.STARTED: {State.COMPLETED, State.FAILED, State.TERMINATED},
        State.COMPLETED: set(),
        State.FAILED: set(),
        State.TERMINATED: set(),
    }

    provider_pid = models.UUIDField(primary_key=True, default=uuid.uuid4)
    agreement_id = models.CharField(max_length=255, db_index=True)
    publication = models.ForeignKey(
        DataspacePublication,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="transfers",
    )
    consumer_did = models.CharField(max_length=512)
    data_plane = models.CharField(max_length=20, choices=DataPlane.choices)
    target = models.JSONField(default=dict)
    options = models.JSONField(default=dict, blank=True)
    idempotency_key = models.UUIDField(unique=True, null=True, blank=True)
    state = models.CharField(
        max_length=20,
        choices=State.choices,
        default=State.REQUESTED,
    )
    applied_rules = models.JSONField(default=dict)
    bytes_transferred = models.BigIntegerField(null=True, blank=True)
    error_code = models.CharField(max_length=100, blank=True, default="")
    error_reason = models.TextField(blank=True, default="")
    error_occurred_at = models.DateTimeField(null=True, blank=True)
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "dataproduct_dataspacetransfer"

    def __str__(self):
        return f"DataspaceTransfer({self.provider_pid}, {self.state})"

    # ── State-transition seam ────────────────────────────────────────────────
    # The adapter/backend owns transfer-state progression as it materializes
    # data (contract §3.4). A future data-plane worker calls these methods; the
    # connector observes the result via GET /transfers/{id} and mirrors it back
    # over the audit endpoint (§3.6). Each method enforces the state machine and
    # raises ValueError on an illegal transition.

    def _transition(self, target_state, *, update_fields):
        if target_state not in self._ALLOWED_TRANSITIONS.get(self.state, set()):
            raise ValueError(f"Illegal transfer transition {self.state} -> {target_state}")
        self.state = target_state
        self.save(update_fields=[*update_fields, "state", "updated_at"])

    def mark_provisioning(self):
        self._transition(self.State.PROVISIONING, update_fields=[])

    def mark_started(self, when):
        self.started_at = when
        self._transition(self.State.STARTED, update_fields=["started_at"])

    def mark_completed(self, when, bytes_transferred=None):
        self.completed_at = when
        self.bytes_transferred = bytes_transferred
        self._transition(self.State.COMPLETED, update_fields=["completed_at", "bytes_transferred"])

    def mark_failed(self, code, reason, when):
        self.error_code = code
        self.error_reason = reason
        self.error_occurred_at = when
        self._transition(
            self.State.FAILED,
            update_fields=["error_code", "error_reason", "error_occurred_at"],
        )

    def mark_terminated(self, reason, when, code="TERMINATED"):
        self.error_code = code
        self.error_reason = reason
        self.error_occurred_at = when
        self._transition(
            self.State.TERMINATED,
            update_fields=["error_code", "error_reason", "error_occurred_at"],
        )

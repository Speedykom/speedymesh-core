import uuid

from django.conf import settings
from django.db import models

from data_product.models import DataProduct


class DataspacePublication(models.Model):
    class Status(models.TextChoices):
        PENDING_APPROVAL = "pending_approval", "Pending Approval"
        APPROVED = "approved", "Approved"
        # A rejection at review is not the same state as a live publication
        # withdrawn later. Rejected means the tenant refused it; revoked means
        # an approved publication was withdrawn. See SPEED-1243.
        REJECTED = "rejected", "Rejected"
        REVOKED = "revoked", "Revoked"

    class Visibility(models.TextChoices):
        LISTED = "listed", "Listed"
        UNLISTED = "unlisted", "Unlisted"

    data_product = models.ForeignKey(DataProduct, on_delete=models.CASCADE, related_name="publications")
    dataspace_id = models.CharField(max_length=255)
    asset_id = models.UUIDField(default=uuid.uuid4, unique=True)
    published_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    published_by_keycloak_id = models.CharField(
        max_length=255,
        blank=True,
        default="",
        help_text=(
            "Keycloak user id (sub) of the person who drafted/submitted this publication. "
            "Used to refuse self-approval: the organization reviewer must be a different "
            "person from the drafter. See SPEED-1243."
        ),
    )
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

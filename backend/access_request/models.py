import uuid

from django.db import models


class AccessRequest(models.Model):
    """
    Tracks access requests to data products.
    A request can be made by a single user or on behalf of a team.
    """

    # ── Status choices ────────────────────────────────────────────
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        APPROVED = "APPROVED", "Approved"
        DENIED = "DENIED", "Denied"
        REVOKED = "REVOKED", "Revoked"

    class AccessScope(models.TextChoices):
        SINGLE_USER = "SINGLE_USER", "Single User"
        TEAM = "TEAM", "Team"

    class ResourceType(models.TextChoices):
        DATA_PRODUCT = "DATA_PRODUCT", "Data Product"
        DASHBOARD = "DASHBOARD", "Dashboard"

    # ── PK ────────────────────────────────────────────────────────
    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )

    # ── Who is requesting ─────────────────────────────────────────
    requester = models.CharField(
        max_length=255,
        help_text="Keycloak user ID (sub) of the requester.",
    )

    # Only populated when access_scope = TEAM
    requester_team = models.CharField(
        max_length=255,
        blank=True,
        default="",
        help_text="Keycloak group ID of the requesting team (empty for single-user requests).",
    )
    requester_team_name = models.CharField(
        max_length=255,
        blank=True,
        default="",
        help_text="Human-readable team name at the time of the request.",
    )
    sovereign_tenant = models.ForeignKey(
        "tenant_mgmt.SovereignTenant",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="access_requests",
        help_text="The requester's sovereign tenant (independent DID/VC identity), if their organization has one.",
    )

    # ── What is being requested ───────────────────────────────────
    resource = models.UUIDField(
        help_text="ID of the data product or dashboard.",
    )
    resource_name = models.CharField(
        max_length=255,
        help_text="Snapshot of the resource name at request time.",
    )
    resource_team = models.CharField(
        max_length=255,
        help_text="Keycloak group ID of the team that owns the resource.",
    )
    resource_type = models.CharField(
        max_length=20,
        choices=ResourceType.choices,
        default=ResourceType.DATA_PRODUCT,
    )

    # ── Request metadata ──────────────────────────────────────────
    access_scope = models.CharField(
        max_length=20,
        choices=AccessScope.choices,
        default=AccessScope.SINGLE_USER,
    )
    purpose = models.TextField(
        help_text="Why the requester needs access.",
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
        db_index=True,
    )
    response_notes = models.TextField(
        blank=True,
        default="",
        help_text="Optional reviewer notes captured when an access request is decided.",
    )

    # ── Timestamps ────────────────────────────────────────────────
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "access_request"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["resource", "status"], name="idx_ar_resource_status"),
            models.Index(fields=["requester", "status"], name="idx_ar_requester_status"),
        ]
        constraints = [
            # A user can have at most one non-revoked single-user request per resource
            models.UniqueConstraint(
                fields=["requester", "resource"],
                condition=models.Q(access_scope="SINGLE_USER")
                & ~models.Q(status="REVOKED")
                & ~models.Q(status="DENIED"),
                name="unique_active_user_request",
            ),
            # A team can have at most one non-revoked team request per resource
            models.UniqueConstraint(
                fields=["requester_team", "resource"],
                condition=models.Q(access_scope="TEAM") & ~models.Q(status="REVOKED") & ~models.Q(status="DENIED"),
                name="unique_active_team_request",
            ),
        ]

    def __str__(self):
        scope = f"[{self.access_scope}] " if self.access_scope == self.AccessScope.TEAM else ""
        return f"{scope}{self.requester} → {self.resource_name} ({self.status})"

    # ── Helpers ───────────────────────────────────────────────────

    @property
    def is_pending(self):
        return self.status == self.Status.PENDING

    @property
    def is_active(self):
        """True for requests that represent current or in-flight access."""
        return self.status in (self.Status.PENDING, self.Status.APPROVED)

    @property
    def can_be_cancelled(self):
        return self.status == self.Status.PENDING

    @property
    def can_be_revoked(self):
        return self.status == self.Status.APPROVED

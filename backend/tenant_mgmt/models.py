import uuid

from django.db import models
from django.db.models import Q


class SovereignTenantQuerySet(models.QuerySet):
    def taking_part(self):
        """The tenants that take part in the dataspace (``SovereignTenant.takes_part``)."""
        return self.filter(SovereignTenant.takes_part_q())

    def suspended(self):
        return self.filter(provisioning_status=SovereignTenant.PROVISIONING_SUSPENDED)


class SovereignTenant(models.Model):
    PROVISIONING_DRAFT = "draft"
    PROVISIONING_PROVISIONING = "provisioning"
    PROVISIONING_ACTIVE = "active"
    PROVISIONING_FAILED = "failed"
    PROVISIONING_SUSPENDED = "suspended"
    PROVISIONING_STATUS_CHOICES = [
        (PROVISIONING_DRAFT, "Draft"),
        (PROVISIONING_PROVISIONING, "Provisioning"),
        (PROVISIONING_ACTIVE, "Active"),
        (PROVISIONING_FAILED, "Failed"),
        (PROVISIONING_SUSPENDED, "Suspended"),
    ]

    VC_NONE = "none"
    VC_PENDING = "pending"
    VC_ISSUED = "issued"
    VC_SUSPENDED = "suspended"
    VC_STATUS_CHOICES = [
        (VC_NONE, "None"),
        (VC_PENDING, "Pending"),
        (VC_ISSUED, "Issued"),
        (VC_SUSPENDED, "Suspended"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org_name = models.CharField(max_length=255, unique=True)
    keycloak_group_id = models.CharField(
        max_length=255,
        blank=True,
        default="",
        db_index=True,
        help_text=(
            "Keycloak group id of the tenant's organization. Sovereign approval "
            "authority is scoped to members of this group, so a dataspace_manager "
            "of one tenant can never act for another. See SPEED-474 / SPEED-1243."
        ),
    )
    did = models.CharField(max_length=512, blank=True, default="")
    vc_status = models.CharField(max_length=20, choices=VC_STATUS_CHOICES, default=VC_NONE)
    provisioning_status = models.CharField(
        max_length=20,
        choices=PROVISIONING_STATUS_CHOICES,
        default=PROVISIONING_DRAFT,
    )
    identity_hub_participant_id = models.CharField(max_length=255, blank=True, default="")
    identity_hub_issuer_endpoint = models.URLField(blank=True, default="")
    credential_service_endpoint = models.URLField(blank=True, default="")
    credential_resource_id = models.CharField(max_length=255, blank=True, default="")

    metadata = models.JSONField(default=dict, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    provisioned_at = models.DateTimeField(null=True, blank=True)
    suspended_at = models.DateTimeField(null=True, blank=True)

    objects = SovereignTenantQuerySet.as_manager()

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"SovereignTenant({self.org_name}, {self.provisioning_status})"

    # An organization takes part in the dataspace only while its sovereign tenant exists and is active (SPEED-1581).
    # A suspended tenant does not, and neither does one still in draft, being provisioned or failed. Every "has the
    # organization joined" check reads this rule, through ``takes_part`` for a tenant in hand and ``takes_part_q``
    # for a query, and none derives it again.
    @staticmethod
    def takes_part_q(prefix=""):
        """A Q for the tenants that take part; ``prefix`` is the path to the tenant, e.g. ``"sovereign_tenant"``."""
        field = f"{prefix}__provisioning_status" if prefix else "provisioning_status"
        return Q(**{field: SovereignTenant.PROVISIONING_ACTIVE})

    @property
    def takes_part(self):
        return self.provisioning_status == self.PROVISIONING_ACTIVE

    @property
    def is_suspended(self):
        return self.provisioning_status == self.PROVISIONING_SUSPENDED

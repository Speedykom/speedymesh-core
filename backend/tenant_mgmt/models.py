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
    # Which kind of DID the tenant has (SPEED-1827, ADR 2026-07-31 Decision 2): on a domain the organization
    # controls (it survives a change of host), or the host-namespace fallback (it does not, and the screen says so).
    DID_TIER_OWN_DOMAIN = "own_domain"
    DID_TIER_FALLBACK = "fallback"
    DID_TIER_CHOICES = [
        (DID_TIER_OWN_DOMAIN, "Own domain"),
        (DID_TIER_FALLBACK, "Fallback (not portable)"),
    ]
    did_tier = models.CharField(max_length=20, choices=DID_TIER_CHOICES, default=DID_TIER_FALLBACK)
    did_domain = models.CharField(
        max_length=253,
        blank=True,
        default="",
        help_text="The domain the organization controls and points at the host; empty on the fallback tier.",
    )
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
    # The admin address of the issuer that issued the credential, so it is revoked there even after the deployment
    # has moved to another issuer (SPEED-1850). Empty for credentials from before it was recorded.
    credential_issuer_url = models.CharField(max_length=500, blank=True, default="")

    metadata = models.JSONField(default=dict, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    provisioned_at = models.DateTimeField(null=True, blank=True)
    suspended_at = models.DateTimeField(null=True, blank=True)

    objects = SovereignTenantQuerySet.as_manager()

    class Meta:
        ordering = ["-created_at"]
        # The public endpoint serves one document per name, so two tenants cannot share a DID or a domain.
        # The empty value (no DID yet, fallback tier) is not a name and may repeat.
        constraints = [
            models.UniqueConstraint(fields=["did"], condition=~Q(did=""), name="tenant_did_unique_when_set"),
            models.UniqueConstraint(
                fields=["did_domain"], condition=~Q(did_domain=""), name="tenant_did_domain_unique_when_set"
            ),
            # One organization, one tenant (SPEED-1592): two adds at once, or a backfill, can never write one group
            # id to two tenants. Unlinked tenants all carry "", so the empty value is left out.
            models.UniqueConstraint(
                fields=["keycloak_group_id"],
                condition=~Q(keycloak_group_id=""),
                name="unique_sovereign_tenant_keycloak_group_id",
            ),
        ]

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
    def did_portable(self):
        """Whether the DID survives the organization leaving the host (only a name it controls does)."""
        return self.did_tier == self.DID_TIER_OWN_DOMAIN

    @property
    def is_suspended(self):
        return self.provisioning_status == self.PROVISIONING_SUSPENDED

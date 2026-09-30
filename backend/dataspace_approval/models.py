import uuid

from django.db import models


class PublicationApprovalDecision(models.Model):
    """An immutable record of a tenant's binding decision on a publication.

    Authority is deliberately *not* stored on this row. It comes from holding
    the ``dataspace_manager`` realm role and being a member of the publishing
    tenant's Keycloak organization group at decision time (SPEED-474 /
    SPEED-1243). Identity and tenant are snapshotted rather than re-derived, so
    later changes to a person's roles, a tenant's group, or the publication
    itself can never rewrite a decision already taken.

    The publication link is ``SET_NULL`` rather than ``PROTECT`` on purpose. A
    ``DataspacePublication`` cascades from its ``DataProduct``, so ``PROTECT``
    here made every data-product delete fail once a single decision existed,
    leaving a product that could never be removed. Deleting the publication
    nulls the link and the snapshot fields below remain the authoritative
    record of what was decided.

    The link is a ``ForeignKey``, not a ``OneToOneField``, because a publication
    collects several decisions over its life: a team review, an organization
    review, and a new one after every request for changes (ADR §3, amended
    2026-09-29). Each decision carries the ``stage`` it belongs to; this PR
    writes organization-stage decisions only. Tying a decision to a metadata or
    policy version needs the draft/submit API and comes later.
    """

    class ActionType(models.TextChoices):
        DATASPACE_PUBLICATION_APPROVAL = (
            "dataspace_publication_approval",
            "Dataspace Publication Approval",
        )

    class Stage(models.TextChoices):
        TEAM = "team", "Team review"
        ORGANIZATION = "organization", "Organization review"

    class Decision(models.TextChoices):
        APPROVED = "approved", "Approved"
        # A rejection at review is not the same state as a live publication
        # withdrawn later; see DataspacePublication.Status.REJECTED.
        REJECTED = "rejected", "Rejected"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    publication = models.ForeignKey(
        "dataspace.DataspacePublication",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="approval_decisions",
        help_text="SET_NULL so deleting a data product keeps the decision record.",
    )
    action_type = models.CharField(
        max_length=50,
        choices=ActionType.choices,
        default=ActionType.DATASPACE_PUBLICATION_APPROVAL,
    )
    # The review stage that decided. Only ORGANIZATION is written here; TEAM
    # is reserved for the team-review stage that follows this PR (ADR §3).
    stage = models.CharField(
        max_length=20,
        choices=Stage.choices,
        default=Stage.ORGANIZATION,
    )
    decision = models.CharField(max_length=20, choices=Decision.choices)
    reason = models.TextField(
        blank=True,
        default="",
        help_text="Required when rejecting a publication; shown to the drafter.",
    )

    # Snapshot fields: the authoritative record of who decided, under which
    # tenant, and for which publication, captured once at decision time.
    publication_asset_id_snapshot = models.UUIDField(null=True, blank=True)
    publication_dataspace_id_snapshot = models.CharField(max_length=255, blank=True, default="")
    decided_by_keycloak_user_id = models.CharField(max_length=255)
    sovereign_tenant_id_snapshot = models.UUIDField()
    sovereign_tenant_org_name_snapshot = models.CharField(max_length=255, blank=True, default="")

    decided_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-decided_at"]

    def __str__(self):
        target = self.publication_id or self.publication_asset_id_snapshot or "deleted publication"
        return f"{target} -> {self.decision} by {self.decided_by_keycloak_user_id}"

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValueError("PublicationApprovalDecision entries are immutable and cannot be modified")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValueError("PublicationApprovalDecision entries cannot be deleted")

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
    2026-09-29). Each decision carries the ``stage`` it belongs to and the
    ``publication_revision`` it decided, because an approval applies to a
    specific version of the publication (ADR §5).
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
        # Sends the publication back to its drafter, who edits it and submits
        # it again as a new revision. Both stages write it (SPEED-1274,
        # SPEED-1285).
        CHANGES_REQUESTED = "changes_requested", "Changes requested"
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
    # The review stage that decided: the owning team's team_admin (TEAM) or the
    # tenant's dataspace_manager (ORGANIZATION), ADR §3.
    stage = models.CharField(
        max_length=20,
        choices=Stage.choices,
        default=Stage.ORGANIZATION,
    )
    decision = models.CharField(max_length=20, choices=Decision.choices)
    reason = models.TextField(
        blank=True,
        default="",
        help_text="Required when rejecting a publication or asking for changes; shown to the drafter.",
    )
    comment = models.TextField(
        blank=True,
        default="",
        help_text=(
            "Optional note from the team reviewer for the organization reviewer. It stays inside "
            "the organization and is never shown to the drafter or on the Adapter API."
        ),
    )
    publication_revision = models.PositiveIntegerField(
        default=0,
        help_text=(
            "The DataspacePublication.revision this decision was made on. 0 only on decisions "
            "recorded before revisions existed; every new decision stores the revision it decided."
        ),
    )

    # What was decided, captured once by ``decisions.record_decision``: the
    # revision, description, visibility, rules with their authors and the built
    # policy, so a later edit can never rewrite what a reviewer saw or approved
    # (ADR §5, SPEED-1285). The digest is the SHA-256 of its canonical JSON.
    publication_snapshot = models.JSONField(
        default=dict,
        blank=True,
        help_text=(
            "What this decision decided: revision, description, visibility, rules with authors and "
            "the built ODRL policy. Empty only on decisions recorded before snapshots existed."
        ),
    )
    publication_snapshot_digest = models.CharField(
        max_length=64,
        blank=True,
        default="",
        help_text="SHA-256 (hex) of the canonical JSON of publication_snapshot.",
    )
    added_rule_ids = models.JSONField(
        default=list,
        blank=True,
        help_text=(
            "Ids of the narrowing rules the organization reviewer added with this approval "
            "(ADR §5). Empty for every other decision."
        ),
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
        constraints = [
            # The team stage decides a given revision once: the conditional
            # update in the view already refuses a second decision, and this
            # guard makes two concurrent decisions impossible too (SPEED-1274
            # review).
            models.UniqueConstraint(
                fields=["publication", "stage", "publication_revision"],
                condition=models.Q(stage="team"),
                name="unique_team_decision_per_publication_revision",
            ),
        ]

    def __str__(self):
        target = self.publication_id or self.publication_asset_id_snapshot or "deleted publication"
        return f"{target} -> {self.decision} by {self.decided_by_keycloak_user_id}"

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValueError("PublicationApprovalDecision entries are immutable and cannot be modified")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValueError("PublicationApprovalDecision entries cannot be deleted")


# A tenant that never changed the setting has team review on (ADR 2026-09-24
# §3).
TEAM_REVIEW_ENABLED_BY_DEFAULT = True


class TenantTeamReviewSetting(models.Model):
    """Whether a tenant's submitted publications go through team review first.

    One row per tenant at most, and only once its organization admin has
    changed the setting: a tenant with no row has team review ON (ADR
    2026-09-24 §3). ``TEAM_REVIEW_ENABLED_BY_DEFAULT`` is the one place that
    default is written, and ``team_review.team_review_enabled`` is the one
    reader, so a tenant with and without a row always read the same way.
    Organization review is not a setting; it can never be switched off
    (ADR §4).

    The tenant is the ``SovereignTenant`` the caller's organization resolves
    to through ``keycloak_group_id``, never one named in a request. Every
    change is in the audit log, written with the change, and the log is the
    history; this row holds only the current value and who set it last.
    Refused attempts are audited too, but a refusal changes nothing, so one
    whose audit row cannot be written still stands and is logged as an error.
    """

    tenant = models.OneToOneField(
        "tenant_mgmt.SovereignTenant",
        on_delete=models.CASCADE,
        related_name="team_review_setting",
    )
    team_review_enabled = models.BooleanField(default=TEAM_REVIEW_ENABLED_BY_DEFAULT)
    updated_by_keycloak_user_id = models.CharField(
        max_length=255,
        help_text="Keycloak user id (sub) of the organization admin who last changed the setting.",
    )
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        state = "on" if self.team_review_enabled else "off"
        return f"{self.tenant_id}: team review {state}"

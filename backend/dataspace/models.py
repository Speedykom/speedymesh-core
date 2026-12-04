import uuid

from django.conf import settings
from django.db import models, transaction
from django.utils import timezone

from data_product.models import DataProduct

# A publication still occupies its product/dataspace pair while it is in one
# of these statuses: at most one such row may exist for a pair, enforced by
# the partial unique constraint in ``DataspacePublication.Meta``. The
# constraint and the drafting views read the same tuple (the views as
# ``DataspacePublication.OPEN_STATUSES``), so a status only has to be added
# here (SPEED-1267 review). Team review's two waiting statuses count as open
# too, otherwise the view and the index would disagree (SPEED-1274 review).
# The values are the ``Status`` members' values below.
OPEN_PUBLICATION_STATUSES = (
    "draft",
    "pending_team_review",
    "changes_requested",
    "pending_approval",
    "approved",
)


class StalePublicationError(Exception):
    """A full save of an approved publication from a copy older than the stored revision."""


class DataspacePublication(models.Model):
    class Status(models.TextChoices):
        # A draft is the drafter's private work: it is not part of the
        # tenant's catalogue yet and is only visible to the person drafting
        # it. Submitting moves it to team review when the tenant has that on,
        # and to organization review otherwise (SPEED-1267, SPEED-1274).
        DRAFT = "draft", "Draft"
        # Waiting for the owning team's team_admin (ADR 2026-09-24 §3). A team
        # review that asks for changes sends the publication to
        # changes_requested, which the drafter edits and submits again.
        PENDING_TEAM_REVIEW = "pending_team_review", "Pending Team Review"
        CHANGES_REQUESTED = "changes_requested", "Changes Requested"
        PENDING_APPROVAL = "pending_approval", "Pending Approval"
        APPROVED = "approved", "Approved"
        # Reserved for the rulebook check (ADR 2026-09-24 §3): the tenant
        # approved the publication, then the dataspace refused it with a
        # machine reason (``dataspace_refusal_reason``). Not the same as
        # rejected, which is a colleague's decision. Nothing reaches it until
        # the connector's check exists; see ``dataspace.rulebook`` (SPEED-1285).
        DATASPACE_REFUSED = "dataspace_refused", "Refused By The Dataspace"
        # A rejection at review is not the same state as a live publication
        # withdrawn later. Rejected means the tenant refused it; revoked means
        # an approved publication was withdrawn. See SPEED-1243.
        REJECTED = "rejected", "Rejected"
        REVOKED = "revoked", "Revoked"
        # The drafter took back a publication still inside the Prepare tier
        # (pending_team_review or changes_requested). It is kept on the record
        # with its team decisions but no longer occupies its product/dataspace
        # pair, so a new draft can start (SPEED-1274 review). Not the same as
        # rejected (a reviewer refused it) or revoked (a live one withdrawn).
        WITHDRAWN = "withdrawn", "Withdrawn"

    # The open set, named for callers that enter through the model (the
    # drafting views); the module tuple is the single source shared with the
    # partial unique constraint in ``Meta``.
    OPEN_STATUSES = OPEN_PUBLICATION_STATUSES

    class Visibility(models.TextChoices):
        LISTED = "listed", "Listed"
        UNLISTED = "unlisted", "Unlisted"

    class AgentAccess(models.TextChoices):
        ALLOWED = "allowed", "Allowed"
        DENIED = "denied", "Denied"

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
    description = models.TextField(
        blank=True,
        default="",
        help_text="Free-text description of the publication, owned by the drafter (SPEED-1267).",
    )
    revision = models.PositiveIntegerField(
        default=0,
        help_text=(
            "Submission version later decisions will point to. 0 while the row is a "
            "draft; the first submit makes it 1, and each submit after that increments "
            "it (SPEED-1267)."
        ),
    )
    rules = models.JSONField(
        default=list,
        blank=True,
        help_text=(
            "Structured policy rules authored on this publication. Each entry is "
            '{"id": "<stable rule id>", "type": "permission"|"prohibition"|"obligation"|"duty", '
            '"action": "<ODRL action>", "constraint": '
            '[{"leftOperand": ..., "operator": ..., "rightOperand": ...}], '
            '"authored_by": "<keycloak user id>"}. The rule id and authorship stay inside the '
            "organization and are stripped when policy_content is built (SPEED-1267)."
        ),
    )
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
    approved_at = models.DateTimeField(
        null=True,
        blank=True,
        help_text=(
            "When the organization approval made this publication live. The Adapter API serves it "
            "as the asset's modified / dct:issued / dct:modified, so later edits to the data "
            "product never move them (SPEED-1285)."
        ),
    )
    approved_metadata = models.JSONField(
        default=dict,
        blank=True,
        help_text=(
            "The data product's served metadata (title, description, version, keywords, theme and "
            "output-port data contract ids) as the organization approved it. The Adapter API serves "
            "and transfers from this copy, so later changes to the product are never served "
            "without review (SPEED-1285)."
        ),
    )
    dataspace_refusal_reason = models.TextField(
        blank=True,
        default="",
        help_text=(
            "The rulebook check's machine reason when the dataspace refused the publication "
            "(status dataspace_refused). Empty otherwise (SPEED-1285)."
        ),
    )
    sovereign_tenant = models.ForeignKey(
        "tenant_mgmt.SovereignTenant",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="publications",
        help_text="The sovereign tenant (independent DID/VC identity) this publication is attributed to, if any.",
    )
    # Withdrawal (SPEED-1286): a live publication a dataspace_manager revoked.
    # The three fields are written in the same transaction as the status move
    # and stay internal to the tenant; the Adapter API never serves them.
    # ``revoked_at`` is set exactly when the status becomes ``revoked``; the
    # terminal state can never be reached again, so they never change after.
    revoked_at = models.DateTimeField(
        null=True,
        blank=True,
        help_text="When a live publication was withdrawn by a dataspace_manager (SPEED-1286).",
    )
    revoked_by_keycloak_id = models.CharField(
        max_length=255,
        blank=True,
        default="",
        help_text=(
            "Keycloak user id (sub) of the dataspace_manager who withdrew this publication. "
            "Internal only: the publications view never returns it (SPEED-1286)."
        ),
    )
    revocation_reason = models.TextField(
        blank=True,
        default="",
        help_text="Why the publication was withdrawn. Shown to tenant members on the publications view (SPEED-1286).",
    )
    # Manual review (SPEED-1291): an internal handling choice of the tenant,
    # never served on the Adapter API. When on, a transfer of this publication
    # waits for a dataspace_manager's decision on the matching access request.
    # Writable by the drafter on a draft; switchable on a live publication by a
    # dataspace_manager of the tenant.
    manual_review_required = models.BooleanField(
        default=False,
        help_text=(
            "When on, no transfer of this publication starts until a dataspace_manager "
            "approves the matching access request (SPEED-1291). Never exposed outside "
            "SpeedyMesh."
        ),
    )
    agent_access = models.CharField(
        max_length=10,
        choices=AgentAccess.choices,
        default=AgentAccess.DENIED,
        help_text=(
            "Whether agents may reach the published asset (SPEED-1362). An additive ODRL "
            "constraint: the contract must allow agent access and this publication must not "
            "deny it. A publication without the term is denied."
        ),
    )
    policy_version = models.PositiveSmallIntegerField(
        default=2,
        help_text=(
            "The revision of the policy served under this publication's policy URN (SPEED-1362). "
            "Revision 1 is the legacy unversioned URN; revision 2 and later carry a ':v<n>' suffix. "
            "An existing URN is never mutated: a changed policy gets a new revision and the asset's "
            "policy_id moves to it."
        ),
    )
    policy_history = models.JSONField(
        default=dict,
        blank=True,
        help_text=(
            "Earlier ODRL policy documents, keyed by revision (SPEED-1362). Kept so an old policy "
            "URN stays resolvable after the served policy moves to a new revision. Internal only."
        ),
    )

    class Meta:
        db_table = "dataproduct_dataspacepublication"
        constraints = [
            # One open publication per product and dataspace, not only one
            # approved one: a concurrent create cannot slip a second draft
            # past the view's exists() check (SPEED-1267 review). The status
            # list comes from OPEN_PUBLICATION_STATUSES, the same tuple the
            # drafting views read, widened for team review's two waiting
            # statuses (SPEED-1274 review).
            models.UniqueConstraint(
                fields=["data_product", "dataspace_id"],
                condition=models.Q(status__in=OPEN_PUBLICATION_STATUSES),
                name="unique_open_publication_per_dataspace",
            )
        ]

    def __str__(self):
        return f"{self.data_product} -> {self.dataspace_id} ({self.status})"

    def save(self, *args, **kwargs):
        """Bump the policy revision when a live publication's served policy changes.

        An existing policy URN is never mutated (SPEED-1362 review). Changing
        ``agent_access`` or ``policy_content`` on an approved publication keeps
        the current document in ``policy_history`` under its old revision and
        moves the publication to the next revision, so the asset's ``policy_id``
        points at a new URN while the old one stays resolvable.

        The stored row is read under a row lock in the same transaction as the
        write, so two concurrent edits cannot both claim the same next revision
        with different documents (SPEED-1362 review). A full save of a copy
        loaded before the stored revision, whose policy fields differ from the
        stored row, raises ``StalePublicationError`` instead of writing.
        """
        update_fields = kwargs.get("update_fields")
        if self._state.adding or not (update_fields is None or {"agent_access", "policy_content"} & set(update_fields)):
            super().save(*args, **kwargs)
            return
        loaded_version = self.policy_version
        with transaction.atomic():
            previous = type(self).objects.select_for_update().filter(pk=self.pk).first()
            if (
                previous is not None
                and update_fields is None
                and previous.status == self.Status.APPROVED
                and loaded_version != previous.policy_version
                and (previous.agent_access, previous.policy_content) != (self.agent_access, self.policy_content)
            ):
                # A full save writes every column, so a copy loaded before the
                # last revision would overwrite the stored term, possibly with
                # `allowed` over a newer `denied`. Fail closed: reload and retry.
                raise StalePublicationError(
                    f"Publication {self.pk} changed to revision {previous.policy_version} after it was loaded."
                )
            if previous is not None:
                # The revision belongs to the stored row, never to this instance:
                # a full save() from a stale copy must not write an old
                # revision or history back (SPEED-1362 review).
                self.policy_version = previous.policy_version
                self.policy_history = dict(previous.policy_history or {})
            if previous is not None and previous.status == self.Status.APPROVED:
                if (previous.agent_access, previous.policy_content) != (self.agent_access, self.policy_content):
                    from utils.policy_signing import build_odrl_policy

                    history = dict(previous.policy_history or {})
                    history[str(previous.policy_version)] = build_odrl_policy(previous)
                    self.policy_history = history
                    self.policy_version = previous.policy_version + 1
                    if update_fields is not None:
                        kwargs["update_fields"] = list(
                            dict.fromkeys([*update_fields, "policy_history", "policy_version"])
                        )
            super().save(*args, **kwargs)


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

    class ErrorCode(models.TextChoices):
        """Every ``error_code`` a FAILED or TERMINATED transfer can carry.

        The screens map each code to their own translated sentence, so this
        is the agreed list (SPEED-1467): the worker raises these members, never
        a bare string. The label is the plain English meaning. Not set as the
        field's ``choices``, so adding a code needs no migration; a new code
        needs a translation on the screens too.
        """

        ASSET_NOT_PUBLISHED = "ASSET_NOT_PUBLISHED", "The publication is no longer published."
        ASSET_REVOKED = "ASSET_REVOKED", "The publication was revoked before the data was sent."
        CONNECTOR_SWITCHED_OFF = (
            "CONNECTOR_SWITCHED_OFF",
            "The platform operator switched the connector off before the data was sent.",
        )
        CONVERSION_FAILED = "CONVERSION_FAILED", "The data could not be converted to the requested format."
        DATA_NOT_FOUND = "DATA_NOT_FOUND", "The data could not be read."
        INTERNAL_ERROR = "INTERNAL_ERROR", "The transfer could not be completed."
        MULTIPLE_DATA_FILES = "MULTIPLE_DATA_FILES", "The data product has more than one data file."
        PAYLOAD_TOO_LARGE = "PAYLOAD_TOO_LARGE", "The data is larger than the transfer limit."
        PSEUDONYMIZATION_UNSUPPORTED = (
            "PSEUDONYMIZATION_UNSUPPORTED",
            "The transfer asks for pseudonymization, which is not applied. Nothing was sent.",
        )
        TARGET_NOT_ALLOWED = "TARGET_NOT_ALLOWED", "The target is not allowed, or no credential is available for it."
        TARGET_REJECTED = "TARGET_REJECTED", "The target refused the data."
        TARGET_UNREACHABLE = "TARGET_UNREACHABLE", "The target could not be reached."
        TERMINATED = "TERMINATED", "The transfer was cancelled before it finished."
        WORKER_INTERRUPTED = "WORKER_INTERRUPTED", "The transfer was interrupted before it finished."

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
    # The connector that requested the transfer. The Idempotency-Key is unique
    # per connector, never globally: connector B reusing connector A's key must
    # not receive A's transfer (SPEED-1265).
    connector_client_id = models.CharField(max_length=255, blank=True, default="", db_index=True)
    idempotency_key = models.UUIDField(null=True, blank=True)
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
        constraints = [
            models.UniqueConstraint(
                fields=["connector_client_id", "idempotency_key"],
                condition=models.Q(idempotency_key__isnull=False),
                name="uniq_transfer_connector_idempotency_key",
            ),
        ]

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

    @classmethod
    def claim_requested(cls, pk):
        """Move one REQUESTED transfer to PROVISIONING unless another worker already did.

        The state check and the write are one conditional UPDATE, so of any number of workers racing for the
        same row exactly one gets True. The move is the allowed REQUESTED -> PROVISIONING transition.
        """
        assert cls.State.PROVISIONING in cls._ALLOWED_TRANSITIONS[cls.State.REQUESTED]
        claimed = cls.objects.filter(pk=pk, state=cls.State.REQUESTED).update(
            state=cls.State.PROVISIONING, updated_at=timezone.now()
        )
        return claimed == 1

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

    def mark_terminated(self, reason, when, code=ErrorCode.TERMINATED):
        self.error_code = code
        self.error_reason = reason
        self.error_occurred_at = when
        self._transition(
            self.State.TERMINATED,
            update_fields=["error_code", "error_reason", "error_occurred_at"],
        )


class DataspaceConnector(models.Model):
    """A dataspace connector and the tenants whose catalogue it serves (SPEED-1288).

    The Adapter API serves a connector only the assets of the tenants mapped
    here; a connector with no mapping serves nothing (ADR 2026-09-24 §7: the
    catalogue is per viewer). The platform host maintains this mapping, like
    the env allow-list — which stays a separate, coarser guard: the allow-list
    says which connectors are trusted at all, this model says which tenants
    each of them serves. Both are host configuration, never a tenant's own
    choice. Every change is audited because removing a mapping withholds a
    tenant's catalogue.

    Unmapping a tenant is deliberately not retroactive: the connector keeps
    reading the state of the transfers it already started for that tenant
    (``GET /transfers/{id}``, and the idempotent replay of ``POST /transfers``)
    because the transfer record is its own and carries state, not content; it
    cannot start a new transfer for that tenant (the same call as a revoke).
    As after a revoke, an accepted transfer that has not started sending yet
    is stopped by the transfer worker (``TERMINATED``, ``ASSET_NOT_PUBLISHED``).

    Switching a connector off (SPEED-1834) is the host's one action against a
    compromised or misbehaving connector of its own, never a way to block a
    tenant's sharing choice (SPEED-1849). It takes effect on the connector's
    next call, with no redeploy: every call is refused with 403, reading the
    state of its own transfers included, and an accepted transfer that has not
    started sending is stopped (``TERMINATED``, ``CONNECTOR_SWITCHED_OFF``).
    The mapping is kept, so switching it back on restores exactly what it
    served. Both switches are audited with the actor and the reason, and the
    tenants it serves are told.
    """

    client_id = models.CharField(
        max_length=255,
        unique=True,
        help_text="Keycloak client ID of the connector (the client-credentials caller on the Adapter API).",
    )
    tenants = models.ManyToManyField(
        "tenant_mgmt.SovereignTenant",
        related_name="dataspace_connectors",
        blank=True,
        help_text="Sovereign tenants whose assets this connector serves.",
    )
    enabled = models.BooleanField(
        default=True,
        help_text="Untick to switch the connector off: its next call is refused, with no redeploy (SPEED-1834).",
    )
    switched_off_reason = models.TextField(
        blank=True,
        default="",
        help_text="Why the connector was switched off. Required to switch it off; the tenants it serves read it.",
    )
    switched_off_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    SWITCH_FIELDS = ["enabled", "switched_off_reason", "switched_off_at", "updated_at"]

    def __str__(self):
        return f"DataspaceConnector({self.client_id})"

    def mark_switched_off(self, reason: str) -> None:
        """Set the switched-off state in memory; ValueError without a reason. Saving is the caller's."""
        reason = (reason or "").strip()
        if not reason:
            raise ValueError("A reason is required to switch a connector off.")
        self.enabled = False
        self.switched_off_reason = reason
        self.switched_off_at = timezone.now()

    def mark_switched_on(self) -> None:
        """Set the switched-on state in memory. The last reason goes; the audit keeps it."""
        self.enabled = True
        self.switched_off_reason = ""
        self.switched_off_at = None


class DataspaceOutgoingRequest(models.Model):
    """A tenant's request for an outside participant's data offer (SPEED-1294).

    The sending side of an exchange: a dataspace_user drafts it, a
    dataspace_manager sends it and accepts the resulting agreement, and the
    tenant's connector carries it out. The received data ends at the
    connector's sink; nothing received is stored in the tenant's SpeedyMesh
    storage, only the receipt (ADR 2026-09-24 §8). SPEED-1291 is the
    counterpart queue on the receiving side.
    """

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        SENT = "sent", "Sent"
        CLAIMED = "claimed", "Claimed by the connector"
        NEGOTIATING = "negotiating", "Negotiating"
        AGREEMENT_PENDING = "agreement_pending", "Agreement pending"
        ACCEPTED = "accepted", "Agreement accepted"
        TRANSFERRING = "transferring", "Transferring"
        RECEIVED = "received", "Received"
        # Ends other than a receipt.
        DECLINED = "declined", "Declined by the outside engine"
        REFUSED = "refused", "Agreement refused"
        EXPIRED = "expired", "Expired"
        FAILED = "failed", "Failed"
        CANCELLED = "cancelled", "Cancelled"

    # Where a request can no longer move.
    END_STATES = frozenset(
        {Status.RECEIVED, Status.DECLINED, Status.REFUSED, Status.EXPIRED, Status.FAILED, Status.CANCELLED}
    )

    # Allowed moves. Every move is a conditional update (`move`), so a wrong
    # status or a concurrent change is refused instead of overwritten.
    ALLOWED_MOVES = {
        Status.DRAFT: {Status.SENT},
        Status.SENT: {Status.CLAIMED, Status.CANCELLED, Status.FAILED},
        Status.CLAIMED: {Status.NEGOTIATING, Status.CANCELLED, Status.FAILED},
        Status.NEGOTIATING: {Status.AGREEMENT_PENDING, Status.DECLINED, Status.CANCELLED, Status.FAILED},
        Status.AGREEMENT_PENDING: {Status.ACCEPTED, Status.REFUSED, Status.EXPIRED, Status.CANCELLED, Status.FAILED},
        Status.ACCEPTED: {Status.TRANSFERRING, Status.CANCELLED, Status.FAILED},
        Status.TRANSFERRING: {Status.RECEIVED, Status.CANCELLED, Status.FAILED},
    }

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    # The request, as drafted.
    sovereign_tenant = models.ForeignKey(
        "tenant_mgmt.SovereignTenant", on_delete=models.PROTECT, related_name="outgoing_requests"
    )
    team_id = models.CharField(max_length=255, help_text="Keycloak group id of the team the request is drafted for.")
    drafted_by_keycloak_id = models.CharField(max_length=255)
    sent_by_keycloak_id = models.CharField(max_length=255, blank=True, default="")
    publisher_did = models.CharField(max_length=512)
    asset_id = models.CharField(max_length=512, help_text="The outside asset, as given (a URN or a UUID).")
    purpose = models.CharField(max_length=500)
    note = models.TextField(blank=True, default="")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT, db_index=True)

    # Reported by the connector.
    connector_client_id = models.CharField(max_length=255, blank=True, default="", db_index=True)
    negotiation_id = models.CharField(max_length=255, blank=True, default="")
    agreement_id = models.CharField(max_length=255, blank=True, default="")
    decision_record = models.JSONField(
        null=True, blank=True, help_text="What the policy engine evaluated (SPEED-1291 shape)."
    )
    policy_snapshot = models.JSONField(null=True, blank=True, help_text="The outside policy as negotiated.")
    agreement_reported_at = models.DateTimeField(null=True, blank=True)
    transfer_id = models.CharField(max_length=255, blank=True, default="")

    # The manager's decisions.
    accepted_by_keycloak_id = models.CharField(max_length=255, blank=True, default="")
    accepted_at = models.DateTimeField(null=True, blank=True)
    refusal_reason = models.TextField(blank=True, default="")

    # The receipt. `sink_ref` is an opaque reference from the connector, never a URL with credentials.
    sha256 = models.CharField(max_length=64, blank=True, default="")
    bytes = models.BigIntegerField(null=True, blank=True)
    format = models.CharField(max_length=100, blank=True, default="")
    sink_ref = models.CharField(max_length=255, blank=True, default="")
    received_at = models.DateTimeField(null=True, blank=True)

    # Failure.
    error_code = models.CharField(max_length=100, blank=True, default="")
    error_reason = models.TextField(blank=True, default="")

    created_at = models.DateTimeField(auto_now_add=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "dataproduct_dataspaceoutgoingrequest"
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["sovereign_tenant", "-created_at"], name="outreq_tenant_created")]

    def __str__(self):
        return f"DataspaceOutgoingRequest({self.id}, {self.status})"

    @classmethod
    def move(cls, pk, from_statuses, to_status, *, only_if=None, **fields):
        """Move one request to `to_status` if it is still in one of `from_statuses`.

        The check and the write are one conditional UPDATE, so of two callers racing for the same request
        exactly one succeeds. Returns True when this call made the move. A move the state machine does not
        allow is a programming error and raises.

        `only_if` is an extra condition (a Q) the row must still meet when the UPDATE runs. A pass that looked
        at the request earlier uses it to say "and it is still overdue", so a report that arrived in between,
        even one that keeps the request in the same status, is left alone.
        """
        from_statuses = set(from_statuses)
        for current in from_statuses:
            if to_status not in cls.ALLOWED_MOVES.get(current, set()):
                raise ValueError(f"Illegal outgoing request move {current} -> {to_status}")
        queryset = cls.objects.filter(pk=pk, status__in=from_statuses)
        if only_if is not None:
            queryset = queryset.filter(only_if)
        moved = queryset.update(status=to_status, updated_at=timezone.now(), **fields)
        return moved == 1

    @classmethod
    def touch(cls, pk, statuses, *, only_if=None, **fields):
        """Record a report that leaves the request in the same status, so the silence clock restarts.

        A connector that keeps reporting on a long negotiation or transfer must not be failed for silence
        (SPEED-1294 expiry). Like `move`, the check and the write are one conditional UPDATE: a request that
        ended, or moved on, since it was looked up is left alone. Returns True when this call touched it.
        """
        queryset = cls.objects.filter(pk=pk, status__in=set(statuses))
        if only_if is not None:
            queryset = queryset.filter(only_if)
        return queryset.update(updated_at=timezone.now(), **fields) == 1


class DataspaceAccessRequest(models.Model):
    """A received access request in a tenant's queue (SPEED-1291).

    Created from the connector's ``NEGOTIATION_*`` events about a live (or just
    revoked) publication of a tenant the sending connector serves. The policy
    engine's automatic outcome is recorded alongside the human review the
    publication's ``manual_review_required`` flag asks for, so an automatic
    outcome is never unexplained: ``decision_record`` keeps what the engine
    checked, which clauses passed or failed, and against which credential.

    Identity fields are copied from the event at arrival and never rewritten:
    what the requester showed then is what the reviewer judges.
    """

    class EngineOutcome(models.TextChoices):
        PENDING = "pending", "Pending"
        AGREED = "agreed", "Agreed"
        DECLINED = "declined", "Declined"

    class ReviewStatus(models.TextChoices):
        NOT_REQUIRED = "not_required", "Not Required"
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        DECLINED = "declined", "Declined"

    publication = models.ForeignKey(
        DataspacePublication,
        on_delete=models.PROTECT,
        related_name="access_requests",
        help_text="The publication the request targets. PROTECT: the record outlives an unpublish.",
    )
    sovereign_tenant = models.ForeignKey(
        "tenant_mgmt.SovereignTenant",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="dataspace_access_requests",
        help_text="Copied from the publication when the request arrived; scopes the queue to the tenant.",
    )
    connector_client_id = models.CharField(
        max_length=255,
        db_index=True,
        help_text="The sending connector. Internal: never returned on the screen-facing API.",
    )
    requester_did = models.CharField(max_length=512, help_text="The event's actor_did.")
    requester_org = models.CharField(
        max_length=255, blank=True, default="", help_text="payload.consumer_org, optional."
    )
    negotiation_id = models.CharField(
        max_length=255, blank=True, default="", help_text="payload.negotiation_id, optional."
    )
    purpose = models.TextField(blank=True, default="", help_text="payload.purpose.")
    consumer_credentials = models.JSONField(
        default=list,
        blank=True,
        help_text="payload.consumer_credentials: references to the credentials the requester showed.",
    )
    requested_at = models.DateTimeField(help_text="occurred_at of the first event about this request.")

    # The policy engine's automatic decision (SPEED-1291).
    engine_outcome = models.CharField(
        max_length=20,
        choices=EngineOutcome.choices,
        default=EngineOutcome.PENDING,
    )
    engine_decided_at = models.DateTimeField(null=True, blank=True)
    engine_reason = models.TextField(blank=True, default="", help_text="From NEGOTIATION_DECLINED's payload.reason.")
    agreement_id = models.CharField(max_length=255, blank=True, default="", help_text="From NEGOTIATION_AGREED.")
    decision_record = models.JSONField(
        null=True,
        blank=True,
        help_text=(
            "The engine's decision snapshot (payload.decision_record): what it checked, "
            "which clauses passed or failed, against which credential. References only."
        ),
    )

    # The human review the publication's flag asked for on arrival.
    review_required = models.BooleanField(
        default=False, help_text="The publication's manual_review_required flag when this request arrived."
    )
    review_status = models.CharField(
        max_length=20,
        choices=ReviewStatus.choices,
        default=ReviewStatus.NOT_REQUIRED,
    )
    reviewed_by_keycloak_id = models.CharField(max_length=255, blank=True, default="")
    reviewed_at = models.DateTimeField(null=True, blank=True)
    review_reason = models.TextField(blank=True, default="")

    source_event_ids = models.JSONField(
        default=list,
        blank=True,
        help_text="The audit event ids this request was fed from, for traceability.",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-requested_at", "-id"]
        constraints = [
            # One request per (connector, negotiation) when the event carried a
            # negotiation id: a replayed NEGOTIATION_REQUESTED with a fresh
            # event id must not open a second request (SPEED-1291).
            models.UniqueConstraint(
                fields=["connector_client_id", "negotiation_id"],
                condition=~models.Q(negotiation_id=""),
                name="uniq_access_request_connector_negotiation",
            ),
        ]

    def __str__(self):
        return f"DataspaceAccessRequest({self.pk}, {self.engine_outcome}/{self.review_status})"

from collections.abc import Mapping
from urllib.parse import urlsplit

from django.db.models import Prefetch
from rest_framework import serializers

from dataspace.models import DataspaceAccessRequest, DataspacePublication, DataspaceTransfer
from dataspace.policy_rules import (
    ACTIONS,
    LEFT_OPERANDS,
    NARROWING_OBLIGATION_ACTIONS,
    OBLIGATION,
    OPERATORS,
    PERMISSION,
    RULE_TYPE_CHOICES,
    normalize_rule_type,
)
from users.display_names import display_names

from .dataspaces import is_known_dataspace
from .models import PublicationApprovalDecision

# Serializer context key for the display name of each user id the review rows
# show, loaded in one query per response by ``display_names_context``.
_DISPLAY_NAMES_CONTEXT = "display_names"

_DISPLAY_NAME_HELP = (
    "{who}'s name, for showing only, or null when they are not in the user directory "
    "(not synced yet, or removed). Self-checks compare `{id_field}`, never this (ADR §4)."
)


def display_names_context(publications):
    """Serializer context naming the drafter and every reviewer on ``publications``.

    Reads the decisions ``with_review_decisions`` prefetched, so a list costs
    one query for the names, however many rows.
    """
    user_ids = set()
    for publication in publications:
        user_ids.add(publication.published_by_keycloak_id)
        for decision in getattr(publication, _REVIEW_DECISIONS_ATTR, None) or ():
            user_ids.add(decision.decided_by_keycloak_user_id)
    return {_DISPLAY_NAMES_CONTEXT: display_names(user_ids)}


def _display_name(context, user_id):
    """``user_id``'s display name from the context, or looked up on its own.

    Lists pass ``display_names_context``; a single publication, such as a
    decide answer, falls back to one lookup.
    """
    names = context.get(_DISPLAY_NAMES_CONTEXT)
    if names is None:
        names = display_names([user_id])
    return names.get(user_id)


class _DataProductSummarySerializer(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()


class _SovereignTenantSummarySerializer(serializers.Serializer):
    id = serializers.UUIDField()
    org_name = serializers.CharField()


class _TeamDecisionSerializer(serializers.ModelSerializer):
    """What the organization reviewer sees of the team stage: who, when, and the
    comment the team reviewer left for them. The comment is for the organization
    reviewer only, so this serializer is used on the organization side alone
    (SPEED-1274)."""

    decided_by_display_name = serializers.SerializerMethodField(
        help_text=_DISPLAY_NAME_HELP.format(who="The team reviewer", id_field="decided_by_keycloak_user_id")
    )

    class Meta:
        model = PublicationApprovalDecision
        fields = ["decided_by_keycloak_user_id", "decided_by_display_name", "decided_at", "comment"]
        read_only_fields = fields

    def get_decided_by_display_name(self, decision):
        return _display_name(self.context, decision.decided_by_keycloak_user_id)


# Attribute the review queries prefetch every decision into, newest first, so
# a page of rows costs one extra query rather than one per row. The queues and
# the histories read decisions through the same two functions below, so the
# rule for which decision a row shows cannot drift between them.
_REVIEW_DECISIONS_ATTR = "review_decisions"


def with_review_decisions(queryset):
    """Prefetch each publication's decisions at every stage, newest first."""
    return queryset.prefetch_related(
        Prefetch(
            "approval_decisions",
            queryset=PublicationApprovalDecision.objects.order_by("-decided_at"),
            to_attr=_REVIEW_DECISIONS_ATTR,
        )
    )


def latest_decision_at_stage(publication, stage, *, revision=None):
    """The newest decision at ``stage``, on ``revision`` when one is given."""
    decisions = getattr(publication, _REVIEW_DECISIONS_ATTR, None)
    if decisions is None:
        decisions = publication.approval_decisions.order_by("-decided_at")
    for decision in decisions:
        if decision.stage == stage and (revision is None or decision.publication_revision == revision):
            return decision
    return None


def latest_team_decision(publication):
    """The latest team-stage decision on the publication's *current* revision.

    An approval applies to a specific version (ADR §5), so a team decision taken
    on an earlier revision says nothing about this one.
    """
    return latest_decision_at_stage(publication, PublicationApprovalDecision.Stage.TEAM, revision=publication.revision)


class PendingPublicationSerializer(serializers.ModelSerializer):
    """A publication waiting for organization review, as the dataspace_manager sees it.

    Carries the ``revision`` the reviewer sends back with their decision, and
    the rules with their ids and authors, so the reviewer can tell the
    drafter's rules from any they add (ADR 2026-09-24 §5, SPEED-1285).
    """

    data_product = _DataProductSummarySerializer(read_only=True)
    sovereign_tenant = _SovereignTenantSummarySerializer(read_only=True)
    drafted_by_keycloak_user_id = serializers.CharField(
        source="published_by_keycloak_id",
        read_only=True,
        help_text="The drafter's user id, blank for a publication made before drafting recorded it.",
    )
    drafted_by_display_name = serializers.SerializerMethodField(
        help_text=_DISPLAY_NAME_HELP.format(who="The drafter", id_field="drafted_by_keycloak_user_id")
    )
    team_decision = serializers.SerializerMethodField(
        help_text=(
            "The team reviewer's decision on this revision (who, when and the comment left for "
            "the organization reviewer), or null when team review did not take part."
        )
    )

    class Meta:
        model = DataspacePublication
        fields = [
            "id",
            "data_product",
            "dataspace_id",
            "asset_id",
            "visibility",
            "status",
            "description",
            "revision",
            "rules",
            "published_at",
            "manual_review_required",
            "agent_access",
            "sovereign_tenant",
            "policy_template_ref",
            "drafted_by_keycloak_user_id",
            "drafted_by_display_name",
            "team_decision",
        ]
        read_only_fields = fields

    def get_drafted_by_display_name(self, publication):
        return _display_name(self.context, publication.published_by_keycloak_id)

    def get_team_decision(self, publication):
        decision = latest_team_decision(publication)
        return _TeamDecisionSerializer(decision, context=self.context).data if decision is not None else None


class DecidedPublicationSerializer(PendingPublicationSerializer):
    """The publication as the organization decision left it, for the decide response.

    The pending row plus what the decision set: ``approved_at`` when the
    approval made it live (the time the Adapter API serves), and the rulebook's
    ``dataspace_refusal_reason`` when the dataspace refused it (SPEED-1285
    review).
    """

    class Meta(PendingPublicationSerializer.Meta):
        fields = [*PendingPublicationSerializer.Meta.fields, "approved_at", "dataspace_refusal_reason"]
        read_only_fields = fields


class PublicationApprovalDecisionSerializer(serializers.ModelSerializer):
    class Meta:
        model = PublicationApprovalDecision
        fields = [
            "id",
            "publication",
            "publication_asset_id_snapshot",
            "publication_dataspace_id_snapshot",
            "action_type",
            "stage",
            "decision",
            "reason",
            "comment",
            "publication_revision",
            "publication_snapshot",
            "publication_snapshot_digest",
            "added_rule_ids",
            "decided_by_keycloak_user_id",
            "sovereign_tenant_id_snapshot",
            "sovereign_tenant_org_name_snapshot",
            "decided_at",
        ]
        read_only_fields = fields


def latest_organization_approval(publication):
    """The organization-stage decision that made the publication live, or None.

    The live list shows when the publication went live (SPEED-1286). Since
    SPEED-1285 that is the publication's own ``approved_at``; this decision's
    ``decided_at`` is the fallback for a publication approved before the field
    existed.
    """
    approvals = [
        decision
        for decision in publication.approval_decisions.all()
        if decision.stage == PublicationApprovalDecision.Stage.ORGANIZATION
        and decision.decision == PublicationApprovalDecision.Decision.APPROVED
    ]
    if not approvals:
        return None
    return max(approvals, key=lambda decision: decision.decided_at)


class LivePublicationSerializer(serializers.ModelSerializer):
    """A live publication as the tenant's dataspace_manager sees it when
    choosing one to withdraw (SPEED-1286).

    Carries the revocation context a republisher needs — when it went live and
    which rules (with their stable ids and authors) govern it — but no
    reviewer identity: who approved it stays inside the decision records.
    """

    data_product = _DataProductSummarySerializer(read_only=True)
    approved_at = serializers.SerializerMethodField(
        help_text=(
            "When the publication went live: its approved_at, the same time the Adapter API serves, or for an "
            "older row the organization approval's time. Null when neither is recorded."
        )
    )

    class Meta:
        model = DataspacePublication
        fields = [
            "id",
            "asset_id",
            "data_product",
            "dataspace_id",
            "visibility",
            "revision",
            "approved_at",
            "description",
            "agent_access",
            "rules",
            "manual_review_required",
        ]
        read_only_fields = fields

    def get_approved_at(self, publication):
        # The time connectors are served (SPEED-1285 review), so the screen and
        # the Adapter API never disagree.
        if publication.approved_at is not None:
            return serializers.DateTimeField().to_representation(publication.approved_at)
        decision = latest_organization_approval(publication)
        return serializers.DateTimeField().to_representation(decision.decided_at) if decision is not None else None


class RevokeRequestSerializer(serializers.Serializer):
    """A ``dataspace_manager``'s request to withdraw a live publication.

    The body carries a reason only, under the same rule as reject: a
    withdrawal must come with a written reason the tenant can see
    (ADR 2026-09-24 §3, SPEED-1286).
    """

    reason = serializers.CharField(required=False, allow_blank=True, default="")

    def validate(self, attrs):
        if not (attrs.get("reason") or "").strip():
            raise serializers.ValidationError({"reason": "A reason is required when revoking a publication."})
        return attrs


# The only roles this endpoint may hand out: the two additive roles the
# dataspace layer is built on (ADR 2026-09-24). Anything else — in
# particular organization_admin or a platform role — is refused, so the
# endpoint can widen nobody's authority beyond the dataspace.
DATASPACE_ROLE_CHOICES = ("dataspace_manager", "dataspace_user")

ROLE_ACTIONS = ("grant", "revoke")

# The one role a team admin hands out, to the members of their own team (SPEED-1439).
TEAM_ADMIN_ROLE_CHOICES = ("dataspace_user",)


class DataspaceRoleGrantSerializer(serializers.Serializer):
    """A request to give or take back one tenant's dataspace roles.

    Kept deliberately narrow: one organization, one member, one of the two
    dataspace roles, one verb. ``action`` mirrors ``decision`` on the approval
    endpoint so a grant and a revoke travel the same route and are audited the
    same way.
    """

    organization_id = serializers.CharField()
    user_id = serializers.UUIDField()
    role = serializers.ChoiceField(choices=DATASPACE_ROLE_CHOICES)
    action = serializers.ChoiceField(choices=ROLE_ACTIONS)


class TeamReviewSettingUpdateSerializer(serializers.Serializer):
    """The one value the tenant's organization admin may change.

    The tenant is never part of the body: it is the caller's own
    organization, resolved from their token.
    """

    team_review_enabled = serializers.BooleanField()


# Both review stages have the same three outcomes (ADR 2026-09-24 §3).
REVIEW_DECISIONS = ("approved", "changes_requested", "rejected")


def _require_reason_unless_approved(attrs):
    """A request for changes or a rejection carries a written reason for the drafter.

    An approval may be silent. The same rule and message at both stages
    (ADR 2026-09-24 §3).
    """
    if attrs["decision"] != "approved" and not (attrs.get("reason") or "").strip():
        raise serializers.ValidationError(
            {"reason": "A reason is required when asking for changes or rejecting a publication."}
        )


class TeamReviewDecisionRequestSerializer(serializers.Serializer):
    """A team reviewer's decision: ``decision``, a ``reason``, an optional ``comment`` and the ``revision``.

    The team reviewer reviews; they do not write policy (ADR 2026-09-24 §3). To
    change a rule they ask for changes and the drafter edits it. So the body
    carries no rule or metadata field, and a body that does is refused with a
    400 rather than having those fields silently ignored.

    ``reason`` is shown to the drafter and is required when asking for changes
    or rejecting. ``comment`` is for the organization reviewer only.
    ``revision`` is the revision the reviewer looked at; the decision only
    applies to that one, as at the organization stage (SPEED-1476).
    """

    decision = serializers.ChoiceField(choices=REVIEW_DECISIONS)
    reason = serializers.CharField(required=False, allow_blank=True, default="")
    comment = serializers.CharField(required=False, allow_blank=True, default="")
    revision = serializers.IntegerField(
        min_value=0,
        help_text="The publication revision the reviewer looked at. A different current revision answers 409.",
    )

    def validate(self, attrs):
        unexpected = sorted(set(self.initial_data) - set(self.fields))
        if unexpected:
            raise serializers.ValidationError(
                {
                    field: (
                        "A team review carries only a decision, a reason, a comment and the revision; "
                        "it cannot change the publication."
                    )
                    for field in unexpected
                }
            )
        _require_reason_unless_approved(attrs)
        return attrs


class _StrictSerializer(serializers.Serializer):
    """Refuses any key the serializer does not declare.

    DRF ignores unknown input keys by default. A rule's body is built into
    the ODRL document served outside the organization, so an undeclared key
    must answer 400 rather than silently ride along on the wire. A subclass
    can say why the key is refused with ``unknown_field_message``.
    """

    unknown_field_message = "Unknown field."

    def to_internal_value(self, data):
        if isinstance(data, Mapping):
            unknown = sorted(set(data) - set(self.fields))
            if unknown:
                raise serializers.ValidationError({key: [self.unknown_field_message] for key in unknown})
        return super().to_internal_value(data)


class PublicationConstraintSerializer(_StrictSerializer):
    """One ODRL constraint, as in the Adapter API contract §3.3.

    The left operand and operator vocabularies are closed, like the actions:
    an undeclared one must answer 400 rather than reach a signed policy.
    """

    leftOperand = serializers.ChoiceField(choices=LEFT_OPERANDS)
    operator = serializers.ChoiceField(choices=OPERATORS)
    rightOperand = serializers.JSONField()


class _UniqueRuleIdsListSerializer(serializers.ListSerializer):
    """Refuses two rules carrying the same client-supplied id.

    A rule id is its stable internal identity: the publish wizard sends one so
    a later edit (or a second author) can hold on to the rule. Two rules
    sharing one id in a single request would make that identity ambiguous, so
    they answer 400 rather than being stored (SPEED-1267 review).
    """

    def validate(self, attrs):
        rule_ids = [rule["id"] for rule in attrs if rule.get("id")]
        if len(rule_ids) != len(set(rule_ids)):
            raise serializers.ValidationError("Rule ids must be unique within one request.")
        return attrs


class PublicationRuleSerializer(_StrictSerializer):
    """One structured policy rule.

    ``type`` places the rule in the ODRL document's permission, prohibition
    or obligation array; ``action`` is the ODRL action and ``constraint`` the
    optional list of ODRL constraints (Adapter API contract §3.3). The
    server builds the wire rule as ``{"target": …, "action": …, "constraint": […]}}``.

    ``id`` is the rule's stable internal identity (the publish wizard sends
    one); the server stores it and keeps it off the wire. ``authored_by`` is
    deliberately not a field: the server always takes the author from the
    signed-in person, so a client cannot attribute a rule to someone else
    (SPEED-1267).
    """

    class Meta:
        # DRF reads the list serializer off the child's Meta; this is where
        # the one-request duplicate-id guard hooks in.
        list_serializer_class = _UniqueRuleIdsListSerializer

    id = serializers.CharField(required=False, allow_blank=False, max_length=64)
    type = serializers.ChoiceField(choices=RULE_TYPE_CHOICES)
    action = serializers.ChoiceField(choices=ACTIONS)
    constraint = PublicationConstraintSerializer(many=True, required=False, default=list)

    def validate(self, attrs):
        attrs["type"] = normalize_rule_type(attrs["type"])
        return attrs


# What a narrowing rule may be: ODRL adds permissions up, so a second
# permission would widen use. A tighter constraint is written as a prohibition
# with a constraint (ADR 2026-09-24 §5).
_NARROWING_RULE_TYPES_MESSAGE = (
    "The organization reviewer can only add rules that narrow use: a prohibition or an obligation "
    "(duty). A permission would widen use; write a tighter constraint as a prohibition with a constraint."
)


class NarrowingRuleSerializer(_StrictSerializer):
    """One rule the organization reviewer adds when approving.

    The drafter's rule shape and vocabulary (``PublicationRuleSerializer``),
    restricted to the rule types that only narrow use: ``prohibition`` and
    ``obligation`` (``duty`` is accepted as an alias). A ``permission`` is
    refused with a 400, and so is an obligation whose action would compel use
    rather than narrow it: an obligation's action must be one of
    ``NARROWING_OBLIGATION_ACTIONS``. The rule has no ``id`` and no ``authored_by``: the
    server gives it a new id and the reviewer as author, so an added rule can
    never name, and so edit, one of the drafter's rules (ADR §5, SPEED-1285).
    """

    unknown_field_message = (
        "An added rule carries only type, action and constraint. It gets a new id and the reviewer "
        "as its author, and cannot edit an existing rule."
    )

    type = serializers.ChoiceField(choices=RULE_TYPE_CHOICES)
    action = serializers.ChoiceField(choices=ACTIONS)
    constraint = PublicationConstraintSerializer(many=True, required=False, default=list)

    def validate_type(self, value):
        normalized = normalize_rule_type(value)
        if normalized == PERMISSION:
            raise serializers.ValidationError(_NARROWING_RULE_TYPES_MESSAGE)
        return normalized

    def validate(self, attrs):
        if attrs["type"] == OBLIGATION and attrs["action"] not in NARROWING_OBLIGATION_ACTIONS:
            raise serializers.ValidationError(
                {
                    "action": (
                        "An added obligation must only narrow use: its action must be one of "
                        f"{', '.join(NARROWING_OBLIGATION_ACTIONS)}."
                    )
                }
            )
        return attrs


class OrganizationReviewDecisionRequestSerializer(_StrictSerializer):
    """A dataspace_manager's decision on a publication in organization review.

    ``decision`` is approve, request changes or reject (ADR 2026-09-24 §3).
    ``reason`` is shown to the drafter and is required when asking for changes
    or rejecting, as at the team stage. ``revision`` is the revision the
    reviewer looked at; the decision only applies to that one.

    ``added_rules`` are narrowing rules, allowed only with ``approved``; an
    empty list is accepted with any decision, since it adds nothing. The
    organization reviewer adds rules and never edits or deletes the
    drafter's: to change one they ask for changes (ADR §5). So the body has no
    field that edits, removes or replaces a rule or any other publication
    field, and a body carrying one is refused with a 400.
    """

    unknown_field_message = (
        "An organization review carries only decision, reason, revision and added_rules. It cannot edit or "
        "remove the drafter's rules or change the publication; ask for changes instead."
    )

    decision = serializers.ChoiceField(choices=REVIEW_DECISIONS)
    reason = serializers.CharField(required=False, allow_blank=True, default="")
    revision = serializers.IntegerField(
        min_value=0,
        help_text="The publication revision the reviewer looked at. A different current revision answers 409.",
    )
    added_rules = NarrowingRuleSerializer(
        many=True,
        required=False,
        help_text=(
            "Narrowing rules (prohibition or obligation) to add on approval. A non-empty list is only allowed "
            "with `approved`; an empty list is accepted with any decision."
        ),
    )

    def validate(self, attrs):
        # An empty list adds nothing, so a form that always sends the field
        # can still ask for changes or reject (SPEED-1285 review).
        if attrs.get("added_rules") and attrs["decision"] != "approved":
            raise serializers.ValidationError(
                {"added_rules": "Rules can only be added when approving. To change the rules, ask for changes."}
            )
        _require_reason_unless_approved(attrs)
        return attrs


class PublicationDraftCreateSerializer(serializers.Serializer):
    """Create a publication draft for one of the caller's own products."""

    data_product = serializers.UUIDField()
    dataspace_id = serializers.CharField(max_length=255)
    visibility = serializers.ChoiceField(
        choices=DataspacePublication.Visibility.choices,
        default=DataspacePublication.Visibility.LISTED,
    )
    description = serializers.CharField(required=False, allow_blank=True, default="")
    policy_template_ref = serializers.CharField(required=False, allow_blank=True, max_length=255, default="")
    manual_review_required = serializers.BooleanField(
        required=False,
        default=False,
        help_text=(
            "When on, transfers of this publication wait for a dataspace_manager's "
            "decision on each access request (SPEED-1291). An internal handling "
            "choice: never served on the Adapter API."
        ),
    )
    agent_access = serializers.ChoiceField(
        choices=DataspacePublication.AgentAccess.choices,
        required=False,
        default=DataspacePublication.AgentAccess.DENIED,
        help_text=(
            "Whether agents may reach the published asset (SPEED-1362). Additive to the "
            "governing contract: a publication can restrict but never grant access. "
            "The effect is per product: one approved publication that is not allowed denies "
            "agents for the product in every dataspace. Omitted means denied."
        ),
    )
    rules = PublicationRuleSerializer(many=True, required=False)

    def validate_dataspace_id(self, value):
        if not is_known_dataspace(value):
            raise serializers.ValidationError("This dataspace is not one your organization is part of.")
        return value


class PublicationDraftUpdateSerializer(serializers.Serializer):
    """Edit a draft's metadata and rules. The data product cannot change."""

    dataspace_id = serializers.CharField(max_length=255, required=False)
    visibility = serializers.ChoiceField(choices=DataspacePublication.Visibility.choices, required=False)
    description = serializers.CharField(required=False, allow_blank=True)
    policy_template_ref = serializers.CharField(required=False, allow_blank=True, max_length=255)
    manual_review_required = serializers.BooleanField(required=False)
    agent_access = serializers.ChoiceField(
        choices=DataspacePublication.AgentAccess.choices,
        required=False,
        help_text=(
            "Whether agents may reach the published asset (SPEED-1362). Additive to the "
            "governing contract: a publication can restrict but never grant access. "
            "The effect is per product: one approved publication that is not allowed denies "
            "agents for the product in every dataspace. Omitted keeps the stored value; a "
            "legacy row is denied."
        ),
    )
    rules = PublicationRuleSerializer(many=True, required=False)

    def validate_dataspace_id(self, value):
        # A draft keeps the dataspace it already has, even when it has since left the list, so an edit that sends
        # the whole form back unchanged still works. Only a move to another dataspace must be on the list.
        if value == self.context.get("current_dataspace_id"):
            return value
        if not is_known_dataspace(value):
            raise serializers.ValidationError("This dataspace is not one your organization is part of.")
        return value

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError("Provide at least one field to update.")
        return attrs


class _LatestDecisionSerializer(serializers.ModelSerializer):
    """Why a publication came back or was refused, as its drafter sees it.

    Deliberately has no ``comment`` and no reviewer identity: the team
    reviewer's comment is for the organization reviewer only (SPEED-1274).
    """

    class Meta:
        model = PublicationApprovalDecision
        fields = ["stage", "decision", "reason", "publication_revision", "decided_at"]
        read_only_fields = fields


# The outcomes a drafter has to act on or understand: a request for changes
# sends the publication back to be edited, a rejection ends it.
_DRAFTER_VISIBLE_DECISIONS = (
    PublicationApprovalDecision.Decision.CHANGES_REQUESTED,
    PublicationApprovalDecision.Decision.REJECTED,
)

# A drafter-visible decision is only current while the publication is still in
# the drafter's hands. After a resubmit the publication is under review again
# as a new revision, so the previous revision's "changes requested" must not
# keep showing (SPEED-1274 review).
_DRAFTER_VISIBLE_STATUSES = (
    DataspacePublication.Status.CHANGES_REQUESTED,
    DataspacePublication.Status.REJECTED,
)


class PublicationDraftSerializer(serializers.ModelSerializer):
    """The drafter-facing view of a publication: metadata, status and rules.

    Names its drafter, so the publications screen can list "mine" and offer
    edit, submit, withdraw and delete only on the drafter's own publications:
    those calls answer 404 to anyone else (SPEED-1298).
    """

    data_product = _DataProductSummarySerializer(read_only=True)
    sovereign_tenant = _SovereignTenantSummarySerializer(read_only=True)
    drafted_by_keycloak_user_id = serializers.CharField(source="published_by_keycloak_id", read_only=True)
    drafted_by_display_name = serializers.SerializerMethodField(
        help_text=_DISPLAY_NAME_HELP.format(who="The drafter", id_field="drafted_by_keycloak_user_id")
    )
    latest_decision = serializers.SerializerMethodField(
        help_text=(
            "The latest decision's stage, outcome and reason when it asked for changes or rejected "
            "the publication, otherwise null. The team reviewer's comment is never included."
        )
    )

    class Meta:
        model = DataspacePublication
        fields = [
            "id",
            "data_product",
            "dataspace_id",
            "asset_id",
            "visibility",
            "status",
            "description",
            "revision",
            "rules",
            "policy_template_ref",
            "manual_review_required",
            "agent_access",
            "published_at",
            "approved_at",
            "dataspace_refusal_reason",
            "revoked_at",
            "revocation_reason",
            "sovereign_tenant",
            "drafted_by_keycloak_user_id",
            "drafted_by_display_name",
            "latest_decision",
        ]
        read_only_fields = fields

    def get_drafted_by_display_name(self, publication):
        return _display_name(self.context, publication.published_by_keycloak_id)

    def get_latest_decision(self, publication):
        # A decision belongs to the revision it decided and stops applying as
        # soon as the drafter edits and resubmits the publication.
        if publication.status not in _DRAFTER_VISIBLE_STATUSES:
            return None
        # ``all()`` reads the prefetch cache when a list view set one up.
        decisions = list(publication.approval_decisions.all())
        if not decisions:
            return None
        latest = max(decisions, key=lambda decision: decision.decided_at)
        if latest.decision not in _DRAFTER_VISIBLE_DECISIONS:
            return None
        return _LatestDecisionSerializer(latest).data


class _PublicationSummarySerializer(serializers.Serializer):
    """The per-dataspace publication summary the publish wizard shows."""

    id = serializers.IntegerField()
    asset_id = serializers.CharField()
    dataspace_id = serializers.CharField()
    status = serializers.CharField()
    revision = serializers.IntegerField()


class _PublishableProductSerializer(serializers.Serializer):
    """A data product the caller may draft a publication for."""

    id = serializers.UUIDField()
    name = serializers.CharField()
    organization = serializers.CharField()
    access_type = serializers.CharField()
    domain = serializers.CharField(allow_null=True)
    publications = _PublicationSummarySerializer(many=True)


class TeamReviewPublicationSerializer(serializers.ModelSerializer):
    """A publication waiting for team review, as the owning team's admin sees it.

    Carries what the reviewer needs to judge it: the drafter's user id (so a
    client can tell a publication the reviewer drafted, which they cannot
    decide; their own submissions normally skip team review) and name, the
    revision, the structured rules with their ids and authors, and the metadata.
    The team reviewer sees the rules but never edits them (ADR §3).
    """

    data_product = _DataProductSummarySerializer(read_only=True)
    sovereign_tenant = _SovereignTenantSummarySerializer(read_only=True)
    drafted_by_keycloak_user_id = serializers.CharField(source="published_by_keycloak_id", read_only=True)
    drafted_by_display_name = serializers.SerializerMethodField(
        help_text=_DISPLAY_NAME_HELP.format(who="The drafter", id_field="drafted_by_keycloak_user_id")
    )

    class Meta:
        model = DataspacePublication
        fields = [
            "id",
            "data_product",
            "dataspace_id",
            "asset_id",
            "visibility",
            "status",
            "description",
            "revision",
            "rules",
            "policy_template_ref",
            "manual_review_required",
            "agent_access",
            "drafted_by_keycloak_user_id",
            "drafted_by_display_name",
            "published_at",
            "sovereign_tenant",
        ]
        read_only_fields = fields

    def get_drafted_by_display_name(self, publication):
        return _display_name(self.context, publication.published_by_keycloak_id)


class RevokeResponseSerializer(serializers.Serializer):
    """The answer to a revoke: the publication as it stands afterwards.
    Describes the response for the API docs (SPEED-1286)."""

    publication = PublicationDraftSerializer(read_only=True)


class TeamReviewDecisionResponseSerializer(serializers.Serializer):
    """The answer to a team decision: the publication as it stands afterwards and
    the team-stage decision record. Describes the response for the API docs."""

    publication = TeamReviewPublicationSerializer(read_only=True)
    decision = PublicationApprovalDecisionSerializer(read_only=True)


class OrganizationReviewDecisionResponseSerializer(serializers.Serializer):
    """The answer to an organization decision: the publication as it stands
    afterwards and the organization-stage decision record. Describes the
    response for the API docs."""

    publication = DecidedPublicationSerializer(read_only=True)
    decision = PublicationApprovalDecisionSerializer(read_only=True)


class _PreviewColumnSerializer(serializers.Serializer):
    name = serializers.CharField()
    type = serializers.CharField(help_text="bool, int, float, decimal, string, date, datetime, time, or the raw type.")


class OrganizationReviewPreviewSerializer(serializers.Serializer):
    """What the organization reviewer sees of a publication's data: its
    structure and size, never a row value (SPEED-1666). Describes the response
    of ``pending-approvals/<id>/preview/`` and renders it, so a field that is
    not declared here never reaches that stage."""

    data_product_id = serializers.CharField()
    domain = serializers.CharField(allow_null=True)
    output_port_location = serializers.CharField(
        allow_null=True, help_text="Where the product's output lives; null when it has none yet."
    )
    data_status = serializers.ChoiceField(
        choices=["available", "no_data", "unavailable"],
        help_text="`no_data`: the product has no output yet. `unavailable`: storage could not be read.",
    )
    row_count = serializers.IntegerField(allow_null=True)
    size_bytes = serializers.IntegerField(allow_null=True)
    columns = _PreviewColumnSerializer(many=True, allow_null=True)
    columns_source = serializers.ChoiceField(
        choices=["data", "data_contract"],
        allow_null=True,
        help_text="Read from the product's output, else its data contract; null when neither is known.",
    )


class TeamReviewPreviewSerializer(OrganizationReviewPreviewSerializer):
    """The team reviewer's view of a publication's data: the structure and size,
    plus a sample of up to ``sample_limit`` rows (SPEED-1666)."""

    sample_rows = serializers.ListField(
        child=serializers.DictField(), allow_null=True, help_text="Null when the output could not be read."
    )
    sample_limit = serializers.IntegerField()
    masked = serializers.BooleanField(
        help_text="True when sensitive columns are masked, as in the product's own preview."
    )


class TeamDataspaceRoleSerializer(serializers.Serializer):
    """A team admin's request to give or take back the Dataspace User role of one member of their own team."""

    user_id = serializers.UUIDField()
    role = serializers.ChoiceField(choices=TEAM_ADMIN_ROLE_CHOICES)
    action = serializers.ChoiceField(choices=ROLE_ACTIONS)


# ---------------------------------------------------------------------------
# Received access requests (SPEED-1291)
# ---------------------------------------------------------------------------


class _AccessRequestPublicationSerializer(serializers.ModelSerializer):
    """Which publication a received request targets: id, product name, dataspace."""

    product_name = serializers.CharField(source="data_product.name", read_only=True)

    class Meta:
        model = DataspacePublication
        fields = ["id", "product_name", "dataspace_id"]
        read_only_fields = fields


class _AccessRequestTransferSerializer(serializers.Serializer):
    """One transfer of the request's agreement, as the queue shows it."""

    id = serializers.CharField()
    state = serializers.CharField()


class ReceivedAccessRequestSerializer(serializers.ModelSerializer):
    """A received access request as the tenant sees it (SPEED-1291).

    Carries the requester's DID and organization, purpose and the credentials
    they showed, the policy engine's decision record (what it checked, which
    clauses passed or failed, against which credential), the human review, and
    the transfers of this agreement. Deliberately not on the wire: the sending
    connector's client id and the source event ids (internal traceability).
    """

    publication = _AccessRequestPublicationSerializer(read_only=True)
    transfers = serializers.SerializerMethodField(
        help_text="Transfers of the same publication, connector and agreement: id and state."
    )

    class Meta:
        model = DataspaceAccessRequest
        fields = [
            "id",
            "publication",
            "requester_did",
            "requester_org",
            "purpose",
            "consumer_credentials",
            "requested_at",
            "engine_outcome",
            "engine_reason",
            "engine_decided_at",
            "agreement_id",
            "decision_record",
            "review_required",
            "review_status",
            "reviewed_by_keycloak_id",
            "reviewed_at",
            "review_reason",
            "transfers",
        ]
        read_only_fields = fields

    def get_transfers(self, access_request):
        # The list view bulk-loads matching transfers into the serializer
        # context under `transfers_by_key` to keep the response bounded
        # regardless of queue size; a missing context (single-row serialize)
        # falls back to a direct, bounded lookup. Either path keeps the work
        # in one query, so an unbounded page does not turn into one query per
        # row.
        preloaded = self.context.get("transfers_by_key") if self.context else None
        if preloaded is not None:
            transfers = preloaded.get(
                (access_request.publication_id, access_request.connector_client_id, access_request.agreement_id),
                (),
            )
            return _AccessRequestTransferSerializer(
                [{"id": str(transfer.provider_pid), "state": transfer.state} for transfer in transfers],
                many=True,
            ).data

        transfers = DataspaceTransfer.objects.filter(
            publication_id=access_request.publication_id,
            connector_client_id=access_request.connector_client_id,
            agreement_id=access_request.agreement_id,
        ).order_by("created_at", "provider_pid")
        return _AccessRequestTransferSerializer(
            [{"id": str(transfer.provider_pid), "state": transfer.state} for transfer in transfers],
            many=True,
        ).data


class AccessRequestDecisionSerializer(_StrictSerializer):
    """A ``dataspace_manager``'s decision on a received access request.

    Strict body (decision and reason only), and a decline must carry the
    written reason the audit record keeps (SPEED-1291).
    """

    decision = serializers.ChoiceField(choices=["approved", "declined"])
    reason = serializers.CharField(required=False, allow_blank=True, default="")

    def validate(self, attrs):
        if attrs["decision"] == "declined" and not (attrs.get("reason") or "").strip():
            raise serializers.ValidationError({"reason": "A reason is required when declining an access request."})
        return attrs


class ManualReviewToggleSerializer(_StrictSerializer):
    """Switch a live publication's manual review on or off. Strict body."""

    enabled = serializers.BooleanField()


# ---------------------------------------------------------------------------
# The tenant's outgoing transfers (SPEED-1467)
# ---------------------------------------------------------------------------


class _TransferPublicationSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    product_name = serializers.CharField(source="data_product.name")


class DataspaceTransferSerializer(serializers.ModelSerializer):
    """A transfer made from one of the tenant's publications (SPEED-1467).

    Read only, and deliberately narrow. Of the target only the host is shown:
    the full URL, the rest of ``target`` and ``options`` can carry a path, a
    bucket or the bearer token's reference (``auth_token_ref``), and the
    connector's client id and the Idempotency-Key are the connector's own
    plumbing. None of them is ever returned.

    The error is a code from ``DataspaceTransfer.ErrorCode`` only, which the
    screens translate. The stored reason is left out: some reasons quote the
    target guard's refusal, which can name the target.
    """

    id = serializers.UUIDField(source="provider_pid", read_only=True)
    publication = _TransferPublicationSerializer(read_only=True)
    consumer_name = serializers.SerializerMethodField(
        help_text="The consumer's organization, as its access request named it, or null when it named none."
    )
    target_host = serializers.SerializerMethodField(
        help_text="The host the data is delivered to, or null when the target names no endpoint (S3)."
    )
    error_code = serializers.ChoiceField(
        choices=[("", "No error"), *DataspaceTransfer.ErrorCode.choices],
        read_only=True,
        help_text="Why the transfer failed or was terminated; empty otherwise.",
    )

    class Meta:
        model = DataspaceTransfer
        fields = [
            "id",
            "publication",
            "state",
            "consumer_did",
            "consumer_name",
            "agreement_id",
            "data_plane",
            "target_host",
            "bytes_transferred",
            "created_at",
            "started_at",
            "completed_at",
            "error_code",
        ]
        read_only_fields = fields

    def get_consumer_name(self, transfer):
        names = self.context.get("consumer_names") or {}
        return names.get((transfer.publication_id, transfer.connector_client_id, transfer.agreement_id))

    def get_target_host(self, transfer):
        target = transfer.target if isinstance(transfer.target, Mapping) else {}
        endpoint = target.get("endpoint")
        if not isinstance(endpoint, str):
            return None
        try:
            # hostname leaves out any userinfo, port, path and query.
            return urlsplit(endpoint).hostname
        except ValueError:
            return None


class DataspaceTransferPageSerializer(serializers.Serializer):
    """One page of the transfers list, for the Swagger schema only."""

    count = serializers.IntegerField(help_text="Transfers matching the filters, across every page.")
    page = serializers.IntegerField()
    page_size = serializers.IntegerField()
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = DataspaceTransferSerializer(many=True)


class _ActivityActorSerializer(serializers.Serializer):
    type = serializers.ChoiceField(choices=["user", "connector", "system"])
    user_id = serializers.CharField(
        allow_null=True, help_text="The user's Keycloak id; null for the connector and the transfer worker."
    )
    display_name = serializers.CharField(
        allow_null=True,
        help_text=(
            'The user\'s name, "connector", or for the platform\'s own rows "transfer worker" or '
            '"request expiry". Null when the user\'s profile could not be read.'
        ),
    )


class _ActivityResourceSerializer(serializers.Serializer):
    type = serializers.ChoiceField(
        choices=[
            "dataspace_publication",
            "user",
            "dataspace_asset",
            "dataspace_transfer",
            "dataspace_outgoing_request",
        ]
    )
    id = serializers.CharField(
        help_text="The publication's asset id, the member's user id, the transfer id, or the sent request's id."
    )
    publication_id = serializers.IntegerField(
        allow_null=True,
        help_text="Null when the publication no longer exists, or the row is about a member or a sent request.",
    )
    product_name = serializers.CharField(allow_null=True)


class _ActivityPartnerSerializer(serializers.Serializer):
    did = serializers.CharField(help_text="The outside organization's DID.")
    name = serializers.CharField(
        allow_null=True,
        help_text="The organization's name, as its connector gave it when it asked for data; null when none did.",
    )


class DataspaceActivitySerializer(serializers.Serializer):
    """One row of the tenant's dataspace activity (SPEED-1468).

    The field set agreed with the generic audit trail (#1342), with the
    partner the row is about. The audit row's ``metadata``, and with it the
    connector's payload, Idempotency-Key and client id, is never returned;
    of it, only the partner's DID is read out; ``summary`` is built from fixed
    text only.
    """

    id = serializers.UUIDField()
    time = serializers.DateTimeField()
    type = serializers.CharField()
    actor = _ActivityActorSerializer()
    resource = _ActivityResourceSerializer()
    partner = _ActivityPartnerSerializer(
        allow_null=True,
        help_text=(
            "The outside organization the row is about: who asked for or received our data, or "
            "whom we asked. Null on a row about no partner."
        ),
    )
    summary = serializers.CharField()


class DataspaceActivityPageSerializer(serializers.Serializer):
    count = serializers.IntegerField(help_text="How many rows match the filters, across every page.")
    page = serializers.IntegerField(help_text="The page served, from 1; a page past the end is the last page.")
    page_size = serializers.IntegerField()
    items = DataspaceActivitySerializer(many=True)


class DataspaceActivityStatsSerializer(serializers.Serializer):
    total_logs = serializers.IntegerField(help_text="Rows the list holds under these filters and search.")
    today = serializers.IntegerField(help_text="Of those, the ones since midnight in the viewer's time zone.")
    last_7_days = serializers.IntegerField()


class _StageDecisionSerializer(serializers.ModelSerializer):
    """The latest decision at one stage: outcome, reason, who, when, and the
    revision it decided. Deliberately has no ``comment``: the team reviewer's
    comment is for the organization reviewer only, which ``_TeamDecisionSerializer``
    carries on the organization side (SPEED-1274)."""

    decided_by_display_name = serializers.SerializerMethodField(
        help_text=_DISPLAY_NAME_HELP.format(who="The reviewer", id_field="decided_by_keycloak_user_id")
    )

    class Meta:
        model = PublicationApprovalDecision
        fields = [
            "decision",
            "reason",
            "publication_revision",
            "decided_by_keycloak_user_id",
            "decided_by_display_name",
            "decided_at",
        ]
        read_only_fields = fields

    def get_decided_by_display_name(self, decision):
        return _display_name(self.context, decision.decided_by_keycloak_user_id)


class TeamReviewHistorySerializer(TeamReviewPublicationSerializer):
    """A row of the team admin's review history: the queue row plus the team's
    latest decision on it, on whichever revision that was."""

    team_decision = serializers.SerializerMethodField(
        help_text=(
            "The team's latest decision on this publication (outcome, reason, who, when and the "
            "revision it decided), or null when the team has not decided it yet. Never carries the "
            "team reviewer's comment."
        )
    )

    class Meta(TeamReviewPublicationSerializer.Meta):
        fields = [*TeamReviewPublicationSerializer.Meta.fields, "team_decision"]
        read_only_fields = fields

    def get_team_decision(self, publication):
        decision = latest_decision_at_stage(publication, PublicationApprovalDecision.Stage.TEAM)
        return _StageDecisionSerializer(decision, context=self.context).data if decision is not None else None


class ApprovalHistorySerializer(PendingPublicationSerializer):
    """A row of the organization reviewer's review history: the queue row plus
    the organization's latest decision, and the team decision before it."""

    organization_decision = serializers.SerializerMethodField(
        help_text=(
            "The organization's latest decision on this publication (outcome, reason, who, when and "
            "the revision it decided), or null while it is waiting for its first one."
        )
    )

    class Meta(PendingPublicationSerializer.Meta):
        fields = [*PendingPublicationSerializer.Meta.fields, "organization_decision"]
        read_only_fields = fields

    def _organization_decision(self, publication):
        # Both fields below need it; read it once per row.
        if not hasattr(self, "_organization_decisions"):
            self._organization_decisions = {}
        cache = self._organization_decisions
        if publication.pk not in cache:
            cache[publication.pk] = latest_decision_at_stage(
                publication, PublicationApprovalDecision.Stage.ORGANIZATION
            )
        return cache[publication.pk]

    def get_organization_decision(self, publication):
        decision = self._organization_decision(publication)
        return _StageDecisionSerializer(decision, context=self.context).data if decision is not None else None

    def get_team_decision(self, publication):
        if publication.status == DataspacePublication.Status.PENDING_APPROVAL:
            decision = latest_team_decision(publication)
        else:
            organization_decision = self._organization_decision(publication)
            revision = (
                organization_decision.publication_revision
                if organization_decision is not None
                else publication.revision
            )
            decision = latest_decision_at_stage(publication, PublicationApprovalDecision.Stage.TEAM, revision=revision)
        return _TeamDecisionSerializer(decision, context=self.context).data if decision is not None else None


class _ReviewHistoryPageSerializer(serializers.Serializer):
    """The paginated envelope of a history list. Describes the response for the API docs."""

    count = serializers.IntegerField(help_text="Rows matching the status and search filters.")
    page = serializers.IntegerField(help_text="The page served, after clamping to the last one.")
    page_size = serializers.IntegerField()
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    status_counts = serializers.DictField(
        child=serializers.IntegerField(),
        help_text="Rows per status for the search filter, whatever the status filter, so a client can show counts.",
    )


class TeamReviewHistoryPageSerializer(_ReviewHistoryPageSerializer):
    results = TeamReviewHistorySerializer(many=True)


class ApprovalHistoryPageSerializer(_ReviewHistoryPageSerializer):
    results = ApprovalHistorySerializer(many=True)

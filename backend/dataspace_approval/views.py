import csv
import logging
from dataclasses import dataclass
from datetime import datetime, time, timedelta
from uuid import UUID

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Count, Exists, OuterRef, Q, Subquery
from django.db.models.functions import Coalesce
from django.http import HttpResponse
from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from keycloak.exceptions import KeycloakGetError
from rest_framework import status
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from audit_log.models import AuditLog
from core.permissions import IsKeycloakAuthenticated
from data_product.models import DataProduct
from dataspace.models import DataspaceAccessRequest, DataspacePublication, DataspaceTransfer
from dataspace.policy_rules import RULE_TYPES, build_policy_content, stamp_rules
from dataspace.rulebook import check_against_rulebook
from tenant_mgmt.models import SovereignTenant
from utils.audit_logger import audit_logger
from utils.keycloak_auth import (
    GOVERNANCE_GROUP,
    get_current_user,
    get_current_user_id,
    get_keycloak_admin,
    get_recorded_organization_admin_id,
    get_recorded_team_admin_id,
)

from . import activity
from .data_preview import organization_stage_preview, team_stage_preview
from .dataspaces import configured_dataspaces, is_known_dataspace
from .decisions import record_decision
from .models import PublicationApprovalDecision, TenantTeamReviewSetting

# DATASPACE_MANAGER_ROLE is not used here; it stays importable from views for
# callers that read it from this module.
from .permissions import (  # noqa: F401
    DATASPACE_MANAGER_ROLE,
    DATASPACE_USER_ROLE,
    IsSingleOrganizationDataspaceMember,
    IsTenantDataspaceManager,
    caller_roles,
    tenants_in_scope,
)

# Old names, kept until #1371, #1373, #1375 and #1465 stop using them.
from .permissions import caller_roles as _caller_roles  # noqa: F401
from .permissions import org_group_scope as _org_group_scope  # noqa: F401
from .permissions import tenant_scope_q as _tenant_scope_q  # noqa: F401
from .serializers import (
    DATASPACE_ROLE_CHOICES,
    AccessRequestDecisionSerializer,
    ApprovalHistoryPageSerializer,
    ApprovalHistorySerializer,
    DataspaceActivityPageSerializer,
    DataspaceActivityStatsSerializer,
    DataspaceRoleGrantSerializer,
    DataspaceTransferPageSerializer,
    DataspaceTransferSerializer,
    DecidedPublicationSerializer,
    LivePublicationSerializer,
    ManualReviewToggleSerializer,
    OrganizationReviewDecisionRequestSerializer,
    OrganizationReviewDecisionResponseSerializer,
    OrganizationReviewPreviewSerializer,
    PendingPublicationSerializer,
    PublicationApprovalDecisionSerializer,
    PublicationDraftCreateSerializer,
    PublicationDraftSerializer,
    PublicationDraftUpdateSerializer,
    ReceivedAccessRequestSerializer,
    RevokeRequestSerializer,
    RevokeResponseSerializer,
    TeamReviewDecisionRequestSerializer,
    TeamReviewDecisionResponseSerializer,
    TeamReviewHistoryPageSerializer,
    TeamReviewHistorySerializer,
    TeamReviewPreviewSerializer,
    TeamReviewPublicationSerializer,
    TeamReviewSettingUpdateSerializer,
    _PublishableProductSerializer,
    display_names_context,
    with_review_decisions,
)
from .team_review import team_review_enabled

logger = logging.getLogger(__name__)

ACTION_TYPE = PublicationApprovalDecision.ActionType.DATASPACE_PUBLICATION_APPROVAL

# Who may hand those roles out: the tenant's own organization admin, and only
# inside their own organization (same ADR, "granted by the tenant's own
# organization admin"). A platform privilege does not grant this either.
ORGANIZATION_ADMIN_ROLE = "organization_admin"

# Organization review (ADR 2026-09-24 §3). An approval goes on to the rulebook
# check, which may still end it in dataspace_refused (``_apply_rulebook_check``).
_DECISION_TO_STATUS = {
    PublicationApprovalDecision.Decision.APPROVED: DataspacePublication.Status.APPROVED,
    PublicationApprovalDecision.Decision.CHANGES_REQUESTED: DataspacePublication.Status.CHANGES_REQUESTED,
    PublicationApprovalDecision.Decision.REJECTED: DataspacePublication.Status.REJECTED,
}

_EVENT_TYPE_FOR_DECISION = {
    PublicationApprovalDecision.Decision.APPROVED: "DATASPACE_PUBLICATION_APPROVED",
    PublicationApprovalDecision.Decision.CHANGES_REQUESTED: "DATASPACE_PUBLICATION_CHANGES_REQUESTED",
    PublicationApprovalDecision.Decision.REJECTED: "DATASPACE_PUBLICATION_REJECTED",
}

_EVENT_TYPE_FOR_ROLE_ACTION = {
    "grant": "DATASPACE_ROLE_GRANTED",
    "revoke": "DATASPACE_ROLE_REVOKED",
}


def _organization_groups(admin, user_id, organizations=None):
    """The organizations a user belongs to, direct or through a team, as groups.

    Returns a dict of top-level group path -> the organization's Keycloak group
    (``id``, ``name``, ``path``), or ``None`` when Keycloak cannot be read, so
    callers fail closed. People sit either in the organization group itself or
    in one of its teams (``/organization/team``), so the top level of each
    group path is the organization — the same reading ``may_administer_team``
    uses for teams. The Governance Group is a top-level group that is not an
    organization.

    ``organizations`` is the list of top-level groups when the caller already
    has it, so looking up many members does not read it once per member.
    """
    try:
        user_groups = admin.get_user_groups(user_id) or []
        if organizations is None:
            organizations = admin.get_groups() or []
    except Exception:
        return None

    organizations_by_path = {
        str(group.get("path")): group
        for group in organizations
        if group.get("path") and group.get("name") and group.get("name") != GOVERNANCE_GROUP
    }

    groups = {}
    for group in user_groups:
        parts = str(group.get("path") or "").split("/")
        if len(parts) < 2 or not parts[1]:
            continue
        top_level = f"/{parts[1]}"
        if top_level in organizations_by_path:
            groups[top_level] = organizations_by_path[top_level]
    return groups


def _organization_scope(admin, user_id, organizations=None):
    """The organizations a user belongs to, direct or through a team.

    Returns a dict of top-level group path -> organization name, or ``None``
    when Keycloak cannot be read, so callers fail closed.

    Kept separate from ``permissions.org_group_scope`` on purpose: the approval views
    keep their direct-membership semantics, which is its own decision.
    """
    groups = _organization_groups(admin, user_id, organizations)
    if groups is None:
        return None
    return {path: str(group.get("name")) for path, group in groups.items()}


def _is_drafter(publication, user_id):
    """Whether ``user_id`` drafted/submitted the publication.

    The drafter identity is the Keycloak sub recorded on the publication, or
    the owning Keycloak user recorded on the data product's team. Comparisons
    use user ids, never display names (ADR decision 4).
    """
    drafter_ids = set()
    if publication.published_by_keycloak_id:
        drafter_ids.add(str(publication.published_by_keycloak_id))
    try:
        drafter_ids.add(str(publication.data_product.owner_id))
    except Exception:
        # A product with no well-formed owner contributes no drafter identity.
        pass
    return str(user_id) in drafter_ids


def _made_the_team_decision(publication, user_id):
    """Whether ``user_id`` made a team-stage decision on the publication's current revision.

    The organization reviewer is neither the drafter nor the team reviewer
    (ADR 2026-09-24 §4). Only the team decision on the *current* revision
    counts: an earlier revision's reviewer reviewed a different version.
    Comparisons use user ids, never display names.
    """
    return publication.approval_decisions.filter(
        stage=PublicationApprovalDecision.Stage.TEAM,
        publication_revision=publication.revision,
        decided_by_keycloak_user_id=str(user_id),
    ).exists()


class PendingApprovalsView(APIView):
    """Lists the pending publications the caller may decide.

    Only publications of tenants the caller belongs to are returned, and only
    when the caller holds ``dataspace_manager``. The tenant scope is applied in
    the query, so another tenant's ids are never even looked up. A tenant that
    does not take part in the dataspace is left out, and a caller with no tenant
    that takes part is refused with a 403 that says why (SPEED-1581).
    """

    # KeycloakMiddleware reads keycloak_scopes off view_func.cls before DRF
    # runs and denies any view that does not declare it.
    permission_classes = [IsKeycloakAuthenticated, IsTenantDataspaceManager]
    keycloak_scopes = {"GET": "dataspace-publication:read"}

    @swagger_auto_schema(
        operation_summary="List the publications waiting for organization review",
        tags=["Dataspace"],
        operation_description=(
            "Returns the publications in `pending_approval` of the tenants the caller belongs to, "
            "when the caller holds `dataspace_manager`. Each row carries the `revision` to send "
            "back with the decision, the description, the rules with their ids and authors, and "
            "the team decision on this revision, if any."
        ),
        responses={
            200: openapi.Response("Publications awaiting organization review", PendingPublicationSerializer(many=True)),
            403: "Caller does not hold dataspace_manager",
            409: "Caller belongs to more than one organization",
        },
    )
    def get(self, request):
        keycloak_user_id = get_current_user_id(request)
        if not keycloak_user_id:
            return Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

        refusal = _refuse_scope_not_taking_part(*IsTenantDataspaceManager.caller_group_scope(request), keycloak_user_id)
        if refusal is not None:
            return refusal

        publications = list(
            with_review_decisions(
                IsTenantDataspaceManager.scope_to_caller_tenants(
                    request,
                    DataspacePublication.objects.filter(status=DataspacePublication.Status.PENDING_APPROVAL),
                )
                .filter(SovereignTenant.takes_part_q("sovereign_tenant"))
                .select_related("data_product", "sovereign_tenant")
                .distinct()
            )
        )

        return Response(
            PendingPublicationSerializer(publications, many=True, context=display_names_context(publications)).data
        )


class DecideApprovalView(APIView):
    """Records a ``dataspace_manager``'s binding decision on a pending publication.

    Organization review has three outcomes (ADR 2026-09-24 §3): approve, which
    leads to the rulebook check and then live; request changes, back to the
    drafter; and reject. An approval may add rules that only narrow use; the
    reviewer never edits or deletes the drafter's rules (§5). Each decision
    applies to the revision the reviewer saw, sent back as ``revision``, and
    keeps a snapshot of what it decided (SPEED-1285).

    The caller must hold the ``dataspace_manager`` role and belong to the
    publication's tenant group. The publication is looked up *within the
    caller's tenants*, so a manager of tenant A receives the same 404 for a
    missing id and for an id that belongs to tenant B — no id oracle. A
    publication whose tenant does not take part in the dataspace cannot be
    decided: 409, with a reason that names a suspension (SPEED-1581).
    """

    permission_classes = [IsKeycloakAuthenticated, IsTenantDataspaceManager]
    keycloak_scopes = {"POST": "dataspace-publication:approve"}

    def _audit_denied(self, publication, keycloak_user_id, *, reason, **extra):
        if publication is None:
            return
        audit_logger.log_event(
            event_type="DATASPACE_PUBLICATION_APPROVAL_DENIED",
            resource_type="dataspace_publication",
            resource_id=publication.asset_id,
            user_id=keycloak_user_id,
            metadata={
                "reason": reason,
                "dataspace_id": publication.dataspace_id,
                "revision": publication.revision,
                "sovereign_tenant_id": str(publication.sovereign_tenant_id or ""),
                **extra,
            },
        )

    @swagger_auto_schema(
        operation_summary="Decide a publication in organization review",
        tags=["Dataspace"],
        operation_description=(
            "The tenant's `dataspace_manager` approves the publication, asks for changes "
            "(`changes_requested`, back to the drafter) or rejects it (`rejected`). `revision` is "
            "required: the revision the reviewer looked at. If the publication has moved on to "
            "another revision, or another decision got there first, the answer is 409 and nothing "
            "is written. `reason` is required for `changes_requested` and `rejected` and is shown "
            "to the drafter. With `approved` the reviewer may send `added_rules`: prohibitions or "
            "obligations (`duty` is accepted) that only narrow use; an obligation's action must be "
            "`delete`, `inform`, `attribute` or `anonymize`. Each gets a new id and the reviewer as "
            "its author and is appended after the drafter's rules, which never change; a "
            "`permission`, another obligation action, or non-empty `added_rules` with another decision "
            "answers 400. The body cannot "
            "edit or remove an existing rule or change any other publication field (400): to "
            "change one, ask for changes. An approval then passes the dataspace rulebook check "
            "and goes live (`approved`, with `approved_at`). The product's served metadata (title, "
            "description, version, keywords, theme and output-port data contracts) is frozen at "
            "that moment: the Adapter API serves and transfers from the approved copy. "
            "`dataspace_refused` is reserved for "
            "a refusal by that check and is not reachable yet. The caller must be neither the "
            "drafter nor the team reviewer of this revision (403, audited). Status flow: `draft` "
            "→ (`pending_team_review` →) `pending_approval` → `approved` (live) / "
            "`dataspace_refused` (reserved) / `rejected` / `changes_requested` → back to the "
            "drafter → submit again."
        ),
        request_body=OrganizationReviewDecisionRequestSerializer,
        responses={
            200: openapi.Response("Decision recorded", OrganizationReviewDecisionResponseSerializer),
            400: (
                "Missing revision or reason, unknown decision, a permission or added_rules with a decision "
                "other than approved, or a field that edits the publication"
            ),
            403: "Caller does not hold dataspace_manager, drafted the publication, or made its team decision",
            404: "Publication not found in the caller's tenants",
            409: (
                "Publication is not pending approval, is at another revision than the one sent, was decided "
                "concurrently, another publication of the product is already open or live in the dataspace, "
                "or the caller belongs to more than one organization"
            ),
        },
    )
    def post(self, request, publication_id):
        keycloak_user_id = get_current_user_id(request)
        if not keycloak_user_id:
            return Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

        publication = (
            IsTenantDataspaceManager.scope_to_caller_tenants(
                request,
                DataspacePublication.objects.select_related("data_product", "sovereign_tenant"),
            )
            .filter(pk=publication_id)
            .first()
        )

        # Uniform answer: a publication outside the caller's tenants and a
        # publication that does not exist are indistinguishable.
        if publication is None:
            return Response(
                {"error": "Publication not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        # Already implied by the scoped lookup above; checked on the object too
        # so the tenant half of the permission does not rest on the query alone.
        self.check_object_permissions(request, publication)

        # A suspended tenant's publications stay where they are and cannot be
        # decided (SPEED-1581).
        not_taking_part = _not_taking_part(publication.sovereign_tenant)
        if not_taking_part is not None:
            self._audit_denied(publication, keycloak_user_id, reason=not_taking_part)
            return Response(
                {"error": _publication_tenant_refusal(not_taking_part, "decided")},
                status=status.HTTP_409_CONFLICT,
            )

        # No self-approval: the organization reviewer must be a different person
        # from the drafter. Refused before the status check so it cannot be used
        # to probe state.
        if _is_drafter(publication, keycloak_user_id):
            self._audit_denied(publication, keycloak_user_id, reason="self_approval_refused")
            return Response(
                {"error": "You cannot approve or reject a publication you drafted."},
                status=status.HTTP_403_FORBIDDEN,
            )

        # Different people at each stage (ADR §4): the organization reviewer is
        # also not the team reviewer who decided this revision. Refused before
        # the status check for the same reason as the drafter check above.
        if _made_the_team_decision(publication, keycloak_user_id):
            self._audit_denied(publication, keycloak_user_id, reason="team_reviewer_cannot_decide")
            return Response(
                {"error": "You cannot approve or reject a publication whose team review you decided."},
                status=status.HTTP_403_FORBIDDEN,
            )

        # A revoked publication is terminal (SPEED-1286): nothing decides it
        # again, and the answer says so rather than the generic one below.
        if publication.status == DataspacePublication.Status.REVOKED:
            return Response(
                {"error": "Publication has been revoked."},
                status=status.HTTP_409_CONFLICT,
            )

        # 409 like the team stage: the publication exists and is the caller's
        # to see, it is just not waiting for this decision any more.
        if publication.status != DataspacePublication.Status.PENDING_APPROVAL:
            return Response(
                {"error": "Publication is not pending approval."},
                status=status.HTTP_409_CONFLICT,
            )

        body = OrganizationReviewDecisionRequestSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        decision = body.validated_data["decision"]
        reason = body.validated_data["reason"].strip()
        seen_revision = body.validated_data["revision"]

        # An approval applies to the version the reviewer looked at (ADR §5).
        if seen_revision != publication.revision:
            self._audit_denied(publication, keycloak_user_id, reason="stale_revision", seen_revision=seen_revision)
            return Response(
                {
                    "error": (
                        f"You reviewed revision {seen_revision}, but the publication is now at revision "
                        f"{publication.revision}. Review the current revision and decide again."
                    )
                },
                status=status.HTTP_409_CONFLICT,
            )

        # The reviewer's narrowing rules: a new id each, the reviewer as author,
        # appended after the drafter's, which are kept exactly as they are.
        added_rules = stamp_rules(body.validated_data.get("added_rules") or [], keycloak_user_id)
        added_rule_ids = [rule["id"] for rule in added_rules]
        if added_rules and _policy_not_built_from_rules(publication):
            return Response({"error": _POLICY_NOT_BUILT_FROM_RULES}, status=status.HTTP_409_CONFLICT)

        tenant = publication.sovereign_tenant
        new_status = _DECISION_TO_STATUS[decision]
        moved_fields = {"status": new_status}
        if added_rules:
            publication.rules = [*(publication.rules or []), *added_rules]
            _rebuild_policy_content(publication)
            moved_fields.update(rules=publication.rules, policy_content=publication.policy_content)

        rulebook = None
        try:
            with transaction.atomic():
                # Move the publication only if it is still pending approval *at
                # the revision the reviewer saw*, the team stage's pattern: a
                # concurrent decision, or a request for changes followed by a
                # resubmit, must not have this decision applied to a version it
                # never reviewed. The drafter cannot edit while it is pending,
                # so the rules read above are the rules of that revision.
                moved = DataspacePublication.objects.filter(
                    pk=publication.pk,
                    status=DataspacePublication.Status.PENDING_APPROVAL,
                    revision=seen_revision,
                ).update(**moved_fields)
                if not moved:
                    return Response(
                        {"error": "Publication is no longer pending approval at this revision."},
                        status=status.HTTP_409_CONFLICT,
                    )
                publication.status = new_status

                decision_record = record_decision(
                    publication,
                    # This endpoint is the organization-review stage; the team
                    # stage has its own endpoint (ADR §3).
                    stage=PublicationApprovalDecision.Stage.ORGANIZATION,
                    decision=decision,
                    reason=reason,
                    decided_by=keycloak_user_id,
                    tenant=tenant,
                    added_rule_ids=added_rule_ids,
                )

                if decision == PublicationApprovalDecision.Decision.APPROVED:
                    rulebook = _apply_rulebook_check(
                        publication, approved_metadata=decision_record.publication_snapshot["data_product"]
                    )
        except IntegrityError:
            # The product already has another open or live publication in this
            # dataspace. A live offer is changed by revoking it and creating a
            # new publication, which gets a new asset id and so a new policy URN
            # (Adapter API §3.3).
            return Response({"error": _ANOTHER_PUBLICATION_IS_OPEN}, status=status.HTTP_409_CONFLICT)

        audit_logger.log_event(
            event_type=_EVENT_TYPE_FOR_DECISION[decision],
            resource_type="dataspace_publication",
            resource_id=publication.asset_id,
            user_id=keycloak_user_id,
            metadata={
                "dataspace_id": publication.dataspace_id,
                "data_product_id": str(publication.data_product_id),
                "sovereign_tenant": tenant.org_name,
                "sovereign_tenant_id": str(tenant.id),
                "decided_by": keycloak_user_id,
                "action_type": ACTION_TYPE,
                "stage": PublicationApprovalDecision.Stage.ORGANIZATION,
                "revision": publication.revision,
                "reason": reason,
                "added_rule_ids": added_rule_ids,
                "snapshot_digest": decision_record.publication_snapshot_digest,
            },
        )
        if rulebook is not None:
            _audit_publication_event(
                "DATASPACE_PUBLICATION_RULEBOOK_CHECKED",
                publication,
                keycloak_user_id,
                tenant=tenant,
                outcome="passed" if rulebook.passed is True else "refused",
                refusal_reason=publication.dataspace_refusal_reason,
            )

        return Response(
            {
                "publication": DecidedPublicationSerializer(publication).data,
                "decision": PublicationApprovalDecisionSerializer(decision_record).data,
            }
        )


_RULEBOOK_GAVE_NO_VERDICT = "The rulebook check did not confirm that the publication may go live."


def _apply_rulebook_check(publication, *, approved_metadata):
    """Run the dataspace rulebook check on a just-approved publication and apply its outcome.

    Called inside the decision's transaction, after the approval is recorded.
    Passed: the publication goes live, ``approved_at`` is set and
    ``approved_metadata`` (the product metadata the approval recorded in its
    snapshot) becomes what the Adapter API serves and transfers from. Anything
    other than an explicit pass (a refusal, or a future "unknown") keeps it
    offline: it ends in ``dataspace_refused`` with the machine reason, and the
    approval decision row stays as it is, so a colleague's approval and a
    dataspace refusal stay distinct (ADR 2026-09-24 §3). The check is a stub
    that always passes until the connector's exists (``dataspace.rulebook``).
    """
    outcome = check_against_rulebook(publication)
    if outcome.passed is True:
        publication.approved_at = timezone.now()
        publication.approved_metadata = approved_metadata
        publication.save(update_fields=["approved_at", "approved_metadata"])
    else:
        publication.status = DataspacePublication.Status.DATASPACE_REFUSED
        publication.dataspace_refusal_reason = outcome.reason or _RULEBOOK_GAVE_NO_VERDICT
        publication.save(update_fields=["status", "dataspace_refusal_reason"])
    return outcome


_POLICY_NOT_BUILT_FROM_RULES = (
    "This publication's policy was not written as structured rules, so rules cannot be added to it. "
    "Ask for changes so the drafter rewrites it as rules."
)

_ANOTHER_PUBLICATION_IS_OPEN = (
    "Another publication of this data product is already open or live in this dataspace. To change a "
    "live offer, revoke it and create a new publication."
)


def _policy_not_built_from_rules(publication):
    """True when the stored policy carries rules the structured ``rules`` do not.

    Publications made before structured rules (SPEED-1267) can hold a policy
    with no ``rules`` behind it. Rebuilding that policy from the added rules
    alone would silently drop the drafter's terms, so rules are not added to it.
    """
    if publication.rules:
        return False
    policy = publication.policy_content or {}
    return any(policy.get(rule_type) for rule_type in RULE_TYPES)


class PendingApprovalPreviewView(APIView):
    """What the organization reviewer sees of a pending publication's data (SPEED-1666).

    The product's domain, where its output lives, its columns with their types,
    its number of rows and its size; never a row value. Same authority as the
    queue it belongs to: ``dataspace_manager`` of the publication's tenant, and
    only while the publication is waiting for organization review. Anything
    else (another tenant, a publication already decided or still in team
    review, an id that does not exist) answers the same 404.
    """

    permission_classes = [IsKeycloakAuthenticated, IsTenantDataspaceManager]
    keycloak_scopes = {"GET": "dataspace-publication:read"}

    @swagger_auto_schema(
        operation_summary="Preview the data of a publication waiting for organization review",
        tags=["Dataspace"],
        operation_description=(
            "Returns the product's domain, output location, columns with their types, number of "
            "rows and size. No row value is ever returned at this stage. `columns` is null when "
            "neither the product's output nor its data contract declares any; `data_status` says "
            "whether the output could be read."
        ),
        responses={
            200: openapi.Response("The publication's data, structure only", OrganizationReviewPreviewSerializer),
            403: "Caller does not hold dataspace_manager, or none of their organizations takes part",
            404: "Publication not found, not in the caller's tenants, or not waiting for organization review",
            409: "Caller belongs to more than one organization",
        },
    )
    def get(self, request, publication_id):
        keycloak_user_id = get_current_user_id(request)
        if not keycloak_user_id:
            return Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

        # The queue's own refusal and filter, so the preview never shows what
        # the queue hides.
        refusal = _refuse_scope_not_taking_part(*IsTenantDataspaceManager.caller_group_scope(request), keycloak_user_id)
        if refusal is not None:
            return refusal

        publication = (
            IsTenantDataspaceManager.scope_to_caller_tenants(
                request,
                DataspacePublication.objects.select_related("data_product__domain", "sovereign_tenant"),
            )
            .filter(SovereignTenant.takes_part_q("sovereign_tenant"))
            .filter(pk=publication_id, status=DataspacePublication.Status.PENDING_APPROVAL)
            .first()
        )
        if publication is None:
            return Response({"error": "Publication not found."}, status=status.HTTP_404_NOT_FOUND)
        self.check_object_permissions(request, publication)

        return Response(OrganizationReviewPreviewSerializer(organization_stage_preview(publication)).data)


_PAGE = 100
_NOT_GRANTABLE_REASON = (
    "The member belongs to more than one organization, so a dataspace role cannot be given to them. "
    "It can still be removed."
)
_NOT_JOINED = "Your organization has not joined the dataspace yet, so no dataspace role can be given."
_SUSPENDED_NO_ROLE = "Your organization's dataspace access is suspended, so no dataspace role can be given."
_MANAGER_IS_AUTOMATIC = (
    "The Dataspace Manager role is given automatically to the organization admin. It cannot be given by hand."
)
_OWN_MANAGER_ROLE_IS_KEPT = (
    "The organization admin keeps the Dataspace Manager role. You cannot take it away from yourself."
)
_NOT_A_MANAGER_HOLDER = (
    "The Dataspace Manager role can only be removed from a team admin or someone who still holds it."
)


# Why an organization does not take part in the dataspace (SPEED-1581), as the audit reason and in the logs. A
# suspended tenant is told apart from one that never joined, or was removed, so its members learn what happened.
TENANT_SUSPENDED = "tenant_suspended"
ORGANIZATION_NOT_JOINED = "organization_not_joined"

_CALLER_SUSPENDED = "Your organization's dataspace access is suspended."
_CALLER_NOT_JOINED = "Your organization has not joined the dataspace."


def _not_taking_part(tenant):
    """Why this tenant does not take part in the dataspace, or ``None`` when it does.

    ``None`` stands for a tenant that does not exist, which is what a removed tenant leaves behind.
    """
    if tenant is not None and tenant.takes_part:
        return None
    if tenant is not None and tenant.is_suspended:
        return TENANT_SUSPENDED
    return ORGANIZATION_NOT_JOINED


def _refuse_caller_tenant(tenant, user_id):
    """A 403 for a caller whose own tenant does not take part in the dataspace, or ``None`` (SPEED-1581)."""
    reason = _not_taking_part(tenant)
    if reason is None:
        return None
    logger.warning("dataspace DENIED: user=%s tenant=%s reason=%s", user_id, getattr(tenant, "id", None), reason)
    message = _CALLER_SUSPENDED if reason == TENANT_SUSPENDED else _CALLER_NOT_JOINED
    return Response({"error": message}, status=status.HTTP_403_FORBIDDEN)


def _publication_tenant_refusal(reason, verb):
    """The message for a publication whose tenant does not take part, e.g. ``verb="decided"``."""
    if reason == TENANT_SUSPENDED:
        return f"Your organization's dataspace access is suspended, so this publication cannot be {verb}."
    return f"Your organization has not joined the dataspace, so this publication cannot be {verb}."


def _refuse_scope_not_taking_part(group_ids, group_names, user_id):
    """A 403 for a manager none of whose organizations takes part in the dataspace, or ``None``.

    The manager lists are scoped to every organization the caller belongs to, and only publications of tenants that
    take part are listed. A caller with no tenant that takes part is refused as drafting refuses them, rather than
    shown an empty list that would read as "nothing is waiting": with the suspension reason when one of their
    tenants is suspended, and as not joined otherwise (no tenant, a removed one, or one still in setup).

    No organization read at all (Keycloak unreachable, or none) keeps the empty list, which fails closed.
    """
    if not group_ids and not group_names:
        return None
    tenants = tenants_in_scope(group_ids, group_names)
    if tenants.taking_part().exists():
        return None
    reason = TENANT_SUSPENDED if tenants.suspended().exists() else ORGANIZATION_NOT_JOINED
    logger.warning("dataspace DENIED: user=%s reason=%s", user_id, reason)
    message = _CALLER_SUSPENDED if reason == TENANT_SUSPENDED else _CALLER_NOT_JOINED
    return Response({"error": message}, status=status.HTTP_403_FORBIDDEN)


def _organization_tenants(organization):
    """The organization's sovereign tenants, matched as drafting matches them.

    The tenant linked to the organization's group, or, for tenants provisioned before the group link existed, the one
    with the organization's name.
    """
    organization_id = str(organization.get("id") or "")
    if organization_id:
        linked = SovereignTenant.objects.filter(keycloak_group_id=organization_id)
        if linked.exists():
            return linked
    return SovereignTenant.objects.filter(keycloak_group_id="", org_name=str(organization.get("name") or ""))


def organization_has_joined(organization):
    """Whether the organization has joined the dataspace: its sovereign tenant takes part (SPEED-1581)."""
    return _organization_tenants(organization).taking_part().exists()


def _organization_not_joined(organization):
    """The audit reason and the message for an organization that has not joined: suspended, or never joined."""
    if _organization_tenants(organization).suspended().exists():
        return TENANT_SUSPENDED, _SUSPENDED_NO_ROLE
    return ORGANIZATION_NOT_JOINED, _NOT_JOINED


def _find_group(admin, group_id):
    """The group, or ``None`` when it does not exist. Any other failure is raised, so it is not mistaken for 'not found'."""
    try:
        return admin.get_group(group_id)
    except KeycloakGetError as exc:
        if getattr(exc, "response_code", None) == 404:
            return None
        raise


def _identity_provider_unavailable():
    return Response(
        {"error": "The identity provider could not be read. Try again."}, status=status.HTTP_503_SERVICE_UNAVAILABLE
    )


def _all_pages(fetch):
    """Every row of a Keycloak list that is read a page at a time.

    A page that adds nothing new ends the loop, so a source that ignores the paging can never loop forever.
    """
    rows, seen, first = [], set(), 0
    while True:
        page = fetch({"first": first, "max": _PAGE}) or []
        fresh = [row for row in page if row.get("id") not in seen]
        if not fresh:
            return rows
        seen.update(row.get("id") for row in fresh)
        rows.extend(fresh)
        if len(page) < _PAGE:
            return rows
        first += _PAGE


def _recorded_team_admins(admin, organization):
    """The people recorded as admin of a team of this organization, with the teams they administer.

    A team's admin is the id recorded on the team's own group (the fourth value of its ``team_admin``
    attribute), the same source the team endpoints trust, and not whoever holds the realm role. Teams are the
    organization's sub-groups at any depth, as in the teams list. Returns ``{user_id: [team names]}``. Raises
    when Keycloak cannot be read, so callers fail closed.
    """
    team_admins = {}

    def visit(teams):
        for team in teams or []:
            if team.get("id"):
                group = admin.get_group(team["id"]) or {}
                recorded = (group.get("attributes") or {}).get("team_admin") or []
                if len(recorded) >= 4 and recorded[3]:
                    team_admins.setdefault(str(recorded[3]), []).append(str(team.get("name") or ""))
            visit(team.get("subGroups"))

    visit(organization.get("subGroups"))
    return team_admins


def _person_row(user_id, user, *, teams, team_admin, is_self, user_holders, manager_holders, not_joined, scope):
    first_name = str(user.get("firstName") or "").strip()
    last_name = str(user.get("lastName") or "").strip()
    username = str(user.get("username") or "")
    # Giving a role is refused for an organization that has not joined and for someone in several organizations.
    # Taking a role away is always allowed.
    in_one_organization = len(scope) <= 1
    row = {
        "user_id": user_id,
        "name": f"{first_name} {last_name}".strip() or username,
        "username": username,
        "email": str(user.get("email") or ""),
        "teams": teams,
        "team_admin": team_admin,
        "self": is_self,
        DATASPACE_USER_ROLE: user_id in user_holders,
        DATASPACE_MANAGER_ROLE: user_id in manager_holders,
        "can_grant": not not_joined and in_one_organization,
        "can_remove": True,
    }
    # ``reason_code`` is stable, so the screen shows the reason in the viewer's language; ``reason`` is its English text.
    if not_joined:
        row["reason_code"], row["reason"] = not_joined
    elif not in_one_organization:
        row["reason_code"], row["reason"] = "member_in_multiple_organizations", _NOT_GRANTABLE_REASON
    return row


def _team_admin_rows(admin, organization, actor_id, not_joined):
    """The organization admin themselves and the organization's team admins, with the dataspace roles each holds.

    The organization admin sees their team admins and themselves, nothing below that. Someone who still holds the
    Dataspace Manager role here but is neither is listed too, so it can be taken away. A team's recorded admin who
    no longer exists in Keycloak is left out. Raises when Keycloak cannot be read, so the caller answers 503 and
    never a partial list. Who holds each role is read once, not once per person. ``not_joined`` is the reason no role
    can be given in an organization that has not joined, as ``(reason_code, message)``, or ``None`` when it has.
    """
    organization_path = str(organization.get("path") or "")
    team_admins = _recorded_team_admins(admin, organization)
    manager_holders = {
        member["id"]: member for member in _all_pages(lambda q: admin.get_realm_role_members(DATASPACE_MANAGER_ROLE, q))
    }
    user_holders = {
        member["id"]: member for member in _all_pages(lambda q: admin.get_realm_role_members(DATASPACE_USER_ROLE, q))
    }
    organizations = admin.get_groups() or []

    people = {}
    for user_id, teams in team_admins.items():
        user = manager_holders.get(user_id) or user_holders.get(user_id)
        if user is None:
            try:
                user = admin.get_user(user_id)
            except KeycloakGetError as exc:
                if getattr(exc, "response_code", None) == 404:
                    continue
                raise
        people[user_id] = (user, sorted(teams))
    if actor_id not in people:
        people[actor_id] = (manager_holders.get(actor_id) or user_holders.get(actor_id) or admin.get_user(actor_id), [])
    for user_id, user in manager_holders.items():
        if user_id in people:
            continue
        scope = _organization_scope(admin, user_id, organizations)
        if scope is None:
            raise RuntimeError("the member's organizations could not be read")
        if organization_path in scope:
            people[user_id] = (user, [])

    rows = []
    for user_id, (user, teams) in people.items():
        scope = _organization_scope(admin, user_id, organizations)
        if scope is None:
            raise RuntimeError("the member's organizations could not be read")
        rows.append(
            _person_row(
                user_id,
                user,
                teams=teams,
                team_admin=user_id in team_admins,
                is_self=user_id == actor_id,
                user_holders=user_holders,
                manager_holders=manager_holders,
                not_joined=not_joined,
                scope=scope,
            )
        )

    # The organization admin first, then the others by name.
    rows.sort(key=lambda row: (not row["self"], row["name"].lower(), row["user_id"]))
    return rows


def _audit_resource_id(target_user_id, actor_id):
    """The audit row's resource: the target when it is a UUID, else the actor.

    ``audit_logger.log_event`` drops a row whose ``resource_id`` is not a UUID, so a refusal
    naming a malformed target would leave no row at all. The serializer rejects such a body,
    but the branch that audits an out-of-scope role reads the raw request, where the target is
    unvalidated.
    """
    candidate = str(target_user_id) if target_user_id is not None else ""
    try:
        UUID(candidate)
    except (ValueError, AttributeError, TypeError):
        return actor_id
    return candidate


class DataspaceRoleGrantsView(APIView):
    """Grants or revokes a tenant's additive dataspace roles.

    The authority to hand the roles out is the administrator recorded on the
    target organization itself. ``organization_admin`` is a realm role global
    to the user, so holding it *and* belonging to some other organization is
    not administration of that organization (SPEED-995 review); the recorded
    ``organization_admin`` attribute of the group named in the request is
    what decides, exactly as ``may_create_team_in_org`` reads it.

    The target must belong to that organization, either directly or through
    one of its teams (``/organization/team`` paths). Granting a role is
    refused (409) for an organization that has not joined the dataspace, or
    whose dataspace access is suspended (SPEED-1581), and for a member of
    several organizations: the dataspace roles are realm roles, so a grant
    for one organization would take effect in every organization the member
    belongs to. Taking a role away is always allowed,
    since it only removes authority.

    The Dataspace Manager role is given automatically to the organization
    admin (SPEED-1445): it is never given by hand, to anyone, and the
    organization admin cannot take it away from themselves. It can still be
    taken from anyone else who holds it.

    Everything fails closed: an unreachable Keycloak means the caller cannot
    be confirmed as the recorded administrator or the member's organizations
    cannot be read, both of which are refused. An organization that does not
    exist, a caller who does not administer it and a member who does not
    belong to it all get the same 404, so the endpoint cannot be used to
    probe another tenant. Every refusal is written to the audit log.
    """

    permission_classes = [IsKeycloakAuthenticated]
    keycloak_scopes = {"GET": "dataspace-role:update", "POST": "dataspace-role:update"}

    def _audit_denied(
        self,
        actor_id,
        *,
        target_user_id=None,
        organization_id=None,
        organization_verified=False,
        role_name=None,
        action=None,
        reason,
    ):
        metadata = {
            "reason": reason,
            "organization_id": organization_id,
            "target_user_id": target_user_id,
            "role": role_name,
            "action": action,
        }
        # ``organization_id`` is the request's word. This marker is written only when the group was found, so the
        # reader can show the row to that organization's admin and keep unchecked ids (and rows from before the
        # marker) out. It stays off when the lookup failed: an outage must not be pinned on an organization.
        if organization_verified:
            metadata["organization_verified"] = True
        audit_logger.log_event(
            event_type="DATASPACE_ROLE_CHANGE_DENIED",
            resource_type="user",
            resource_id=_audit_resource_id(target_user_id, actor_id),
            user_id=actor_id,
            metadata=metadata,
        )

    def _refuse(self, actor_id, target_user_id, organization_id, role_name, action, reason, message):
        logger.warning(
            "dataspace-role DENIED: actor=%s target=%s organization=%s reason=%s",
            actor_id,
            target_user_id,
            organization_id,
            reason,
        )
        self._audit_denied(
            actor_id,
            target_user_id=target_user_id,
            organization_id=organization_id,
            role_name=role_name,
            action=action,
            reason=reason,
        )
        return Response({"error": message}, status=status.HTTP_409_CONFLICT)

    @swagger_auto_schema(
        operation_summary="List the organization admin and their team admins with their dataspace roles",
        tags=["Dataspace"],
        operation_description=(
            "Returns the organization admin themselves and the team admins of the organization's teams, with whether "
            "each holds `dataspace_user` and `dataspace_manager`, plus anyone who still holds the manager role here "
            "but is neither, so it can be taken away. Nothing below the team admins is listed. Only the "
            "organization's recorded admin may ask. `organization_joined` says whether the organization has joined "
            "the dataspace, and `organization_suspended` whether it has not because its dataspace access is "
            "suspended. Each row says whether a role can be given (`can_grant`) and removed (`can_remove`), and "
            "when it cannot be given, why: `reason_code` (`organization_not_joined`, `tenant_suspended` or "
            "`member_in_multiple_organizations`) with its English text in `reason`."
        ),
        manual_parameters=[
            openapi.Parameter(
                "organization_id", openapi.IN_QUERY, description="The organization group id.", type=openapi.TYPE_STRING
            )
        ],
        responses={
            200: openapi.Response("The organization admin, the team admins and the dataspace roles they hold"),
            400: "organization_id is missing",
            404: "Unknown organization, or the caller is not its recorded admin",
            503: "The identity provider could not be read; no partial list is returned",
        },
    )
    def get(self, request):
        actor_id = get_current_user_id(request)
        if not actor_id:
            return Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

        organization_id = str(request.query_params.get("organization_id") or "").strip()
        if not organization_id:
            return Response(
                {"organization_id": ["This query parameter is required."]}, status=status.HTTP_400_BAD_REQUEST
            )

        try:
            keycloak_admin = get_keycloak_admin()
            organization = _find_group(keycloak_admin, organization_id)
        except Exception:
            logger.exception(
                "dataspace-role list FAILED: actor=%s organization=%s lookup failed", actor_id, organization_id
            )
            return _identity_provider_unavailable()

        # The same test as for a change: the organization's own recorded admin. Anyone else, and an
        # organization that does not exist, get the same answer, so this cannot be used to probe.
        if not organization or get_recorded_organization_admin_id(organization) != actor_id:
            logger.warning(
                "dataspace-role list DENIED: actor=%s organization=%s reason=not_organization_admin_of_target",
                actor_id,
                organization_id,
            )
            self._audit_denied(
                actor_id,
                organization_id=organization_id,
                organization_verified=bool(organization),
                action="list",
                reason="not_organization_admin_of_target",
            )
            return Response({"error": "Organization not found."}, status=status.HTTP_404_NOT_FOUND)

        joined = organization_has_joined(organization)
        not_joined = None if joined else _organization_not_joined(organization)
        try:
            members = _team_admin_rows(keycloak_admin, organization, actor_id, not_joined)
        except Exception:
            logger.exception("dataspace-role list FAILED: actor=%s organization=%s", actor_id, organization_id)
            return _identity_provider_unavailable()

        return Response(
            {
                "organization_id": organization_id,
                "organization_name": str(organization.get("name") or ""),
                "organization_joined": joined,
                # Not joined because the host suspended the tenant, rather than never joined or removed (SPEED-1581).
                "organization_suspended": bool(not_joined) and not_joined[0] == TENANT_SUSPENDED,
                "members": members,
            }
        )

    def post(self, request):
        actor_id = get_current_user_id(request)
        if not actor_id:
            return Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

        if ORGANIZATION_ADMIN_ROLE not in caller_roles(request):
            logger.warning("dataspace-role DENIED: actor=%s reason=not_organization_admin", actor_id)
            self._audit_denied(actor_id, reason="not_organization_admin")
            return Response(
                {"error": "Only an organization admin can grant or revoke dataspace roles."},
                status=status.HTTP_403_FORBIDDEN,
            )

        body = DataspaceRoleGrantSerializer(data=request.data)
        if not body.is_valid():
            # The refused attempt most worth a row: a request to hand out a
            # role outside the dataspace. A malformed body
            # stays unaudited; only a well-formed role that is out of scope is
            # recorded, so the actor and the attempted role are both known.
            raw = request.data if hasattr(request.data, "get") else {}
            raw_role = raw.get("role")
            if raw_role and raw_role not in DATASPACE_ROLE_CHOICES:
                target = raw.get("user_id")
                org = raw.get("organization_id")
                raw_action = raw.get("action")
                self._audit_denied(
                    actor_id,
                    target_user_id=target if isinstance(target, str) else None,
                    organization_id=org if isinstance(org, str) else None,
                    role_name=str(raw_role),
                    action=raw_action if isinstance(raw_action, str) else None,
                    reason="role_outside_dataspace",
                )
            return Response(body.errors, status=status.HTTP_400_BAD_REQUEST)

        organization_id = body.validated_data["organization_id"].strip()
        target_user_id = str(body.validated_data["user_id"])
        role_name = body.validated_data["role"]
        action = body.validated_data["action"]

        try:
            keycloak_admin = get_keycloak_admin()
            organization = keycloak_admin.get_group(organization_id)
        except Exception:
            logger.exception("dataspace-role FAILED: actor=%s organization=%s lookup failed", actor_id, organization_id)
            organization = None

        # The organization's own recorded administrator, not the global realm
        # role and not membership: a member who administers a different
        # organization must not pass here (SPEED-995 review).
        if not organization or get_recorded_organization_admin_id(organization) != actor_id:
            logger.warning(
                "dataspace-role DENIED: actor=%s target=%s organization=%s reason=not_organization_admin_of_target",
                actor_id,
                target_user_id,
                organization_id,
            )
            self._audit_denied(
                actor_id,
                target_user_id=target_user_id,
                organization_id=organization_id,
                # ``organization`` is None both when the group does not exist and when the lookup failed, so a found
                # group is the only case that is marked.
                organization_verified=bool(organization),
                role_name=role_name,
                action=action,
                reason="not_organization_admin_of_target",
            )
            return Response({"error": "Organization or member not found."}, status=status.HTTP_404_NOT_FOUND)

        member_organizations = _organization_scope(keycloak_admin, target_user_id)
        organization_path = str(organization.get("path") or "")
        if member_organizations is None or organization_path not in member_organizations:
            logger.warning(
                "dataspace-role DENIED: actor=%s target=%s organization=%s reason=member_out_of_scope",
                actor_id,
                target_user_id,
                organization_id,
            )
            self._audit_denied(
                actor_id,
                target_user_id=target_user_id,
                organization_id=organization_id,
                role_name=role_name,
                action=action,
                reason="member_out_of_scope",
            )
            return Response({"error": "Organization or member not found."}, status=status.HTTP_404_NOT_FOUND)

        # Granting is refused for an organization that has not joined the dataspace and for a member of several
        # organizations (the roles are realm roles, so a grant here would also take effect in the others). Taking a
        # role away is always allowed: it only removes authority, so it cannot carry anything into another
        # organization, and a holder who joined a second organization after the grant can still be demoted.
        # The Dataspace Manager role is the organization admin's, given automatically (SPEED-1445): nobody gives it
        # by hand, and the organization admin cannot take it away from themselves. It can still be taken from
        # anyone else who holds it (a team admin who held it before this model).
        if role_name == DATASPACE_MANAGER_ROLE:
            if action == "grant":
                return self._refuse(
                    actor_id,
                    target_user_id,
                    organization_id,
                    role_name,
                    action,
                    "manager_role_is_automatic",
                    _MANAGER_IS_AUTOMATIC,
                )
            if target_user_id == actor_id:
                return self._refuse(
                    actor_id,
                    target_user_id,
                    organization_id,
                    role_name,
                    action,
                    "own_manager_role_is_kept",
                    _OWN_MANAGER_ROLE_IS_KEPT,
                )

        if action == "grant":
            if not organization_has_joined(organization):
                reason, message = _organization_not_joined(organization)
                return self._refuse(actor_id, target_user_id, organization_id, role_name, action, reason, message)
            if len(member_organizations) > 1:
                return self._refuse(
                    actor_id,
                    target_user_id,
                    organization_id,
                    role_name,
                    action,
                    "member_in_multiple_organizations",
                    _NOT_GRANTABLE_REASON,
                )

        # Taking the manager role from someone else: only from the organization's team admins or whoever still holds
        # it, so an ordinary member is not "demoted" from a role they never had. Dataspace User can be given to or
        # taken from any member of the organization.
        if role_name == DATASPACE_MANAGER_ROLE and action == "revoke":
            try:
                team_admins = _recorded_team_admins(keycloak_admin, organization)
                holds_it = target_user_id in team_admins or any(
                    member["id"] == target_user_id
                    for member in _all_pages(lambda q: keycloak_admin.get_realm_role_members(DATASPACE_MANAGER_ROLE, q))
                )
            except Exception:
                logger.exception(
                    "dataspace-role FAILED: actor=%s target=%s organization=%s team admins unreadable",
                    actor_id,
                    target_user_id,
                    organization_id,
                )
                return _identity_provider_unavailable()
            if not holds_it:
                return self._refuse(
                    actor_id,
                    target_user_id,
                    organization_id,
                    role_name,
                    action,
                    "target_not_a_manager_holder",
                    _NOT_A_MANAGER_HOLDER,
                )

        try:
            realm_role = keycloak_admin.get_realm_role(role_name)
            if action == "grant":
                keycloak_admin.assign_realm_roles(target_user_id, roles=[realm_role])
            else:
                keycloak_admin.delete_realm_roles_of_user(target_user_id, [realm_role])
        except Exception:
            logger.exception(
                "dataspace-role FAILED: actor=%s target=%s role=%s action=%s",
                actor_id,
                target_user_id,
                role_name,
                action,
            )
            return Response(
                {"error": "The dataspace role could not be updated."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        audit_logger.log_event(
            event_type=_EVENT_TYPE_FOR_ROLE_ACTION[action],
            resource_type="user",
            resource_id=target_user_id,
            user_id=actor_id,
            metadata={
                "role": role_name,
                "action": action,
                "organization_id": organization_id,
                "target_user_id": target_user_id,
            },
        )

        return Response(
            {
                "organization_id": organization_id,
                "user_id": target_user_id,
                "role": role_name,
                "action": action,
            }
        )


# ---------------------------------------------------------------------------
# Drafting, editing and submitting a publication (SPEED-1267)
#
# The caller drafts for a product of their own team, inside their own tenant.
# Both the drafter identity and the tenant come from the signed-in person,
# never from the request body. Every draft carries structured rules, each
# recording its author; the ODRL policy_content built from them never does.
# ---------------------------------------------------------------------------

# One UMA scope covers the drafting surface: the eligible products list,
# create, edit, submit, withdraw and discard. It is granted to dataspace_user
# only, and every view still re-checks the role and ownership.
DATASPACE_DRAFTING_SCOPE = "dataspace-publication:draft"
# Reading the organization's publications (list and detail): the user who
# drafts and the manager who oversees them alike. Read only; a manager still
# drafts nothing (ADR 2026-09-24 §2, SPEED-2223).
DATASPACE_PUBLICATION_VIEW_SCOPE = "dataspace-publication:view"
# Reading what the organization is configured with: held by the user and the manager alike.
DATASPACE_CONFIG_READ_SCOPE = "dataspace-config:read"

# How a publication in each state is announced to the caller.
_DRAFTING_EVENT_TYPES = {
    "created": "DATASPACE_PUBLICATION_DRAFT_CREATED",
    "submitted": "DATASPACE_PUBLICATION_SUBMITTED",
    "discarded": "DATASPACE_PUBLICATION_DRAFT_DISCARDED",
    "withdrawn": "DATASPACE_PUBLICATION_WITHDRAWN",
}

# Non-draft publications of the caller's tenant are visible to every
# dataspace_user of that tenant; drafts only to their drafter. A publication a
# team reviewer sent back (changes_requested) is the tenant's like any other
# once it has been submitted (SPEED-1274).
_NON_DRAFT_STATUSES = (
    DataspacePublication.Status.PENDING_TEAM_REVIEW,
    DataspacePublication.Status.CHANGES_REQUESTED,
    DataspacePublication.Status.PENDING_APPROVAL,
    DataspacePublication.Status.APPROVED,
    DataspacePublication.Status.DATASPACE_REFUSED,
    DataspacePublication.Status.REJECTED,
    DataspacePublication.Status.REVOKED,
    DataspacePublication.Status.WITHDRAWN,
)

# The drafter edits and submits a publication in either of these the same way.
# Discarding stays draft-only: a publication that has been submitted once is on
# the record and is not deleted.
_EDITABLE_STATUSES = (
    DataspacePublication.Status.DRAFT,
    DataspacePublication.Status.CHANGES_REQUESTED,
)

# The drafter may take back a submitted publication while it is still inside
# the Prepare tier, which the ADR calls internal and reversible (ADR 2026-09-24
# §3): waiting for the team's decision, or sent back by a reviewer (the team's
# or, since SPEED-1285, the organization's). Both statuses are
# open, and nobody but the drafter can move them on (only the team admin
# decides, only pending_team_review, and never when the team has no recorded
# admin), so without this a drafter who walks away blocks the
# product/dataspace pair for good (SPEED-1274 review). It goes to the terminal
# ``withdrawn`` status rather than being deleted, so the publication and its
# team decisions stay on the record. Once it reaches organization review
# (pending_approval) it is the dataspace_manager's to decide.
_WITHDRAWABLE_STATUSES = (
    DataspacePublication.Status.PENDING_TEAM_REVIEW,
    DataspacePublication.Status.CHANGES_REQUESTED,
)

# A product/dataspace pair may have at most one publication still in play.
# The open statuses live on the model (DataspacePublication.OPEN_STATUSES),
# shared with the partial unique constraint, so the view's conflict check and
# the unique index can never disagree.
_OPEN_PUBLICATION_CONFLICT = (
    "A publication for this data product and dataspace is already a draft, under review or approved."
)

_NO_RULES_TO_SUBMIT = "Add at least one rule before submitting the publication."


def _has_open_publication(*, data_product, dataspace_id, exclude_pk=None):
    """True when the pair already has an open publication.

    The model's partial unique constraint is not tenant-scoped, so this check
    is not either: a legacy row with no tenant still occupies the pair and
    must answer 409 here rather than fail at save time (SPEED-1267 review).
    Both the create and the edit path use it: the edit path excludes the row
    being edited, so keeping a draft on its own pair is not a conflict while
    moving it onto a pair that already has one is (SPEED-1267 review).
    """
    queryset = DataspacePublication.objects.filter(
        data_product=data_product,
        dataspace_id=dataspace_id,
        status__in=DataspacePublication.OPEN_STATUSES,
    )
    if exclude_pk is not None:
        queryset = queryset.exclude(pk=exclude_pk)
    return queryset.exists()


class PublishEligibilityError(Exception):
    """A refusal with the HTTP status and message the endpoint answers with."""

    def __init__(self, status_code, detail):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def _require_dataspace_user(request):
    """Return a 403 response unless the caller holds ``dataspace_user``.

    The role comes from the additive ``roles`` list, never the single primary
    ``role`` field, so a person who also holds ``organization_admin`` can
    draft (ADR 2026-09-24 §2).
    """
    if DATASPACE_USER_ROLE not in caller_roles(request):
        return Response(
            {"error": "You do not hold the dataspace_user role for any tenant."},
            status=status.HTTP_403_FORBIDDEN,
        )
    return None


class AmbiguousTenantError(Exception):
    """More than one sovereign tenant is linked to one organization's group."""

    message = "More than one tenant is linked to your organization; the tenant cannot be determined."


def _sovereign_tenant_for_organization(organization):
    """The sovereign tenant of an organization's Keycloak group, or ``None``.

    Raises ``AmbiguousTenantError`` when more than one tenant is linked to the
    group: ``keycloak_group_id`` is indexed but not unique, and two tenants on
    one organization is a data error (only an admin or a direct write can make
    one), so every caller refuses rather than binding the caller to either of
    them. ``org_name`` is unique, so the name fallback cannot be ambiguous.
    """
    tenant = None
    organization_id = str(organization.get("id") or "")
    if organization_id:
        linked = list(SovereignTenant.objects.filter(keycloak_group_id=organization_id)[:2])
        if len(linked) > 1:
            logger.error("more than one sovereign tenant is linked to organization %s", organization_id)
            raise AmbiguousTenantError(organization_id)
        tenant = linked[0] if linked else None
    if tenant is None:
        # Tenants provisioned before the group link existed are matched by
        # name, the same fallback the approval queries use.
        tenant = (
            SovereignTenant.objects.filter(keycloak_group_id="", org_name=str(organization.get("name") or ""))
            .order_by("created_at")
            .first()
        )
    return tenant


def _resolve_caller_tenant(request):
    """Resolve the single sovereign tenant the caller drafts for.

    Returns ``(tenant, error_response)``. The tenant comes from the signed-in
    person's organization, never from the request body. A caller in more than
    one organization is refused with a 409, as the role-grant endpoint does:
    a realm identity cannot be attributed to an ambiguous tenant. An
    organization linked to more than one sovereign tenant is refused with a
    409 for the same reason. A caller in no organization, or whose
    organization's tenant does not take part in the dataspace (none, or one
    that is suspended: SPEED-1581), is refused with a 403, and Keycloak being
    unreadable fails closed the same way.

    The organization is read from the caller's group paths, direct or through
    a team, as the team-review endpoints and the role-grant targets read it
    (ADR 2026-09-24 §2: a member "of that organization or of one of its
    teams"). The app records a team admin, and a member invited to a team, in
    the team's group only (``TeamsView.post``, invitation acceptance), and a
    drafter always drafts for a product of one of their teams, so reading
    direct membership only refused exactly the people the drafting flow is
    for (SPEED-1274 testing). It widens nothing else: drafting still needs
    ``dataspace_user``, and the product's team must be one of the caller's
    teams inside this tenant.
    """
    keycloak_user_id = get_current_user_id(request)
    if not keycloak_user_id:
        return None, Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

    try:
        groups = _organization_groups(get_keycloak_admin(), keycloak_user_id)
    except Exception:
        groups = None
    if groups is None:
        return None, Response(
            {"error": "Your organization could not be resolved."},
            status=status.HTTP_403_FORBIDDEN,
        )

    # _organization_groups already leaves out the Governance Group, which is a
    # top-level group but not an organization, so membership of it never
    # makes the caller's tenant ambiguous.
    organizations = list(groups.values())
    if len(organizations) > 1:
        return None, Response(
            {
                "error": (
                    "You belong to more than one organization; a publication cannot be drafted for an ambiguous tenant."
                )
            },
            status=status.HTTP_409_CONFLICT,
        )
    if not organizations:
        return None, Response(
            {"error": "You do not belong to an organization."},
            status=status.HTTP_403_FORBIDDEN,
        )

    try:
        tenant = _sovereign_tenant_for_organization(organizations[0])
    except AmbiguousTenantError:
        return None, Response({"error": AmbiguousTenantError.message}, status=status.HTTP_409_CONFLICT)
    refusal = _refuse_caller_tenant(tenant, keycloak_user_id)
    if refusal is not None:
        return None, refusal
    return tenant, None


def _caller_team_ids(request):
    """The Keycloak team group ids the caller belongs to, from the middleware."""
    current_user = get_current_user(request) or {}
    return {str(team_id) for team_id in (current_user.get("teams") or [])}


def _publishable_access_types():
    """The access types a product may carry to be drafted from.

    Read straight from the setting, whose default lives in ``settings.py``.
    An explicit empty setting means nothing is publishable, rather than
    silently falling back to the default.
    """
    return set(settings.DATASPACE_PUBLISHABLE_ACCESS_TYPES)


def _get_product_or_error(product_id):
    product = DataProduct.objects.select_related("domain").filter(pk=product_id).first()
    if product is None:
        raise PublishEligibilityError(status.HTTP_404_NOT_FOUND, "Data product not found.")
    return product


def _assert_product_is_publishable(product, *, tenant, team_ids):
    """Refuse a product that cannot be published by this caller.

    The owning team and the tenant are checked first and answer the same 404
    as a missing product, so another team's or another organization's product
    stays hidden. A product of the caller's own team and tenant whose access
    type is not publishable is refused with a 400 naming the access type,
    because that product exists and the caller may see it.
    """
    try:
        product_team_id = str(product.team_id)
    except Exception:
        product_team_id = ""
    if product.organization != tenant.org_name or product_team_id not in team_ids:
        raise PublishEligibilityError(status.HTTP_404_NOT_FOUND, "Data product not found.")

    allowed = _publishable_access_types()
    if product.access_type not in allowed:
        raise PublishEligibilityError(
            status.HTTP_400_BAD_REQUEST,
            (
                f"Data product access type '{product.access_type}' cannot be published into a dataspace. "
                f"Allowed access types: {', '.join(sorted(allowed))}."
            ),
        )
    return product


def _get_owned_draft(publication_id, tenant, keycloak_user_id, *, for_update=False):
    """Return the caller's own draft in the caller's tenant, or raise a 404.

    Scoping the lookup to the tenant and the drafter makes another tenant's
    and another person's publication indistinguishable from a missing one.

    ``for_update`` locks the publication row for the duration of the caller's
    transaction, so an edit and a submit of the same draft cannot interleave.
    It must only be used inside ``transaction.atomic()``.
    """
    queryset = DataspacePublication.objects.select_related("data_product", "sovereign_tenant").filter(
        pk=publication_id,
        sovereign_tenant=tenant,
        published_by_keycloak_id=keycloak_user_id,
    )
    if for_update:
        queryset = queryset.select_for_update(of=("self",))
    publication = queryset.first()
    if publication is None:
        raise PublishEligibilityError(status.HTTP_404_NOT_FOUND, "Publication not found.")
    return publication


def _get_visible_publication(publication_id, tenant, keycloak_user_id):
    """The caller's tenant's publication, with drafts visible to the drafter only."""
    publication = (
        DataspacePublication.objects.select_related("data_product", "sovereign_tenant")
        .filter(sovereign_tenant=tenant, pk=publication_id)
        .filter(
            Q(
                status=DataspacePublication.Status.DRAFT,
                published_by_keycloak_id=keycloak_user_id,
            )
            | Q(status__in=_NON_DRAFT_STATUSES)
        )
        .first()
    )
    if publication is None:
        raise PublishEligibilityError(status.HTTP_404_NOT_FOUND, "Publication not found.")
    return publication


def _rebuild_policy_content(publication):
    """Build policy_content from the structured rules, without ids or authorship."""
    publication.policy_content = build_policy_content(
        asset_id=publication.asset_id,
        rules=publication.rules,
    )


TEAM_REVIEW_SKIPPED_DRAFTER_IS_TEAM_ADMIN = "drafter_is_team_admin"

_NO_RECORDED_TEAM_ADMIN = (
    "The data product's team has no recorded team admin, so nobody can make the team review decision. "
    "Ask your organization admin to record a team admin for the team, or to switch team review off."
)

# The answer of _read_recorded_team_admin when the team cannot be read.
_TEAM_UNREADABLE = object()


def _read_recorded_team_admin(publication):
    """The recorded ``team_admin`` user id of the product's team.

    Returns the id, ``None`` (or an empty value) when the team was read and
    records no admin, or ``_TEAM_UNREADABLE`` when the team cannot be read.
    """
    team_id = _publication_team_id(publication)
    if not team_id:
        return _TEAM_UNREADABLE
    try:
        team = get_keycloak_admin().get_group(team_id)
    except Exception:
        logger.warning("submit: could not read team %s; keeping team review", team_id, exc_info=True)
        return _TEAM_UNREADABLE
    if not team:
        return _TEAM_UNREADABLE
    return get_recorded_team_admin_id(team)


def _next_status_after_submit(publication):
    """The stage a submitted draft (or a publication with requested changes) goes to.

    Returns ``(status, team_review_skipped)``, the second being the reason team
    review was skipped or ``None``. To the owning team's admin first when the
    publication's tenant has team review on, which is the default; straight to
    organization review when the tenant has switched it off, or when the
    drafter is the team's own recorded admin, since nobody else can make the
    team decision (ADR 2026-09-24 §4). Organization review itself always
    happens, and still refuses the drafter.

    A team that is read and records no admin at all has nobody to make the
    team decision either, but the ADR's skip covers only the drafter being
    that admin, and the gap is fixed by recording an admin. So the submit is
    refused with a 409 (``PublishEligibilityError``) and the publication stays
    with the drafter, instead of waiting in a stage nobody can see or decide
    (SPEED-1274 review). A team that cannot be read keeps team review: the
    review it might have needed is not skipped, and the drafter can withdraw
    the publication if it is never decided.
    """
    if not team_review_enabled(publication.sovereign_tenant):
        return DataspacePublication.Status.PENDING_APPROVAL, None
    recorded_admin = _read_recorded_team_admin(publication)
    if recorded_admin is _TEAM_UNREADABLE:
        return DataspacePublication.Status.PENDING_TEAM_REVIEW, None
    if not recorded_admin:
        raise PublishEligibilityError(status.HTTP_409_CONFLICT, _NO_RECORDED_TEAM_ADMIN)
    if _drafted_by(publication, recorded_admin):
        return DataspacePublication.Status.PENDING_APPROVAL, TEAM_REVIEW_SKIPPED_DRAFTER_IS_TEAM_ADMIN
    return DataspacePublication.Status.PENDING_TEAM_REVIEW, None


def _audit_publication_event(event_type, publication, keycloak_user_id, *, tenant, revision=None, **extra):
    audit_logger.log_event(
        event_type=event_type,
        resource_type="dataspace_publication",
        resource_id=publication.asset_id,
        user_id=keycloak_user_id,
        metadata={
            "dataspace_id": publication.dataspace_id,
            "data_product_id": str(publication.data_product_id),
            "sovereign_tenant": tenant.org_name,
            # The tenant's id, not its name: the activity list ties a deleted
            # publication's rows to a tenant by it, and a name can be renamed
            # or reused (SPEED-1468).
            "sovereign_tenant_id": str(tenant.id),
            "status": publication.status,
            "revision": publication.revision if revision is None else revision,
            **extra,
        },
    )


class DataspacesView(APIView):
    """Lists the dataspaces the caller's organization is part of.

    The publish wizard offers exactly these, and a draft for any other dataspace is refused (SPEED-1298).
    The list is the deployment's ``DATASPACE_IDS`` setting, the same for every tenant of the deployment.
    """

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"GET": DATASPACE_CONFIG_READ_SCOPE}

    @swagger_auto_schema(
        operation_summary="List the dataspaces my organization is part of",
        tags=["Dataspace"],
        operation_description="Readable by a dataspace_user or a dataspace_manager.",
        responses={200: openapi.Response("List of {id, label}")},
    )
    def get(self, request):
        if not _caller_roles(request).intersection({DATASPACE_USER_ROLE, DATASPACE_MANAGER_ROLE}):
            return Response(
                {"error": "You hold neither the dataspace_user nor the dataspace_manager role."},
                status=status.HTTP_403_FORBIDDEN,
            )
        return Response(configured_dataspaces())


class PublishableProductsView(APIView):
    """Lists the caller's products they may draft a publication for.

    Only products of the caller's own teams, in the caller's tenant, whose
    access type is in ``DATASPACE_PUBLISHABLE_ACCESS_TYPES``. Each product
    carries its existing publications per dataspace and their status, so the
    publish wizard can show "draft in X" or "live in Y".
    """

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"GET": DATASPACE_DRAFTING_SCOPE}

    @swagger_auto_schema(
        operation_summary="List the data products the caller can publish",
        tags=["Dataspace"],
        operation_description=(
            "Returns the caller's own teams' data products in their tenant whose access "
            "type is publishable, each with its existing publications per dataspace and "
            "their status. Drafts are shown only to their drafter."
        ),
        responses={
            200: openapi.Response("List of publishable data products", _PublishableProductSerializer(many=True))
        },
    )
    def get(self, request):
        denied = _require_dataspace_user(request)
        if denied is not None:
            return denied
        tenant, error = _resolve_caller_tenant(request)
        if error is not None:
            return error
        keycloak_user_id = get_current_user_id(request)

        team_ids = _caller_team_ids(request)
        allowed_access_types = _publishable_access_types()
        if team_ids and allowed_access_types:
            products = list(
                DataProduct.objects.filter(
                    team__id__in=sorted(team_ids),
                    organization=tenant.org_name,
                    access_type__in=sorted(allowed_access_types),
                )
                .select_related("domain")
                .order_by("name")
            )
        else:
            products = []

        product_ids = [product.id for product in products]
        publications = (
            DataspacePublication.objects.filter(
                data_product_id__in=product_ids,
                # Defence in depth: the products above are already scoped to
                # the caller's tenant, and so are the publications.
                sovereign_tenant=tenant,
            )
            .filter(
                Q(status=DataspacePublication.Status.DRAFT, published_by_keycloak_id=keycloak_user_id)
                | Q(status__in=_NON_DRAFT_STATUSES)
            )
            .order_by("published_at", "id")
        )
        publications_by_product = {}
        for publication in publications:
            publications_by_product.setdefault(publication.data_product_id, []).append(
                {
                    "id": publication.id,
                    "asset_id": str(publication.asset_id),
                    "dataspace_id": publication.dataspace_id,
                    "status": publication.status,
                    "revision": publication.revision,
                }
            )

        rows = [
            {
                "id": product.id,
                "name": product.name,
                "organization": product.organization,
                "access_type": product.access_type,
                "domain": product.domain.name if product.domain_id else None,
                "publications": publications_by_product.get(product.id, []),
            }
            for product in products
        ]
        return Response(_PublishableProductSerializer(rows, many=True).data)


class PublicationDraftsView(APIView):
    """Lists the caller's tenant publications and creates a draft.

    Drafts are visible only to their drafter; the tenant's other publications
    are visible to every ``dataspace_user`` and ``dataspace_manager`` of the
    tenant, the manager reading only (SPEED-2223). Creating needs
    ``dataspace_user`` and checks that the product belongs to one of the
    caller's teams in the caller's tenant and carries a publishable access
    type (SPEED-1267).
    """

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"GET": DATASPACE_PUBLICATION_VIEW_SCOPE, "POST": DATASPACE_DRAFTING_SCOPE}

    @swagger_auto_schema(
        operation_summary="List my tenant's publications",
        tags=["Dataspace"],
        operation_description=(
            "Returns the caller's tenant's publications. Drafts are visible only to their drafter. "
            "Readable by a dataspace_user or a dataspace_manager."
        ),
        responses={200: openapi.Response("List of publications", PublicationDraftSerializer(many=True))},
    )
    def get(self, request):
        denied = _require_dataspace_participant(request)
        if denied is not None:
            return denied
        tenant, error = _resolve_caller_tenant(request)
        if error is not None:
            return error
        keycloak_user_id = get_current_user_id(request)

        publications = list(
            DataspacePublication.objects.filter(sovereign_tenant=tenant)
            .filter(
                Q(status=DataspacePublication.Status.DRAFT, published_by_keycloak_id=keycloak_user_id)
                | Q(status__in=_NON_DRAFT_STATUSES)
            )
            .select_related("data_product", "sovereign_tenant")
            .prefetch_related("approval_decisions")
            .order_by("-published_at", "-id")
        )
        # One query for every drafter's name, however many rows.
        return Response(
            PublicationDraftSerializer(publications, many=True, context=display_names_context(publications)).data
        )

    @swagger_auto_schema(
        operation_summary="Create a publication draft",
        tags=["Dataspace"],
        operation_description=(
            "Creates a draft for one of the caller's own team's data products. The "
            "drafter and tenant come from the token; body values for them are ignored. "
            "Status flow: `draft` → (`pending_team_review` →) `pending_approval` → "
            "`approved` (live) / `dataspace_refused` (reserved) / `rejected` / "
            "`changes_requested` → back to the drafter. A team or organization review that asks "
            "for changes sends it to `changes_requested`; the drafter edits it and submits it "
            "again. While it is in "
            "`pending_team_review` or `changes_requested` the drafter can withdraw it "
            "(`withdrawn`), which frees the product and dataspace for a new draft. A live "
            "publication can be revoked (`approved` → `revoked`); `revoked` is terminal — "
            "to change a live offer, revoke it and publish a new one (SPEED-1286)."
        ),
        request_body=PublicationDraftCreateSerializer,
        responses={
            201: openapi.Response("Draft created", PublicationDraftSerializer),
            400: "Access type is not publishable (or malformed body)",
            403: "Caller does not hold dataspace_user",
            404: "Data product not found, not the caller's team's, or not their tenant's",
            409: "An open publication already exists for this product and dataspace (or caller is in more than one organization)",
        },
    )
    def post(self, request):
        denied = _require_dataspace_user(request)
        if denied is not None:
            return denied
        tenant, error = _resolve_caller_tenant(request)
        if error is not None:
            return error
        keycloak_user_id = get_current_user_id(request)

        body = PublicationDraftCreateSerializer(data=request.data)
        body.is_valid(raise_exception=True)

        try:
            product = _get_product_or_error(body.validated_data["data_product"])
            _assert_product_is_publishable(product, tenant=tenant, team_ids=_caller_team_ids(request))
        except PublishEligibilityError as exc:
            return Response({"error": exc.detail}, status=exc.status_code)

        # One open publication per product and dataspace. A live publication is
        # never superseded in place (SPEED-1285): to change a live offer the
        # publisher revokes it and creates a new publication, with a new asset
        # id and so a new policy URN. A second open one would only collide at
        # decision time with the open-publication constraint.
        if _has_open_publication(
            data_product=product,
            dataspace_id=body.validated_data["dataspace_id"],
        ):
            return Response(
                {"error": _OPEN_PUBLICATION_CONFLICT},
                status=status.HTTP_409_CONFLICT,
            )

        publication = DataspacePublication(
            data_product=product,
            dataspace_id=body.validated_data["dataspace_id"],
            visibility=body.validated_data["visibility"],
            description=body.validated_data["description"],
            policy_template_ref=body.validated_data["policy_template_ref"],
            manual_review_required=body.validated_data["manual_review_required"],
            agent_access=body.validated_data["agent_access"],
            rules=stamp_rules(body.validated_data.get("rules") or [], keycloak_user_id),
            status=DataspacePublication.Status.DRAFT,
            revision=0,
            published_by_keycloak_id=keycloak_user_id,
            sovereign_tenant=tenant,
        )
        _rebuild_policy_content(publication)
        try:
            with transaction.atomic():
                publication.save()
        except IntegrityError:
            # The database is the backstop for a create that raced the check
            # above; it must answer the same 409, not 500 (SPEED-1267 review).
            return Response(
                {"error": _OPEN_PUBLICATION_CONFLICT},
                status=status.HTTP_409_CONFLICT,
            )

        _audit_publication_event(_DRAFTING_EVENT_TYPES["created"], publication, keycloak_user_id, tenant=tenant)
        return Response(PublicationDraftSerializer(publication).data, status=status.HTTP_201_CREATED)


class PublicationDraftDetailView(APIView):
    """Reads, edits and discards one of the caller's drafts.

    Reads return the caller's tenant's publications, drafts only to their
    drafter, to a ``dataspace_user`` or a ``dataspace_manager`` (SPEED-2223).
    Edits require the caller to be that drafter and the publication to
    be a draft or to have had changes requested; discards require it to still
    be a draft. Otherwise the answer is 409. A submitted publication is never
    deleted; while it is still in team review or sent back, its drafter
    withdraws it instead (``WithdrawPublicationView``).
    """

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {
        "GET": DATASPACE_PUBLICATION_VIEW_SCOPE,
        "PATCH": DATASPACE_DRAFTING_SCOPE,
        "DELETE": DATASPACE_DRAFTING_SCOPE,
    }

    @swagger_auto_schema(
        operation_summary="Get a publication",
        tags=["Dataspace"],
        operation_description=(
            "Returns one of the caller's tenant's publications. Another person's draft "
            "answers 404, the same as a publication that does not exist. When the latest "
            "decision asked for changes or rejected the publication, `latest_decision` "
            "carries its stage, outcome and reason; the team reviewer's comment for the "
            "organization reviewer is never included. Readable by a dataspace_user or a "
            "dataspace_manager."
        ),
        responses={
            200: openapi.Response("Publication", PublicationDraftSerializer),
            404: "Publication not found or not visible to the caller",
        },
    )
    def get(self, request, publication_id):
        denied = _require_dataspace_participant(request)
        if denied is not None:
            return denied
        tenant, error = _resolve_caller_tenant(request)
        if error is not None:
            return error
        keycloak_user_id = get_current_user_id(request)

        try:
            publication = _get_visible_publication(publication_id, tenant, keycloak_user_id)
        except PublishEligibilityError as exc:
            return Response({"error": exc.detail}, status=exc.status_code)
        return Response(PublicationDraftSerializer(publication).data)

    @swagger_auto_schema(
        operation_summary="Edit a publication draft",
        tags=["Dataspace"],
        operation_description=(
            "Edits a publication's metadata and rules. Only the drafter may edit, and only "
            "while the publication is a `draft` or a reviewer has requested changes "
            "(`changes_requested`); otherwise 409. Eligibility of the data product is "
            "re-checked."
        ),
        request_body=PublicationDraftUpdateSerializer,
        responses={
            200: openapi.Response("Publication updated", PublicationDraftSerializer),
            400: "Access type is not publishable (or malformed body)",
            403: "Caller does not hold dataspace_user",
            404: "Publication not found or not the caller's own draft",
            409: "Publication is not editable (or caller is in more than one organization)",
        },
    )
    def patch(self, request, publication_id):
        denied = _require_dataspace_user(request)
        if denied is not None:
            return denied
        tenant, error = _resolve_caller_tenant(request)
        if error is not None:
            return error
        keycloak_user_id = get_current_user_id(request)

        # The row is locked for the whole read-check-write, so an edit cannot
        # land on a publication that was submitted in the meantime, and only
        # the edited fields are written, so a submission that raced the read
        # is never reverted to draft (SPEED-1267 review).
        with transaction.atomic():
            try:
                publication = _get_owned_draft(publication_id, tenant, keycloak_user_id, for_update=True)
            except PublishEligibilityError as exc:
                return Response({"error": exc.detail}, status=exc.status_code)

            if publication.status not in _EDITABLE_STATUSES:
                return Response(
                    {"error": "Only a draft, or a publication with requested changes, can be edited."},
                    status=status.HTTP_409_CONFLICT,
                )

            body = PublicationDraftUpdateSerializer(
                data=request.data, context={"current_dataspace_id": publication.dataspace_id}
            )
            body.is_valid(raise_exception=True)

            try:
                _assert_product_is_publishable(
                    publication.data_product, tenant=tenant, team_ids=_caller_team_ids(request)
                )
            except PublishEligibilityError as exc:
                return Response({"error": exc.detail}, status=exc.status_code)

            update = body.validated_data
            # An edit can move the draft's dataspace_id onto a pair that
            # already has an open publication, which the create-time check
            # cannot see; run it here too, excluding this draft itself
            # (SPEED-1267 review).
            if "dataspace_id" in update and _has_open_publication(
                data_product=publication.data_product,
                dataspace_id=update["dataspace_id"],
                exclude_pk=publication.pk,
            ):
                return Response(
                    {"error": _OPEN_PUBLICATION_CONFLICT},
                    status=status.HTTP_409_CONFLICT,
                )

            update_fields = []
            if "rules" in update:
                publication.rules = stamp_rules(update["rules"], keycloak_user_id, existing=publication.rules)
                update_fields.append("rules")
            for field in (
                "dataspace_id",
                "visibility",
                "description",
                "policy_template_ref",
                "manual_review_required",
                "agent_access",
            ):
                if field in update:
                    setattr(publication, field, update[field])
                    update_fields.append(field)

            _rebuild_policy_content(publication)
            update_fields.append("policy_content")
            try:
                with transaction.atomic():
                    publication.save(update_fields=update_fields)
            except IntegrityError:
                # The database is the backstop for an edit that moved onto a
                # pair which gained an open publication between the check
                # above and this save; it must answer the same 409, not 500.
                # The savepoint keeps the outer transaction usable after the
                # constraint fires (SPEED-1267 review).
                return Response(
                    {"error": _OPEN_PUBLICATION_CONFLICT},
                    status=status.HTTP_409_CONFLICT,
                )

        return Response(PublicationDraftSerializer(publication).data)

    @swagger_auto_schema(
        operation_summary="Discard a publication draft",
        tags=["Dataspace"],
        operation_description=(
            "Deletes the caller's own draft. Only the drafter may discard, and only "
            "while the publication is a draft; otherwise 409. A publication that was "
            "submitted is withdrawn instead (`publications/{id}/withdraw/`)."
        ),
        responses={
            204: "Draft discarded",
            403: "Caller does not hold dataspace_user",
            404: "Publication not found or not the caller's own draft",
            409: "Publication is not a draft (or caller is in more than one organization)",
        },
    )
    def delete(self, request, publication_id):
        denied = _require_dataspace_user(request)
        if denied is not None:
            return denied
        tenant, error = _resolve_caller_tenant(request)
        if error is not None:
            return error
        keycloak_user_id = get_current_user_id(request)

        try:
            publication = _get_owned_draft(publication_id, tenant, keycloak_user_id)
        except PublishEligibilityError as exc:
            return Response({"error": exc.detail}, status=exc.status_code)

        if publication.status != DataspacePublication.Status.DRAFT:
            return Response(
                {"error": "Only a draft can be discarded."},
                status=status.HTTP_409_CONFLICT,
            )

        _audit_publication_event(_DRAFTING_EVENT_TYPES["discarded"], publication, keycloak_user_id, tenant=tenant)
        publication.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class SubmitPublicationView(APIView):
    """Submits the caller's own draft, or the publication a team reviewer sent back.

    The publication moves to ``pending_team_review`` when the tenant has team
    review on, and to ``pending_approval`` otherwise, or when the drafter is the
    owning team's own recorded admin (``_next_status_after_submit``). With team
    review on and no recorded admin on the team, it is refused with a 409 and
    stays with the drafter. Its revision is incremented; the first submit makes
    it 1 and each submit after a request for changes is a new revision. Eligibility of the data
    product is re-checked so a product that became unpublishable after drafting
    is refused here too.
    """

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"POST": DATASPACE_DRAFTING_SCOPE}

    @swagger_auto_schema(
        operation_summary="Submit a publication draft",
        tags=["Dataspace"],
        operation_description=(
            "Submits the caller's own `draft`, or a publication whose team or organization review "
            "asked for changes (`changes_requested`), and increments its `revision`. With team review "
            "on (the tenant's default) it moves to `pending_team_review`, where the owning "
            "team's admin approves it, asks for changes or rejects it; otherwise it moves "
            "straight to `pending_approval`, the organization reviewer's pending approvals. "
            "A drafter who is the owning team's own recorded admin skips team review and goes "
            "straight to `pending_approval`; the submit's audit row records why. With team "
            "review on and no recorded admin on the product's team, nobody could decide it, so "
            "the submit answers 409 and the publication stays with the drafter. "
            "Status flow: `draft` → (`pending_team_review` →) `pending_approval` → "
            "`approved` (live) / `dataspace_refused` (reserved) / `rejected` / "
            "`changes_requested` → back to the drafter → submit again. While in "
            "`pending_team_review` or `changes_requested` the drafter can "
            "withdraw it (`withdrawn`). A live publication can be revoked (`approved` → "
            "`revoked`); `revoked` is terminal — to change a live offer, revoke it and publish "
            "a new one (SPEED-1286). Any other status answers 409."
        ),
        responses={
            200: openapi.Response("Publication submitted", PublicationDraftSerializer),
            400: "Access type is not publishable, the dataspace is not on the list, or the publication has no rules",
            403: "Caller does not hold dataspace_user",
            404: "Publication not found or not the caller's own draft",
            409: (
                "Publication is not submittable, team review is on and the product's team has no "
                "recorded team admin, or caller is in more than one organization"
            ),
        },
    )
    def post(self, request, publication_id):
        denied = _require_dataspace_user(request)
        if denied is not None:
            return denied
        tenant, error = _resolve_caller_tenant(request)
        if error is not None:
            return error
        keycloak_user_id = get_current_user_id(request)

        # The row is locked for the read-check-write and the audit row is
        # written in the same transaction, so a double click cannot produce
        # revision 2 and two audit rows (SPEED-1267 review).
        with transaction.atomic():
            try:
                publication = _get_owned_draft(publication_id, tenant, keycloak_user_id, for_update=True)
            except PublishEligibilityError as exc:
                return Response({"error": exc.detail}, status=exc.status_code)

            if publication.status not in _EDITABLE_STATUSES:
                return Response(
                    {"error": "Only a draft, or a publication with requested changes, can be submitted."},
                    status=status.HTTP_409_CONFLICT,
                )

            # The same rule as when the draft is made: a dataspace that has left the organization's list cannot go
            # on to review. The drafter moves the draft to a dataspace on the list, then submits.
            if not is_known_dataspace(publication.dataspace_id):
                return Response(
                    {"dataspace_id": ["This dataspace is not one your organization is part of."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Refuses a publication with no rules, unless it has a policy from before structured rules.
            if not publication.rules and not _policy_not_built_from_rules(publication):
                return Response({"rules": [_NO_RULES_TO_SUBMIT]}, status=status.HTTP_400_BAD_REQUEST)

            try:
                _assert_product_is_publishable(
                    publication.data_product, tenant=tenant, team_ids=_caller_team_ids(request)
                )
            except PublishEligibilityError as exc:
                return Response({"error": exc.detail}, status=exc.status_code)

            try:
                publication.status, team_review_skipped = _next_status_after_submit(publication)
            except PublishEligibilityError as exc:
                return Response({"error": exc.detail}, status=exc.status_code)
            publication.revision = publication.revision + 1
            publication.save(update_fields=["status", "revision"])

            # A skipped team review is recorded on the submit row with its
            # reason, so the audit trail says why no team decision exists.
            extra = {"team_review_skipped": team_review_skipped} if team_review_skipped else {}
            _audit_publication_event(
                _DRAFTING_EVENT_TYPES["submitted"], publication, keycloak_user_id, tenant=tenant, **extra
            )

        return Response(PublicationDraftSerializer(publication).data)


class WithdrawPublicationView(APIView):
    """The drafter takes back their publication while it is still in team review.

    From ``pending_team_review`` or ``changes_requested`` the publication moves
    to ``withdrawn``: it stays on the record with its team decisions, and it
    no longer occupies its product/dataspace pair, so a new draft can start
    (``_WITHDRAWABLE_STATUSES``). Only the drafter, in their own tenant, as for
    edit and submit; another person's publication answers 404. The data
    product's eligibility is not re-checked, so a drafter who has since moved
    to another team can still withdraw what they submitted. Audited.
    """

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"POST": DATASPACE_DRAFTING_SCOPE}

    @swagger_auto_schema(
        operation_summary="Withdraw a publication from team review",
        tags=["Dataspace"],
        operation_description=(
            "The drafter withdraws their own publication while it is in `pending_team_review` "
            "or `changes_requested`. It moves to `withdrawn`, keeps its decisions on the record "
            "and no longer blocks a new draft for the same data product and dataspace. Once it "
            "has reached `pending_approval` it is the organization reviewer's to decide, and a "
            "`draft` is discarded instead; any status other than the two above answers 409. "
            "Takes no body."
        ),
        request_body=None,
        responses={
            200: openapi.Response("Publication withdrawn", PublicationDraftSerializer),
            403: "Caller does not hold dataspace_user",
            404: "Publication not found or not the caller's own",
            409: "Publication is not in team review or sent back (or caller is in more than one organization)",
        },
    )
    def post(self, request, publication_id):
        denied = _require_dataspace_user(request)
        if denied is not None:
            return denied
        tenant, error = _resolve_caller_tenant(request)
        if error is not None:
            return error
        keycloak_user_id = get_current_user_id(request)

        # Locked like edit and submit, so a withdraw cannot interleave with a
        # resubmit; the team decide view moves the row only if it is still in
        # team review at the revision it saw, so a withdraw that lands first
        # turns a racing decision into its 409.
        with transaction.atomic():
            try:
                publication = _get_owned_draft(publication_id, tenant, keycloak_user_id, for_update=True)
            except PublishEligibilityError as exc:
                return Response({"error": exc.detail}, status=exc.status_code)

            if publication.status not in _WITHDRAWABLE_STATUSES:
                return Response(
                    {"error": "Only a publication in team review, or with requested changes, can be withdrawn."},
                    status=status.HTTP_409_CONFLICT,
                )

            withdrawn_from = publication.status
            publication.status = DataspacePublication.Status.WITHDRAWN
            publication.save(update_fields=["status"])
            _audit_publication_event(
                _DRAFTING_EVENT_TYPES["withdrawn"],
                publication,
                keycloak_user_id,
                tenant=tenant,
                withdrawn_from=withdrawn_from,
            )

        return Response(PublicationDraftSerializer(publication).data)


# ---------------------------------------------------------------------------
# Team review (SPEED-1274)
#
# The first review stage, inside the Prepare tier (ADR 2026-09-24 §3): the admin
# of the team that owns a submitted publication's data product approves it (on
# to organization review), asks the drafter for changes, or rejects it. The team
# reviewer reviews and does not write policy, so a decision carries no rule or
# metadata field. They may leave a comment for the organization reviewer, which
# stays inside the organization.
#
# Authority is the team's *recorded* administrator (the ``team_admin`` attribute
# on the team's Keycloak group), not the ``team_admin`` realm role and not the
# parent organization's ``organization_admin``, which has no dataspace authority
# on its own (ADR §2). The UMA scope below only lets the request reach the view;
# the checks in the view decide.
# ---------------------------------------------------------------------------

DATASPACE_TEAM_REVIEW_SCOPE = "dataspace-publication:team-review"

_TEAM_DECISION_TO_STATUS = {
    PublicationApprovalDecision.Decision.APPROVED: DataspacePublication.Status.PENDING_APPROVAL,
    PublicationApprovalDecision.Decision.CHANGES_REQUESTED: DataspacePublication.Status.CHANGES_REQUESTED,
    PublicationApprovalDecision.Decision.REJECTED: DataspacePublication.Status.REJECTED,
}

_TEAM_EVENT_TYPE_FOR_DECISION = {
    PublicationApprovalDecision.Decision.APPROVED: "DATASPACE_PUBLICATION_TEAM_APPROVED",
    PublicationApprovalDecision.Decision.CHANGES_REQUESTED: "DATASPACE_PUBLICATION_TEAM_CHANGES_REQUESTED",
    PublicationApprovalDecision.Decision.REJECTED: "DATASPACE_PUBLICATION_TEAM_REJECTED",
}


@dataclass(frozen=True)
class _TeamReviewer:
    """The caller of a team-review endpoint: who they are and which tenant they act in."""

    user_id: str
    admin: object
    tenant: SovereignTenant
    organization_path: str
    organization_id: str


def _resolve_team_reviewer(request):
    """Resolve the caller and their single tenant for a team-review request.

    Returns ``(reviewer, error_response)``. Unlike ``_resolve_caller_tenant``,
    the organization is read from the caller's group paths, direct or through a
    team: a team admin is added to their team's group, not to the organization
    group itself, so the direct-membership lookup would find no organization for
    them. A caller in more than one organization, or whose organization is
    linked to more than one tenant, is refused with a 409, as elsewhere, and
    Keycloak being unreadable fails closed. A tenant that does not take part in
    the dataspace is refused with a 403, as for drafting (SPEED-1581).
    """
    keycloak_user_id = get_current_user_id(request)
    if not keycloak_user_id:
        return None, Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

    # A team admin reviews only once the organization admin has given them
    # dataspace_user (SPEED-1445), the same role that lets people draft.
    denied = _require_dataspace_user(request)
    if denied is not None:
        return None, denied

    try:
        admin = get_keycloak_admin()
        organizations = _organization_groups(admin, keycloak_user_id)
    except Exception:
        logger.exception("team-review: could not read the organizations of user %s", keycloak_user_id)
        organizations = None
    if organizations is None:
        return None, Response(
            {"error": "Your organization could not be resolved."},
            status=status.HTTP_403_FORBIDDEN,
        )
    if len(organizations) > 1:
        return None, Response(
            {
                "error": "You belong to more than one organization; a team review cannot be attributed to an ambiguous tenant."
            },
            status=status.HTTP_409_CONFLICT,
        )
    if not organizations:
        return None, Response({"error": "You do not belong to an organization."}, status=status.HTTP_403_FORBIDDEN)

    organization_path, organization = next(iter(organizations.items()))
    try:
        tenant = _sovereign_tenant_for_organization(organization)
    except AmbiguousTenantError:
        return None, Response({"error": AmbiguousTenantError.message}, status=status.HTTP_409_CONFLICT)
    refusal = _refuse_caller_tenant(tenant, keycloak_user_id)
    if refusal is not None:
        return None, refusal
    return (
        _TeamReviewer(str(keycloak_user_id), admin, tenant, organization_path, str(organization.get("id") or "")),
        None,
    )


def _publication_team_id(publication):
    """The Keycloak group id of the team that owns the publication's data product."""
    try:
        return str(publication.data_product.team_id)
    except Exception:
        # A product with no team id has no team admin to review it.
        return ""


def _administers_team(reviewer, team_id):
    """Whether the caller is the recorded ``team_admin`` of the team ``team_id``.

    The group attribute decides: not the ``team_admin`` realm role, and not the
    organization-admin path ``may_administer_team`` also accepts. The team must
    also sit inside the caller's tenant (``/organization/team``), so a team of
    another organization never counts. Anything that cannot be read fails closed.
    """
    if not team_id:
        return False
    try:
        team = reviewer.admin.get_group(team_id)
    except Exception:
        return False
    return _is_recorded_admin(reviewer, team)


def _is_recorded_admin(reviewer, team):
    """Whether ``team``, a Keycloak group with its attributes, sits in the
    caller's organization and records the caller as its ``team_admin``."""
    if not team or not str(team.get("path") or "").startswith(f"{reviewer.organization_path}/"):
        return False
    recorded_admin = get_recorded_team_admin_id(team)
    return recorded_admin is not None and str(recorded_admin) == reviewer.user_id


def _drafted_by(publication, user_id):
    """Whether ``user_id`` drafted the publication, by user id and never by name (ADR §4).

    The team stage only ever sees publications submitted through the drafting
    API, which always records the drafter, so the drafter is exactly the
    recorded one. The product's owner is not the drafter: a team admin who
    owns the product may still review a colleague's publication of it.
    """
    drafter_id = str(publication.published_by_keycloak_id or "")
    return bool(drafter_id) and drafter_id == str(user_id)


class TeamReviewsView(APIView):
    """Lists the publications waiting for the caller's team review.

    Publications in ``pending_team_review``, in the caller's tenant, whose data
    product belongs to a team the caller is the recorded admin of. A team
    admin's own submissions normally never reach this stage: they skip it and
    go straight to organization review (ADR 2026-09-24 §4). One can still be
    here when it was submitted before the caller became the team's recorded
    admin, or while the team could not be read; it is listed with its
    ``drafted_by_keycloak_user_id``, so a client can see it is the caller's and
    hide the decide action, since the caller cannot decide it. Its drafter can
    withdraw it.
    """

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"GET": DATASPACE_TEAM_REVIEW_SCOPE}

    @swagger_auto_schema(
        operation_summary="List the publications waiting for my team's review",
        tags=["Dataspace"],
        operation_description=(
            "Returns the publications in `pending_team_review`, in the caller's tenant, whose "
            "data product belongs to a team the caller is the recorded `team_admin` of. Each row "
            "carries the drafter's user id and display name, the revision, the rules (with their ids and authors) "
            "and the metadata. The caller is the team admin recorded on the team's group; "
            "`organization_admin` of the parent organization does not count. The caller's own "
            "submissions normally skip team review and go straight to `pending_approval`; one "
            "submitted before the caller became the team's admin can still be listed here, and "
            "`drafted_by_keycloak_user_id` shows it is theirs, which they cannot decide."
        ),
        responses={
            200: openapi.Response("Publications awaiting team review", TeamReviewPublicationSerializer(many=True)),
            403: "Caller has no organization, or it is not a sovereign tenant",
            409: "Caller belongs to more than one organization",
        },
    )
    def get(self, request):
        reviewer, error = _resolve_team_reviewer(request)
        if error is not None:
            return error

        publications = (
            DataspacePublication.objects.filter(
                status=DataspacePublication.Status.PENDING_TEAM_REVIEW,
                sovereign_tenant=reviewer.tenant,
            )
            .select_related("data_product", "sovereign_tenant")
            .order_by("published_at", "id")
        )

        administered = {}
        rows = []
        for publication in publications:
            team_id = _publication_team_id(publication)
            if team_id not in administered:
                administered[team_id] = _administers_team(reviewer, team_id)
            if administered[team_id]:
                rows.append(publication)

        return Response(TeamReviewPublicationSerializer(rows, many=True, context=display_names_context(rows)).data)


class DecideTeamReviewView(APIView):
    """Records the owning team's admin's decision on a publication in team review.

    Approving sends the publication to organization review; asking for changes
    sends it back to its drafter with the reason; rejecting ends it with the
    reason. Each decision is recorded as a team-stage decision tied to the
    revision it decided. The publication is looked up *within the caller's
    tenant*, and a team the caller does not administer answers the same 404 as a
    missing id, so other teams' publications stay hidden.
    """

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"POST": DATASPACE_TEAM_REVIEW_SCOPE}

    def _audit_denied(self, publication, reviewer, *, reason, **extra):
        _audit_publication_event(
            "DATASPACE_PUBLICATION_TEAM_REVIEW_DENIED",
            publication,
            reviewer.user_id,
            tenant=reviewer.tenant,
            reason=reason,
            **extra,
        )

    @swagger_auto_schema(
        operation_summary="Decide a publication in team review",
        tags=["Dataspace"],
        operation_description=(
            "The owning team's recorded `team_admin` approves the publication (it then moves to "
            "`pending_approval`, the organization reviewer's queue), asks for changes "
            "(`changes_requested`, back to the drafter) or rejects it (`rejected`). `reason` is "
            "required for `changes_requested` and `rejected` and is shown to the drafter; "
            "`comment` is optional and only for the organization reviewer. `revision` is required: "
            "the revision the reviewer looked at. If the publication has moved on to another "
            "revision, or another decision got there first, the answer is 409 and nothing is "
            "recorded. The body carries no rule or metadata field: one that does answers 400. "
            "The caller must not be the "
            "publication's drafter (403, audited). Status flow: `draft` → "
            "(`pending_team_review` →) `pending_approval` → `approved` (live) / "
            "`dataspace_refused` (reserved) / `rejected` / `changes_requested` → back to the "
            "drafter → submit again."
        ),
        request_body=TeamReviewDecisionRequestSerializer,
        responses={
            200: openapi.Response("Decision recorded", TeamReviewDecisionResponseSerializer),
            400: "Missing revision or reason, unknown decision, or a field other than decision, reason, comment "
            "and revision",
            403: "The caller drafted this publication, or has no organization / tenant",
            404: "Publication not found, or the caller is not the recorded admin of its team",
            409: (
                "Publication is not in team review, is at another revision than the one sent, was decided "
                "concurrently (or caller belongs to more than one organization)"
            ),
        },
    )
    def post(self, request, publication_id):
        reviewer, error = _resolve_team_reviewer(request)
        if error is not None:
            return error

        publication = (
            DataspacePublication.objects.select_related("data_product", "sovereign_tenant")
            .filter(pk=publication_id, sovereign_tenant=reviewer.tenant)
            .first()
        )

        # Uniform answer: a publication outside the caller's tenant and a
        # publication that does not exist are indistinguishable.
        if publication is None:
            return Response({"error": "Publication not found."}, status=status.HTTP_404_NOT_FOUND)

        # Anyone but the team's recorded admin (another team's admin, the parent
        # organization's admin) gets the same 404, so the endpoint cannot be used
        # to learn what other teams submitted. The publication is real, so the
        # attempt is audited.
        if not _administers_team(reviewer, _publication_team_id(publication)):
            self._audit_denied(publication, reviewer, reason="not_team_admin")
            return Response({"error": "Publication not found."}, status=status.HTTP_404_NOT_FOUND)

        # The team reviewer is not the drafter (ADR §4). Refused before the
        # status check so it cannot be used to probe state.
        if _drafted_by(publication, reviewer.user_id):
            self._audit_denied(publication, reviewer, reason="self_review_refused")
            return Response(
                {"error": "You cannot review a publication you drafted."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if publication.status != DataspacePublication.Status.PENDING_TEAM_REVIEW:
            return Response(
                {"error": "Publication is not pending team review."},
                status=status.HTTP_409_CONFLICT,
            )

        body = TeamReviewDecisionRequestSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        decision = body.validated_data["decision"]
        reason = body.validated_data["reason"].strip()
        comment = body.validated_data["comment"].strip()
        seen_revision = body.validated_data["revision"]

        # A decision applies to the version the reviewer looked at, as at the
        # organization stage (SPEED-1476).
        if seen_revision != publication.revision:
            self._audit_denied(publication, reviewer, reason="stale_revision", seen_revision=seen_revision)
            return Response(
                {
                    "error": (
                        f"You reviewed revision {seen_revision}, but the publication is now at revision "
                        f"{publication.revision}. Review the current revision and decide again."
                    )
                },
                status=status.HTTP_409_CONFLICT,
            )

        tenant = reviewer.tenant
        new_status = _TEAM_DECISION_TO_STATUS[decision]

        with transaction.atomic():
            # Move the publication only if it is still in team review *at the
            # revision the reviewer saw*: a concurrent decision, or a request for
            # changes followed by a resubmit, must not have this decision applied
            # to a version it never reviewed.
            moved = DataspacePublication.objects.filter(
                pk=publication.pk,
                status=DataspacePublication.Status.PENDING_TEAM_REVIEW,
                revision=seen_revision,
            ).update(status=new_status)
            decision_record = None
            if moved:
                decision_record = record_decision(
                    publication,
                    stage=PublicationApprovalDecision.Stage.TEAM,
                    decision=decision,
                    reason=reason,
                    comment=comment,
                    decided_by=reviewer.user_id,
                    tenant=tenant,
                )

        if decision_record is None:
            return Response(
                {"error": "Publication is no longer pending team review at this revision."},
                status=status.HTTP_409_CONFLICT,
            )

        publication.status = new_status
        _audit_publication_event(
            _TEAM_EVENT_TYPE_FOR_DECISION[decision],
            publication,
            reviewer.user_id,
            tenant=tenant,
            decided_by=reviewer.user_id,
            reason=reason,
            has_comment=bool(comment),
        )

        return Response(
            {
                "publication": TeamReviewPublicationSerializer(publication).data,
                "decision": PublicationApprovalDecisionSerializer(decision_record).data,
            }
        )


class TeamReviewPreviewView(APIView):
    """What the team reviewer sees of a publication's data (SPEED-1666).

    The product's domain, where its output lives, its columns with their types,
    its number of rows, its size, and a sample of up to ten rows, masked the way
    the product's own preview masks them. Same authority as the team-review
    queue: the recorded ``team_admin`` of the product's team, in the caller's
    tenant, while the publication is in team review. Anything else answers the
    same 404 as an id that does not exist.
    """

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"GET": DATASPACE_TEAM_REVIEW_SCOPE}

    @swagger_auto_schema(
        operation_summary="Preview the data of a publication waiting for my team's review",
        tags=["Dataspace"],
        operation_description=(
            "Returns the product's domain, output location, columns with their types, number of "
            "rows, size and a sample of up to `sample_limit` rows. `columns` is null when neither "
            "the product's output nor its data contract declares any; `sample_rows` is null when "
            "the output could not be read, and `data_status` says why."
        ),
        responses={
            200: openapi.Response("The publication's data and a sample", TeamReviewPreviewSerializer),
            403: "Caller has no organization, or it is not a sovereign tenant",
            404: "Publication not found, not of a team the caller is the recorded admin of, or not in team review",
            409: "Caller belongs to more than one organization",
        },
    )
    def get(self, request, publication_id):
        reviewer, error = _resolve_team_reviewer(request)
        if error is not None:
            return error

        publication = (
            DataspacePublication.objects.select_related("data_product__domain", "sovereign_tenant")
            .filter(
                pk=publication_id,
                sovereign_tenant=reviewer.tenant,
                status=DataspacePublication.Status.PENDING_TEAM_REVIEW,
            )
            .first()
        )
        if publication is None or not _administers_team(reviewer, _publication_team_id(publication)):
            return Response({"error": "Publication not found."}, status=status.HTTP_404_NOT_FOUND)

        return Response(TeamReviewPreviewSerializer(team_stage_preview(publication)).data)


# ---------------------------------------------------------------------------
# Live publications and withdrawal (SPEED-1286)
#
# The Commit tier (ADR 2026-09-24 §3): a dataspace_manager of the tenant lists
# the tenant's live publications and withdraws one with a reason. Revoking is
# not rejecting: it ends a publication that was already live, and it does not
# recall data already delivered or unmake agreements already signed. `revoked`
# is terminal — to change a live offer the tenant revokes it and publishes a
# new one (with a new asset ID and policy URN), never by editing the live one.
# ---------------------------------------------------------------------------

DATASPACE_LIVE_PUBLICATION_SCOPE = "dataspace-publication:read"

# The withdrawal verb gets its own scope on the manager-only permission, so a
# deployment can grant reading live publications without granting withdrawal
# (SPEED-1286).
DATASPACE_REVOKE_SCOPE = "dataspace-publication:revoke"


class LivePublicationsView(APIView):
    """Lists live (``approved``) publications from the caller's tenants, newest first.

    The ``dataspace_manager``'s starting point for withdrawal: only the
    caller's own live publications, never another tenant's. ``dataspace_user``
    alone is refused, as for the approval queue. Only tenants that take part in
    the dataspace are listed, and a caller with no tenant that takes part is
    refused, as for the approval queue (SPEED-1581). A manager belonging to
    multiple organizations cannot use the role.
    """

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"GET": DATASPACE_LIVE_PUBLICATION_SCOPE}

    @swagger_auto_schema(
        operation_summary="List live publications in my organizations",
        tags=["Dataspace"],
        operation_description=(
            "Returns the caller's tenants' `approved` publications, newest first, as the "
            "`dataspace_manager` sees them when choosing one to revoke. Each row carries "
            "the asset id, the data product, the revision, when it went live and the "
            "policy rules with their ids and authors. Scoped to the caller's participating tenants; "
            "`dataspace_user` alone is refused (403); callers belonging to multiple organizations are refused (409)."
        ),
        responses={
            200: openapi.Response("Live publications", LivePublicationSerializer(many=True)),
            403: (
                "Caller does not hold dataspace_manager, or their organization does not take part in the dataspace "
                "(not joined, or its access is suspended)"
            ),
            409: "Caller belongs to more than one organization",
        },
    )
    def get(self, request):
        keycloak_user_id = get_current_user_id(request)
        if not keycloak_user_id:
            return Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

        if DATASPACE_MANAGER_ROLE not in _caller_roles(request):
            return Response(
                {"error": "You do not hold the dataspace_manager role for any tenant."},
                status=status.HTTP_403_FORBIDDEN,
            )

        group_ids, group_names = IsSingleOrganizationDataspaceMember.caller_group_scope(request)
        refusal = _refuse_scope_not_taking_part(group_ids, group_names, keycloak_user_id)
        if refusal is not None:
            return refusal

        publications = (
            DataspacePublication.objects.filter(status=DataspacePublication.Status.APPROVED)
            .filter(_tenant_scope_q(group_ids, group_names))
            .filter(SovereignTenant.takes_part_q("sovereign_tenant"))
            .select_related("data_product", "sovereign_tenant")
            .prefetch_related("approval_decisions")
            .distinct()
            .order_by("-published_at", "-id")
        )
        return Response(LivePublicationSerializer(publications, many=True).data)


class RevokePublicationView(APIView):
    """Withdraws one of the tenant's live publications, with a reason.

    Any ``dataspace_manager`` of the tenant may revoke — including the person
    who approved or drafted it; the different-people rule applies to approval,
    not to withdrawal (ADR 2026-09-24 §2). The status moves on a conditional
    update, so two concurrent revokes cannot both win: the loser answers 409
    and writes nothing. The publication looked up outside the caller's tenants
    gets the same 404 as a missing id. Transfers accepted before the revoke
    are untouched; the Adapter API refuses *new* ones from then on. A
    publication whose tenant does not take part in the dataspace cannot be
    revoked: 409, as for a decision (SPEED-1581).
    """

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"POST": DATASPACE_REVOKE_SCOPE}

    @swagger_auto_schema(
        operation_summary="Revoke a live publication",
        tags=["Dataspace"],
        operation_description=(
            "Withdraws an `approved` publication: it moves to `revoked` (terminal) with "
            "`revoked_at`, `revocation_reason` and the revoking manager recorded. The "
            "Adapter API stops serving the asset and answers `409 asset-revoked` to new "
            "transfers of it; transfers accepted earlier are untouched. `reason` is "
            "required (400). A publication that is not `approved`, or was revoked first "
            "by someone else, answers 409 and is not written (404 for another tenant's). "
            "The caller's tenants are every organization they are directly a member of, as "
            "for `pending-approvals/`. To change a live offer, revoke it and publish a new one."
        ),
        request_body=RevokeRequestSerializer,
        responses={
            200: openapi.Response("Publication revoked", RevokeResponseSerializer),
            400: "Missing or blank reason",
            403: "Caller does not hold dataspace_manager",
            404: "Publication not found in the caller's tenant",
            409: (
                "Publication is not live (or was revoked first by someone else), or its organization's dataspace "
                "access is suspended, or the caller belongs to more than one organization"
            ),
        },
    )
    def post(self, request, publication_id):
        keycloak_user_id = get_current_user_id(request)
        if not keycloak_user_id:
            return Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

        if DATASPACE_MANAGER_ROLE not in _caller_roles(request):
            return Response(
                {"error": "You do not hold the dataspace_manager role for this tenant."},
                status=status.HTTP_403_FORBIDDEN,
            )

        group_ids, group_names = IsSingleOrganizationDataspaceMember.caller_group_scope(request)

        publication = (
            DataspacePublication.objects.select_related("data_product", "sovereign_tenant")
            .filter(_tenant_scope_q(group_ids, group_names))
            .filter(pk=publication_id)
            .first()
        )

        # Uniform answer: a publication outside the caller's tenants and a
        # publication that does not exist are indistinguishable.
        if publication is None:
            return Response({"error": "Publication not found."}, status=status.HTTP_404_NOT_FOUND)

        tenant = publication.sovereign_tenant

        not_taking_part = _not_taking_part(tenant)
        if not_taking_part is not None:
            _audit_publication_event(
                "DATASPACE_PUBLICATION_REVOKE_DENIED",
                publication,
                keycloak_user_id,
                tenant=tenant,
                reason=not_taking_part,
            )
            return Response(
                {"error": _publication_tenant_refusal(not_taking_part, "revoked")},
                status=status.HTTP_409_CONFLICT,
            )

        body = RevokeRequestSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        reason = body.validated_data["reason"].strip()

        with transaction.atomic():
            # Conditional on the publication still being live: a concurrent
            # revoke, or any other status, moves nothing and writes nothing.
            revoked_at = timezone.now()
            moved = DataspacePublication.objects.filter(
                pk=publication.pk,
                status=DataspacePublication.Status.APPROVED,
            ).update(
                status=DataspacePublication.Status.REVOKED,
                revoked_at=revoked_at,
                revoked_by_keycloak_id=keycloak_user_id,
                revocation_reason=reason,
            )
            if not moved:
                _audit_publication_event(
                    "DATASPACE_PUBLICATION_REVOKE_DENIED",
                    publication,
                    keycloak_user_id,
                    tenant=tenant,
                    reason="not_live",
                )
                return Response(
                    {"error": "Publication is not live."},
                    status=status.HTTP_409_CONFLICT,
                )

            running_transfers = (
                DataspaceTransfer.objects.filter(publication=publication)
                .exclude(state__in=DataspaceTransfer.TERMINAL_STATES)
                .count()
            )

            publication.status = DataspacePublication.Status.REVOKED
            publication.revoked_at = revoked_at
            publication.revoked_by_keycloak_id = keycloak_user_id
            publication.revocation_reason = reason

            _audit_publication_event(
                "DATASPACE_PUBLICATION_REVOKED",
                publication,
                keycloak_user_id,
                tenant=tenant,
                reason=reason,
                asset_id=str(publication.asset_id),
                running_transfers=running_transfers,
            )

        return Response({"publication": PublicationDraftSerializer(publication).data})


# ---------------------------------------------------------------------------
# Received access requests and manual review (SPEED-1291)
#
# Every NEGOTIATION_* event about a publication the sending connector serves
# lands in that tenant's queue with the policy engine's decision record, so an
# automatic outcome is never unexplained. When a publication asks for manual
# review, no transfer of it starts until a dataspace_manager of the tenant
# decides the matching request. The flag is SpeedyMesh's own handling choice:
# it never leaves the platform, least of all on the Adapter API.
# ---------------------------------------------------------------------------

DATASPACE_ACCESS_REQUEST_READ_SCOPE = "dataspace-access-request:read"

# Covers the decide view and the live manual-review switch: both are the
# dataspace_manager's authority (ADR 2026-09-24 §2).
DATASPACE_ACCESS_REQUEST_DECIDE_SCOPE = "dataspace-access-request:decide"


class ReceivedRequestsPagination(PageNumberPagination):
    """Pagination for the received-requests queue.

    Bounded page sizes keep the response — and the transfer look-up it carries
    — within the queue's intent: an unreviewed backlog that someone works
    through, not a long export. 50 is the smallest size that still lets a
    manager see context without paging through every screen; 200 is the cap a
    caller can dial up to when triaging a wave.
    """

    page_size = 50
    page_size_query_param = "page_size"
    max_page_size = 200


def _require_dataspace_participant(request):
    """Return a 403 response unless the caller holds a dataspace role.

    The received-requests queue belongs to the tenant's dataspace people: its
    ``dataspace_user`` and ``dataspace_manager``. A platform privilege is not
    one of them (ADR 2026-09-24 §2).
    """
    if not _caller_roles(request) & {DATASPACE_MANAGER_ROLE, DATASPACE_USER_ROLE}:
        return Response(
            {"error": "You do not hold a dataspace role for any tenant."},
            status=status.HTTP_403_FORBIDDEN,
        )
    return None


def _audit_access_request_event(event_type, access_request, keycloak_user_id, **extra):
    audit_logger.log_event(
        event_type=event_type,
        resource_type="dataspace_publication",
        resource_id=access_request.publication.asset_id,
        user_id=keycloak_user_id,
        metadata={
            "access_request_id": access_request.pk,
            "publication_id": access_request.publication_id,
            "dataspace_id": access_request.publication.dataspace_id,
            "requester_did": access_request.requester_did,
            "agreement_id": access_request.agreement_id,
            "review_status": access_request.review_status,
            **extra,
        },
    )


class ReceivedRequestsView(APIView):
    """Lists the access requests the tenant's publications received.

    Newest first, scoped to the caller's tenant exactly like the approval
    queue. Every row carries the policy engine's decision record beside the
    human review state, so an automatic outcome is never unexplained. The
    sending connector's client id and the source event ids stay internal.
    """

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"GET": DATASPACE_ACCESS_REQUEST_READ_SCOPE}
    pagination_class = ReceivedRequestsPagination

    @swagger_auto_schema(
        operation_summary="List the access requests my tenant's publications received",
        tags=["Dataspace"],
        operation_description=(
            "Returns the received access requests of the caller's tenant, newest first. Each "
            "row carries the requester's DID and organization, purpose and the credentials "
            "they showed, the policy engine's decision record (what it checked, which clauses "
            "passed or failed, against which credential), the review state and the transfers "
            "of the agreement. Filter with `?review_status=` and `?publication=`; a value that "
            "names nothing answers 400. Paginated: "
            "`page` (1-indexed) and `page_size` (default 50, max 200). The caller holds "
            "`dataspace_user` or `dataspace_manager`."
        ),
        manual_parameters=[
            openapi.Parameter("review_status", openapi.IN_QUERY, type=openapi.TYPE_STRING, required=False),
            openapi.Parameter("publication", openapi.IN_QUERY, type=openapi.TYPE_INTEGER, required=False),
            openapi.Parameter("page", openapi.IN_QUERY, type=openapi.TYPE_INTEGER, required=False),
            openapi.Parameter("page_size", openapi.IN_QUERY, type=openapi.TYPE_INTEGER, required=False),
        ],
        responses={
            200: openapi.Response("Received access requests", ReceivedAccessRequestSerializer(many=True)),
            400: "Unknown review_status or a publication that is not an id",
            403: "Caller holds no dataspace role",
            409: "The caller belongs to more than one organization",
        },
    )
    def get(self, request):
        denied = _require_dataspace_participant(request)
        if denied is not None:
            return denied

        keycloak_user_id = get_current_user_id(request)
        if not keycloak_user_id:
            return Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

        group_ids, group_names = IsSingleOrganizationDataspaceMember.caller_group_scope(request)

        requests = DataspaceAccessRequest.objects.filter(_tenant_scope_q(group_ids, group_names)).select_related(
            "publication", "publication__data_product", "sovereign_tenant"
        )

        # A filter value that names nothing answers 400 rather than an empty
        # list (or, for a non-numeric publication, a server error).
        review_status = request.query_params.get("review_status")
        if review_status:
            if review_status not in DataspaceAccessRequest.ReviewStatus.values:
                return Response(
                    {
                        "error": "Invalid review_status. Must be one of: "
                        f"{', '.join(DataspaceAccessRequest.ReviewStatus.values)}."
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            requests = requests.filter(review_status=review_status)
        publication = request.query_params.get("publication")
        if publication:
            if not (publication.isascii() and publication.isdigit()) or int(publication) > 2**63 - 1:
                return Response(
                    {"error": "Invalid publication. Must be a publication id."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            requests = requests.filter(publication_id=int(publication))

        requests = requests.distinct().order_by("-requested_at", "-id")

        paginator = self.pagination_class()
        page = paginator.paginate_queryset(requests, request, view=self)

        # Bulk-load every transfer for the page in one query, keyed by the
        # access request's (publication, connector, agreement) tuple, so each
        # row does not open its own query (SPEED-1291 review, N+1 fix).
        transfers_by_key = {}
        if page:
            transfers = DataspaceTransfer.objects.filter(
                publication_id__in={item.publication_id for item in page},
                connector_client_id__in={item.connector_client_id for item in page},
                agreement_id__in={item.agreement_id for item in page},
            ).order_by("created_at", "provider_pid")
            for transfer in transfers:
                transfers_by_key.setdefault(
                    (transfer.publication_id, transfer.connector_client_id, transfer.agreement_id),
                    [],
                ).append(transfer)

        serializer = ReceivedAccessRequestSerializer(
            page,
            many=True,
            context={"transfers_by_key": transfers_by_key},
        )
        return paginator.get_paginated_response(serializer.data)


class ReceivedRequestDetailView(APIView):
    """One received access request, or 404 — another tenant's is never visible."""

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"GET": DATASPACE_ACCESS_REQUEST_READ_SCOPE}

    @swagger_auto_schema(
        operation_summary="Get a received access request",
        tags=["Dataspace"],
        operation_description=(
            "Returns one received access request of the caller's tenant, with the policy "
            "engine's decision record and the review state. Another tenant's request answers "
            "404, the same as an id that does not exist."
        ),
        responses={
            200: openapi.Response("Received access request", ReceivedAccessRequestSerializer),
            404: "Request not found in the caller's tenant",
            409: "The caller belongs to more than one organization",
        },
    )
    def get(self, request, request_id):
        denied = _require_dataspace_participant(request)
        if denied is not None:
            return denied

        keycloak_user_id = get_current_user_id(request)
        if not keycloak_user_id:
            return Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

        group_ids, group_names = IsSingleOrganizationDataspaceMember.caller_group_scope(request)

        access_request = (
            DataspaceAccessRequest.objects.filter(_tenant_scope_q(group_ids, group_names))
            .select_related("publication", "publication__data_product", "sovereign_tenant")
            .filter(pk=request_id)
            .first()
        )
        if access_request is None:
            return Response({"error": "Access request not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(ReceivedAccessRequestSerializer(access_request).data)


class DecideAccessRequestView(APIView):
    """A ``dataspace_manager`` approves or declines a received access request.

    Only a manager of the request's tenant may decide. The decision moves the
    request on a conditional update from ``pending``, so two concurrent
    decisions cannot both win. A request that is not pending, one the policy
    engine already declined, and one whose publication is no longer live are
    all refused with 409 — and each of these refusals is recorded, so a denied
    attempt by a manager of the tenant is as visible as a granted one. The 403
    and 404 for a caller outside the tenant are not recorded.
    """

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"POST": DATASPACE_ACCESS_REQUEST_DECIDE_SCOPE}

    def _refuse(self, access_request, keycloak_user_id, *, reason, detail):
        _audit_access_request_event(
            "DATASPACE_ACCESS_REQUEST_DECIDE_DENIED",
            access_request,
            keycloak_user_id,
            reason=reason,
        )
        return Response({"error": detail}, status=status.HTTP_409_CONFLICT)

    @swagger_auto_schema(
        operation_summary="Decide a received access request",
        tags=["Dataspace"],
        operation_description=(
            "The tenant's `dataspace_manager` approves or declines a received access request. "
            "`reason` is required for `declined` (400). Strict body: a field other than "
            "`decision` and `reason` answers 400. A request that is not `pending`, one the "
            "policy engine declined, or one whose publication is no longer `approved` answers "
            "409 and is recorded as a denied attempt. Two concurrent decisions: one wins, the "
            "other 409."
        ),
        request_body=AccessRequestDecisionSerializer,
        responses={
            200: openapi.Response("Decision recorded", ReceivedAccessRequestSerializer),
            400: "Missing reason, unknown decision, or an unknown field",
            403: "Caller does not hold dataspace_manager",
            404: "Request not found in the caller's tenant",
            409: (
                "Request is not pending, was declined by the engine, its publication is not live, or the caller "
                "belongs to more than one organization"
            ),
        },
    )
    def post(self, request, request_id):
        keycloak_user_id = get_current_user_id(request)
        if not keycloak_user_id:
            return Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

        if DATASPACE_MANAGER_ROLE not in _caller_roles(request):
            return Response(
                {"error": "You do not hold the dataspace_manager role for this tenant."},
                status=status.HTTP_403_FORBIDDEN,
            )

        group_ids, group_names = IsSingleOrganizationDataspaceMember.caller_group_scope(request)

        access_request = (
            DataspaceAccessRequest.objects.select_related("publication", "sovereign_tenant")
            .filter(_tenant_scope_q(group_ids, group_names))
            .filter(pk=request_id)
            .first()
        )
        if access_request is None:
            return Response({"error": "Access request not found."}, status=status.HTTP_404_NOT_FOUND)

        body = AccessRequestDecisionSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        decision = body.validated_data["decision"]
        reason = body.validated_data["reason"].strip()

        if access_request.engine_outcome == DataspaceAccessRequest.EngineOutcome.DECLINED:
            return self._refuse(
                access_request,
                keycloak_user_id,
                reason="engine_declined",
                detail="The policy engine already declined this request.",
            )
        if access_request.publication.status != DataspacePublication.Status.APPROVED:
            return self._refuse(
                access_request,
                keycloak_user_id,
                reason="publication_not_approved",
                detail="The publication is no longer live.",
            )

        new_status = (
            DataspaceAccessRequest.ReviewStatus.APPROVED
            if decision == "approved"
            else DataspaceAccessRequest.ReviewStatus.DECLINED
        )
        reviewed_at = timezone.now()

        with transaction.atomic():
            moved = DataspaceAccessRequest.objects.filter(
                pk=access_request.pk,
                review_status=DataspaceAccessRequest.ReviewStatus.PENDING,
            ).update(
                review_status=new_status,
                reviewed_by_keycloak_id=keycloak_user_id,
                reviewed_at=reviewed_at,
                review_reason=reason,
            )
            if not moved:
                return self._refuse(
                    access_request,
                    keycloak_user_id,
                    reason="not_pending",
                    detail="This request has already been decided.",
                )

        access_request.review_status = new_status
        access_request.reviewed_by_keycloak_id = keycloak_user_id
        access_request.reviewed_at = reviewed_at
        access_request.review_reason = reason

        _audit_access_request_event(
            "DATASPACE_ACCESS_REQUEST_APPROVED" if decision == "approved" else "DATASPACE_ACCESS_REQUEST_DECLINED",
            access_request,
            keycloak_user_id,
            reason=reason,
            decided_by=keycloak_user_id,
        )

        return Response(ReceivedAccessRequestSerializer(access_request).data)


class ManualReviewSwitchView(APIView):
    """Switches a live publication's manual review on or off.

    The flag is the tenant's internal handling choice: it is never served on
    the Adapter API. A manager of the tenant switches it on a live publication
    only — 409 elsewhere, and no revision is taken. Switching it changes
    nothing for requests already received (they keep the flag they arrived
    under); new ones follow it. A call that changes the flag is audited with
    its old and new value; a call that changes nothing is not.
    """

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"POST": DATASPACE_ACCESS_REQUEST_DECIDE_SCOPE}

    @swagger_auto_schema(
        operation_summary="Switch manual review on a live publication",
        tags=["Dataspace"],
        operation_description=(
            "Sets the publication's `manual_review_required` flag: with it on, transfers of "
            "this publication wait for the tenant's `dataspace_manager` to decide each access "
            "request. The flag is an internal handling choice, never served on the Adapter "
            "API. Strict body `{'enabled': true|false}` (unknown keys → 400). "
            "`dataspace_manager` of the tenant only (403), 404 for another tenant's, 409 when "
            "the publication is not `approved`. No new revision; a call that changes nothing "
            "is not audited."
        ),
        request_body=ManualReviewToggleSerializer,
        responses={
            200: openapi.Response("Publication updated", PublicationDraftSerializer),
            400: "Missing or unknown field",
            403: "Caller does not hold dataspace_manager",
            404: "Publication not found in the caller's tenant",
            409: "Publication is not live or the caller belongs to more than one organization",
        },
    )
    def post(self, request, publication_id):
        keycloak_user_id = get_current_user_id(request)
        if not keycloak_user_id:
            return Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

        if DATASPACE_MANAGER_ROLE not in _caller_roles(request):
            return Response(
                {"error": "You do not hold the dataspace_manager role for this tenant."},
                status=status.HTTP_403_FORBIDDEN,
            )

        group_ids, group_names = IsSingleOrganizationDataspaceMember.caller_group_scope(request)

        publication = (
            DataspacePublication.objects.select_related("data_product", "sovereign_tenant")
            .filter(_tenant_scope_q(group_ids, group_names))
            .filter(pk=publication_id)
            .first()
        )
        if publication is None:
            return Response({"error": "Publication not found."}, status=status.HTTP_404_NOT_FOUND)

        body = ManualReviewToggleSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        enabled = body.validated_data["enabled"]

        if publication.status != DataspacePublication.Status.APPROVED:
            return Response(
                {"error": "Manual review can only be switched on a live publication."},
                status=status.HTTP_409_CONFLICT,
            )

        if publication.manual_review_required == enabled:
            # A call that changes nothing is not audited (SPEED-1291).
            return Response({"publication": PublicationDraftSerializer(publication).data})

        old_value = publication.manual_review_required
        # Conditional, so of two concurrent calls making the same change only
        # the one that moves the flag is audited (SPEED-1291 review).
        moved = DataspacePublication.objects.filter(pk=publication.pk, manual_review_required=old_value).update(
            manual_review_required=enabled
        )
        publication.manual_review_required = enabled
        if not moved:
            return Response({"publication": PublicationDraftSerializer(publication).data})

        _audit_publication_event(
            "DATASPACE_PUBLICATION_MANUAL_REVIEW_CHANGED",
            publication,
            keycloak_user_id,
            tenant=publication.sovereign_tenant,
            old_value=old_value,
            new_value=enabled,
        )

        return Response({"publication": PublicationDraftSerializer(publication).data})


# ---------------------------------------------------------------------------
# The tenant's outgoing transfers (SPEED-1467)
#
# Read only: the transfers the worker moves forward (SPEED-1289) for the
# tenant's own publications, for its dataspace_user or dataspace_manager. A
# transfer with no publication cannot be tied to a tenant and is never shown,
# and data the tenant received stays at the connector's sink (ADR §8).
# ---------------------------------------------------------------------------

DATASPACE_TRANSFER_READ_SCOPE = "dataspace-transfer:read"


class TransfersPagination(PageNumberPagination):
    """Pages of the tenant's transfers, newest first.

    The same page size, cap and response shape as the review history
    (SPEED-1508), so the screens page every dataspace list the same way. A
    page past the end is served as the last page rather than a 404: a refetch
    while transfers come and go must not turn into a load error, and a page
    that is not a number is the first page.
    """

    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100

    def get_page_number(self, request, paginator):
        page_number = super().get_page_number(request, paginator)
        if page_number in self.last_page_strings:
            return paginator.num_pages
        try:
            page_number = int(page_number)
        except (TypeError, ValueError):
            return 1
        return min(max(page_number, 1), paginator.num_pages)

    def get_paginated_response(self, data):
        return Response(
            {
                "count": self.page.paginator.count,
                "page": self.page.number,
                "page_size": self.page.paginator.per_page,
                "next": self.get_next_link(),
                "previous": self.get_previous_link(),
                "results": data,
            }
        )


def _consumer_names(transfers):
    """The consumer's organization name for each transfer, from its access request.

    A transfer only carries the consumer's DID. The access request of the same
    publication, connector and agreement (SPEED-1291) records the organization
    the consumer named, when it named one; the latest such request wins. One
    query for the whole page, keyed the way the received-requests queue keys
    its transfers. The connector's client id is only matched here, never
    returned.
    """
    if not transfers:
        return {}
    requests = (
        DataspaceAccessRequest.objects.filter(
            publication_id__in={transfer.publication_id for transfer in transfers},
            connector_client_id__in={transfer.connector_client_id for transfer in transfers},
            agreement_id__in={transfer.agreement_id for transfer in transfers},
        )
        .exclude(requester_org="")
        .order_by("requested_at", "id")
        .values_list("publication_id", "connector_client_id", "agreement_id", "requester_org")
    )
    return {
        (publication_id, client_id, agreement_id): name for publication_id, client_id, agreement_id, name in requests
    }


class DataspaceTransfersView(APIView):
    """Lists the transfers made from the tenant's publications, newest first.

    The tenant is read from the caller's organizations, direct or through a
    team, as drafting reads it: a dataspace_user is usually in a team's group
    only, so direct membership alone would show them nothing. The scope is
    applied in the query, so a filter naming another tenant's publication
    finds nothing rather than that tenant's transfers.
    """

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"GET": DATASPACE_TRANSFER_READ_SCOPE}
    pagination_class = TransfersPagination

    @swagger_auto_schema(
        operation_summary="List the transfers made from my tenant's publications",
        tags=["Dataspace"],
        operation_description=(
            "Returns the transfers made from the caller's tenant's publications, newest first. "
            "Each row carries the transfer id (its provider PID), the publication and its data "
            "product's name, the state, the consumer's DID and organization name (from its "
            "access request, or null), the agreement id, the data plane, the target's host, the "
            "bytes transferred, when it was created, started and completed, and the error code "
            "(one of a fixed list, empty unless the transfer failed or was terminated). The full "
            "target URL, the rest of the target and options (including the token reference), the "
            "connector's client id and the Idempotency-Key are never returned. Filter with "
            "`?publication=`, `?state=` and `?since=` (an ISO 8601 date or date-time: transfers "
            "created then or later); a value that names nothing answers 400. Paginated: "
            "`page` (from 1) and `page_size` (default 20, max 100); a page past the end is the "
            "last page. The caller holds `dataspace_user` or `dataspace_manager`."
        ),
        manual_parameters=[
            openapi.Parameter("publication", openapi.IN_QUERY, type=openapi.TYPE_INTEGER, required=False),
            openapi.Parameter(
                "state",
                openapi.IN_QUERY,
                type=openapi.TYPE_STRING,
                enum=list(DataspaceTransfer.State.values),
                required=False,
            ),
            openapi.Parameter(
                "since",
                openapi.IN_QUERY,
                description="Only transfers created at or after this ISO 8601 date or date-time",
                type=openapi.TYPE_STRING,
                format=openapi.FORMAT_DATETIME,
                required=False,
            ),
            openapi.Parameter("page", openapi.IN_QUERY, description="Page number, from 1", type=openapi.TYPE_INTEGER),
            openapi.Parameter(
                "page_size",
                openapi.IN_QUERY,
                description="Rows per page (default 20, max 100)",
                type=openapi.TYPE_INTEGER,
            ),
        ],
        responses={
            200: openapi.Response("A page of transfers", DataspaceTransferPageSerializer()),
            400: "Unknown state, a publication that is not an id, or a since that is not a date",
            403: "Caller holds no dataspace role, or their organization could not be resolved",
        },
    )
    def get(self, request):
        keycloak_user_id = get_current_user_id(request)
        if not keycloak_user_id:
            return Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

        if not _caller_roles(request) & {DATASPACE_MANAGER_ROLE, DATASPACE_USER_ROLE}:
            return Response(
                {"error": "You do not hold a dataspace role for any tenant."},
                status=status.HTTP_403_FORBIDDEN,
            )

        # A filter value that names nothing answers 400 rather than an empty
        # list (or, for a non-numeric publication, a server error).
        state = request.query_params.get("state")
        if state and state not in DataspaceTransfer.State.values:
            return Response(
                {"error": f"Invalid state. Must be one of: {', '.join(DataspaceTransfer.State.values)}."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        publication = request.query_params.get("publication")
        if publication and (not (publication.isascii() and publication.isdigit()) or int(publication) > 2**63 - 1):
            return Response(
                {"error": "Invalid publication. Must be a publication id."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        since_raw = request.query_params.get("since")
        since = _parse_since(since_raw) if since_raw else None
        if since_raw and since is None:
            return Response(
                {"error": "Invalid since. Must be an ISO 8601 date or date-time."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            groups = _organization_groups(get_keycloak_admin(), keycloak_user_id)
        except Exception:
            groups = None
        if groups is None:
            return Response(
                {"error": "Your organization could not be resolved."},
                status=status.HTTP_403_FORBIDDEN,
            )
        group_ids = {str(group.get("id")) for group in groups.values() if group.get("id")}
        group_names = {str(group.get("name")) for group in groups.values() if group.get("name")}

        # Filtering on the tenant's publications also leaves out every
        # transfer with no publication.
        tenant_publications = DataspacePublication.objects.filter(_tenant_scope_q(group_ids, group_names))
        transfers = DataspaceTransfer.objects.filter(publication__in=tenant_publications).select_related(
            "publication__data_product"
        )
        if state:
            transfers = transfers.filter(state=state)
        if publication:
            transfers = transfers.filter(publication_id=int(publication))
        if since:
            transfers = transfers.filter(created_at__gte=since)

        transfers = transfers.order_by("-created_at", "-provider_pid")

        paginator = self.pagination_class()
        page = paginator.paginate_queryset(transfers, request, view=self)
        serializer = DataspaceTransferSerializer(page, many=True, context={"consumer_names": _consumer_names(page)})
        return paginator.get_paginated_response(serializer.data)


# ---------------------------------------------------------------------------
# The tenant's dataspace activity (SPEED-1468)
#
# Read only: the tenant's dataspace audit rows in one list, for its
# dataspace_user or dataspace_manager. Which rows belong to a tenant, and the
# row shape shared with the generic audit trail (#1342), live in activity.py.
# ---------------------------------------------------------------------------

DATASPACE_ACTIVITY_READ_SCOPE = "dataspace-activity:read"
SUPER_ADMIN_ROLE = "super_admin"
# Only the dataspace roles read the activity. An organization admin reads it
# through the dataspace_manager role their organization gives them; a team
# admin or an organization admin without a dataspace role does not.
# The manager sees the whole organization's activity.
ORGANIZATION_ACTIVITY_ROLES = {DATASPACE_MANAGER_ROLE}
# A dataspace user sees only their own teams' activity.
TEAM_ACTIVITY_ROLES = {DATASPACE_USER_ROLE}


def _parse_since(value):
    """An ISO 8601 date or date-time, aware; ``None`` when it is neither."""
    try:
        moment = parse_datetime(value)
        if moment is None:
            day = parse_date(value)
            if day is None:
                return None
            moment = datetime.combine(day, time.min)
    except ValueError:
        return None
    if timezone.is_naive(moment):
        moment = timezone.make_aware(moment)
    return moment


@dataclass
class ActivityRows:
    rows: object
    scope: activity.TenantActivityScope
    keycloak_admin: object


def _activity_rows(request):
    """The activity rows the caller may see, narrowed by the request's filters
    and search, for the list and its stats alike: ``(ActivityRows, None)``, or
    ``(None, error response)``."""
    keycloak_user_id = get_current_user_id(request)
    if not keycloak_user_id:
        return None, Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

    roles = _caller_roles(request)
    if SUPER_ADMIN_ROLE in roles or not roles & (ORGANIZATION_ACTIVITY_ROLES | TEAM_ACTIVITY_ROLES):
        return None, Response(
            {"error": "You do not have permission to perform this action."},
            status=status.HTTP_403_FORBIDDEN,
        )
    organization_wide = bool(roles & ORGANIZATION_ACTIVITY_ROLES)

    event_types = [value for value in request.query_params.getlist("type") if value]
    if any(event_type not in activity.ACTIVITY_EVENT_TYPES for event_type in event_types):
        return None, Response(
            {"error": f"Invalid type. Must be one of: {', '.join(activity.ACTIVITY_EVENT_TYPES)}."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    publication = request.query_params.get("publication")
    if publication and (not (publication.isascii() and publication.isdigit()) or int(publication) > 2**63 - 1):
        return None, Response(
            {"error": "Invalid publication. Must be a publication id."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    since_raw = request.query_params.get("since")
    since = _parse_since(since_raw) if since_raw else None
    if since_raw and since is None:
        return None, Response(
            {"error": "Invalid since. Must be an ISO 8601 date or date-time."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        keycloak_admin = get_keycloak_admin()
        groups = _organization_groups(keycloak_admin, keycloak_user_id)
    except Exception:
        keycloak_admin, groups = None, None
    if groups is None:
        return None, Response(
            {"error": "Your organization could not be resolved."},
            status=status.HTTP_403_FORBIDDEN,
        )

    # Only the caller's organizations that are sovereign tenants count:
    # their group ids scope the role rows, their tenants everything else.
    tenants, group_ids = [], set()
    for group in groups.values():
        # A group linked to more than one tenant is a data error; like the
        # manager scope, it counts as none of the caller's tenants rather
        # than showing either's rows.
        if SovereignTenant.objects.filter(keycloak_group_id=str(group.get("id") or "-")).count() > 1:
            continue
        tenant = _sovereign_tenant_for_organization(group)
        if tenant is None:
            continue
        tenants.append(tenant)
        if group.get("id"):
            group_ids.add(str(group["id"]))

    scope = activity.TenantActivityScope(tenants, group_ids)
    rows = scope.queryset()
    if not organization_wide:
        rows = scope.for_teams(rows, _caller_team_ids(request), keycloak_user_id)
    if event_types:
        rows = rows.filter(event_type__in=event_types)
    if publication:
        rows = scope.for_publication(rows, int(publication))
    if since:
        rows = rows.filter(timestamp__gte=since)
    rows = scope.search(
        rows,
        request.query_params.get("search"),
        keycloak_admin,
        event_types=request.query_params.getlist("search_type"),
    )
    return ActivityRows(rows, scope, keycloak_admin), None


class DataspaceActivityView(APIView):
    """Lists the tenant's dataspace activity, newest first.

    The tenant is read from the caller's organizations, direct or through a
    team, as the transfers list reads it. Every filter narrows the tenant's
    own rows, so a filter naming another tenant's publication finds nothing
    rather than that tenant's rows. Team-scoped callers see only their teams' rows.
    """

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"GET": DATASPACE_ACTIVITY_READ_SCOPE}

    @swagger_auto_schema(
        operation_summary="List my tenant's dataspace activity",
        tags=["Dataspace"],
        operation_description=(
            "Returns the caller's tenant's dataspace audit rows, newest first: dataspace role "
            "grants, revocations and refusals in its organization; publication drafts, "
            "submissions, withdrawals, team and organization decisions, revocations and "
            "manual-review changes; decisions on received access requests; the connector's "
            "negotiation, transfer, policy and catalogue events about the tenant's assets, from a "
            "connector that serves the tenant; the transfer worker's delivery events; and the "
            "lifecycle of the requests the tenant sent to a partner. "
            "Connector events the access-request queue marked as ignored are left out, and so "
            "are the connector's per-call Adapter API rows. Each row carries its time, type, "
            "actor (the user's id and display name, `connector`, or `system` for the transfer worker "
            "and the request expiry), resource (type, id, and the "
            "publication's id and product name when there is one) and a short summary; no "
            "token, payload or other audit metadata is ever returned. Filter with `?type=` "
            "(repeat it for several types), "
            "`?publication=` (a publication id) and `?since=` (an ISO 8601 date or date-time, "
            "inclusive); a value that names nothing answers 400. Search with `?search=` (and "
            "`?search_type=`). Page with `?page=` and "
            "`?page_size=` (50 by default, at most 200); `count` is the number of matching rows, and "
            "a page past the end answers the last page. Only the dataspace roles read it: "
            "`dataspace_manager` sees the whole organization's activity; `dataspace_user` sees only "
            "their own teams' publications and sent requests, and of the drafts only their own, never "
            "role changes. A `team_admin` or "
            "`organization_admin` without a dataspace role, and `super_admin`, have no access."
        ),
        manual_parameters=[
            openapi.Parameter(
                "type",
                openapi.IN_QUERY,
                type=openapi.TYPE_ARRAY,
                items=openapi.Items(type=openapi.TYPE_STRING, enum=list(activity.ACTIVITY_EVENT_TYPES)),
                collection_format="multi",
                required=False,
            ),
            openapi.Parameter("publication", openapi.IN_QUERY, type=openapi.TYPE_INTEGER, required=False),
            openapi.Parameter(
                "since", openapi.IN_QUERY, type=openapi.TYPE_STRING, format=openapi.FORMAT_DATETIME, required=False
            ),
            openapi.Parameter(
                "search",
                openapi.IN_QUERY,
                type=openapi.TYPE_STRING,
                required=False,
                description=(
                    "Text matched against the event code and id, the product name of the publication a row "
                    "is about, and the name of the person who acted (or of their organization)."
                ),
            ),
            openapi.Parameter(
                "search_type",
                openapi.IN_QUERY,
                type=openapi.TYPE_ARRAY,
                items=openapi.Items(type=openapi.TYPE_STRING),
                collection_format="multi",
                required=False,
                description=(
                    "Repeatable. Event types whose label, as the page shows it, contains the search text; "
                    "their rows match the search too. Unknown types are ignored."
                ),
            ),
            openapi.Parameter("page", openapi.IN_QUERY, type=openapi.TYPE_INTEGER, required=False),
            openapi.Parameter("page_size", openapi.IN_QUERY, type=openapi.TYPE_INTEGER, required=False),
        ],
        responses={
            200: openapi.Response("Activity", DataspaceActivityPageSerializer),
            400: "An unknown type, a publication that is not an id, or a since that is not a date",
            403: "Caller holds no dataspace role, is the super admin, or their organization could not be resolved",
        },
    )
    def get(self, request):
        found, error = _activity_rows(request)
        if error is not None:
            return error
        rows, scope, keycloak_admin = found.rows, found.scope, found.keycloak_admin

        paginator = DataspaceActivityPagination()
        # The id breaks ties between rows recorded in the same instant, so the
        # pages always split the rows the same way.
        page = paginator.paginate_queryset(rows.order_by("-timestamp", "-id"), request, view=self)
        return paginator.get_paginated_response(activity.build_rows(page, scope, keycloak_admin))


class DataspaceActivityStatsView(APIView):
    """GET dataspace-activity/stats/: the figures over the activity the list shows.

    Read with the same scope, filters and search as the list, so the figures
    always count the rows the list pages through.
    """

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"GET": DATASPACE_ACTIVITY_READ_SCOPE}

    @swagger_auto_schema(
        operation_summary="Figures over my tenant's dataspace activity",
        operation_description=(
            "How many rows the activity list holds under the same filters and search (`type`, "
            "`publication`, `since`, `search`, `search_type`): in all, today in the viewer's time zone "
            "(`?tz=`, an IANA name; UTC when missing or unknown) and over the last 7 days. "
            "Same access as the list."
        ),
        manual_parameters=[
            openapi.Parameter(
                "type",
                openapi.IN_QUERY,
                type=openapi.TYPE_ARRAY,
                items=openapi.Items(type=openapi.TYPE_STRING, enum=list(activity.ACTIVITY_EVENT_TYPES)),
                collection_format="multi",
                required=False,
            ),
            openapi.Parameter("publication", openapi.IN_QUERY, type=openapi.TYPE_INTEGER, required=False),
            openapi.Parameter("since", openapi.IN_QUERY, type=openapi.TYPE_STRING, required=False),
            openapi.Parameter(
                "search",
                openapi.IN_QUERY,
                type=openapi.TYPE_STRING,
                required=False,
                description=(
                    "Text matched against the event code and id, the product name of the publication a row "
                    "is about, and the name of the person who acted (or of their organization)."
                ),
            ),
            openapi.Parameter(
                "search_type",
                openapi.IN_QUERY,
                type=openapi.TYPE_ARRAY,
                items=openapi.Items(type=openapi.TYPE_STRING),
                collection_format="multi",
                required=False,
                description=(
                    "Repeatable. Event types whose label, as the page shows it, contains the search text; "
                    "their rows match the search too. Unknown types are ignored."
                ),
            ),
            openapi.Parameter("tz", openapi.IN_QUERY, type=openapi.TYPE_STRING, required=False),
        ],
        responses={
            200: openapi.Response("Figures", DataspaceActivityStatsSerializer),
            400: "An unknown type, a publication that is not an id, or a since that is not a date",
            403: "Caller holds no dataspace role, is the super admin, or their organization could not be resolved",
        },
    )
    def get(self, request):
        from audit_log.views import viewer_zone

        found, error = _activity_rows(request)
        if error is not None:
            return error
        rows = found.rows.order_by()
        now = timezone.now()
        start_of_today = now.astimezone(viewer_zone(request.query_params)).replace(
            hour=0, minute=0, second=0, microsecond=0
        )
        return Response(
            {
                "total_logs": rows.count(),
                "today": rows.filter(timestamp__gte=start_of_today).count(),
                "last_7_days": rows.filter(timestamp__gte=now - timedelta(days=7)).count(),
            }
        )


# The export holds at most this many rows, the newest.
ACTIVITY_EXPORT_MAX_ROWS = 10000
ACTIVITY_CSV_COLUMNS = [
    "time",
    "event_type",
    "summary",
    "actor_type",
    "actor_name",
    "actor_id",
    "resource_type",
    "resource_id",
    "publication_id",
    "product_name",
    "partner_name",
    "partner_did",
    "event_id",
]


class DataspaceActivityExportView(APIView):
    """GET dataspace-activity/export/: the activity the list shows, as a CSV file.

    Read with the same scope, filters and search as the list, newest first.
    Each line holds only what a list row holds: no token, payload or other
    audit metadata.
    """

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"GET": DATASPACE_ACTIVITY_READ_SCOPE}

    @swagger_auto_schema(
        operation_summary="Export my tenant's dataspace activity as CSV",
        operation_description=(
            "The rows the activity list holds under the same filters and search (`type`, `publication`, "
            "`since`, `search`, `search_type`), newest first, as a CSV file with the columns "
            + ", ".join(f"`{column}`" for column in ACTIVITY_CSV_COLUMNS)
            + f". At most {ACTIVITY_EXPORT_MAX_ROWS} rows; a file cut at that limit says so in "
            "X-Audit-Export-Limit, X-Audit-Export-Total and X-Audit-Export-Truncated. A cell a spreadsheet "
            "would run as a formula is written as plain text. Same access as the list."
        ),
        manual_parameters=[
            openapi.Parameter(
                "type",
                openapi.IN_QUERY,
                type=openapi.TYPE_ARRAY,
                items=openapi.Items(type=openapi.TYPE_STRING, enum=list(activity.ACTIVITY_EVENT_TYPES)),
                collection_format="multi",
                required=False,
            ),
            openapi.Parameter("publication", openapi.IN_QUERY, type=openapi.TYPE_INTEGER, required=False),
            openapi.Parameter("since", openapi.IN_QUERY, type=openapi.TYPE_STRING, required=False),
            openapi.Parameter("search", openapi.IN_QUERY, type=openapi.TYPE_STRING, required=False),
            openapi.Parameter(
                "search_type",
                openapi.IN_QUERY,
                type=openapi.TYPE_ARRAY,
                items=openapi.Items(type=openapi.TYPE_STRING),
                collection_format="multi",
                required=False,
            ),
        ],
        responses={
            200: "The CSV file",
            400: "An unknown type, a publication that is not an id, or a since that is not a date",
            403: "Caller holds no dataspace role, is the super admin, or their organization could not be resolved",
        },
    )
    def get(self, request):
        from audit_log.views import AuditLogExportView, _csv_cell

        found, error = _activity_rows(request)
        if error is not None:
            return error
        # Counted inside the caller's scope and filters, before the cut.
        total = found.rows.count()
        rows = found.rows.order_by("-timestamp", "-id")[:ACTIVITY_EXPORT_MAX_ROWS]
        shaped = activity.build_rows(rows, found.scope, found.keycloak_admin)

        response = HttpResponse(content_type="text/csv; charset=utf-8")
        stamp = timezone.now().strftime("%Y%m%d_%H%M%S")
        response["Content-Disposition"] = f'attachment; filename="dataspace_activity_{stamp}.csv"'
        response.write("\ufeff")  # lets Excel read the accents in names as UTF-8
        writer = csv.writer(response)
        writer.writerow(ACTIVITY_CSV_COLUMNS)
        for row in shaped:
            actor, resource, partner = row["actor"], row["resource"], row["partner"] or {}
            writer.writerow(
                _csv_cell(value)
                for value in (
                    row["time"].isoformat(),
                    row["type"],
                    row["summary"],
                    actor["type"],
                    actor["display_name"],
                    actor["user_id"],
                    resource["type"],
                    resource["id"],
                    resource["publication_id"],
                    resource["product_name"],
                    partner.get("name"),
                    partner.get("did"),
                    row["id"],
                )
            )
        return AuditLogExportView._mark_cut(response, ACTIVITY_EXPORT_MAX_ROWS, total)


# The statuses a team admin can filter their history by: everything a
# publication can be in once it has reached team review. ``pending_approval``
# is "approved by the team, waiting for the organization". A history lists
# only these, so its counts always add up to the rows it lists.
TEAM_HISTORY_STATUSES = (
    DataspacePublication.Status.PENDING_TEAM_REVIEW,
    DataspacePublication.Status.CHANGES_REQUESTED,
    DataspacePublication.Status.PENDING_APPROVAL,
    DataspacePublication.Status.APPROVED,
    DataspacePublication.Status.DATASPACE_REFUSED,
    DataspacePublication.Status.REJECTED,
    DataspacePublication.Status.WITHDRAWN,
    DataspacePublication.Status.REVOKED,
)

# The statuses an organization reviewer can filter their history by. The
# organization can send a publication back (``changes_requested``), after
# which it can be back in team review once resubmitted, or withdrawn; an
# approval the dataspace's rulebook then refuses is ``dataspace_refused``.
ORGANIZATION_HISTORY_STATUSES = (
    DataspacePublication.Status.PENDING_APPROVAL,
    DataspacePublication.Status.CHANGES_REQUESTED,
    DataspacePublication.Status.APPROVED,
    DataspacePublication.Status.DATASPACE_REFUSED,
    DataspacePublication.Status.REJECTED,
    DataspacePublication.Status.REVOKED,
    DataspacePublication.Status.PENDING_TEAM_REVIEW,
    DataspacePublication.Status.WITHDRAWN,
)

# What "waiting for the reviewer" is at each stage; ``decided=true`` leaves it out.
_PENDING_AT_STAGE = {
    "team": DataspacePublication.Status.PENDING_TEAM_REVIEW,
    "organization": DataspacePublication.Status.PENDING_APPROVAL,
}

_UNKNOWN_HISTORY_STATUS = "Unknown status filter."


class ReviewHistoryPagination(PageNumberPagination):
    """Pages of a review history.

    A page past the end is served as the last page rather than answering 404:
    a decision can empty the page a reviewer is on, and the refetch that
    follows must not turn into a load error.
    """

    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100

    def get_page_number(self, request, paginator):
        page_number = super().get_page_number(request, paginator)
        if page_number in self.last_page_strings:
            return paginator.num_pages
        try:
            page_number = int(page_number)
        except (TypeError, ValueError):
            return 1
        return min(max(page_number, 1), paginator.num_pages)

    def get_history_response(self, data, status_counts):
        return Response(
            {
                "count": self.page.paginator.count,
                "page": self.page.number,
                "page_size": self.page.paginator.per_page,
                "next": self.get_next_link(),
                "previous": self.get_previous_link(),
                "status_counts": status_counts,
                "results": data,
            }
        )


class DataspaceActivityPagination(ReviewHistoryPagination):
    """Pages of the dataspace activity, newest first, numbered as the audit trail's.

    A page past the end is the last page, as in a review history: a filter or
    a new row can move the page the viewer is on.
    """

    page_size = 50
    max_page_size = 200

    def get_paginated_response(self, data):
        return Response(
            {
                "count": self.page.paginator.count,
                "page": self.page.number,
                "page_size": self.page.paginator.per_page,
                "items": data,
            }
        )


_HISTORY_PARAMETERS = [
    openapi.Parameter(
        "status",
        openapi.IN_QUERY,
        description="Only publications in this status. Omit for every status.",
        type=openapi.TYPE_STRING,
    ),
    openapi.Parameter(
        "decided",
        openapi.IN_QUERY,
        description=(
            "`true` leaves out what is still waiting for this review (`pending_team_review` for the team "
            "history, `pending_approval` for the organization history). `status_counts` still counts it."
        ),
        type=openapi.TYPE_BOOLEAN,
    ),
    openapi.Parameter(
        "search",
        openapi.IN_QUERY,
        description="Matches the data product name, dataspace id, description or policy template.",
        type=openapi.TYPE_STRING,
    ),
    openapi.Parameter("page", openapi.IN_QUERY, description="Page number, from 1", type=openapi.TYPE_INTEGER),
    openapi.Parameter(
        "page_size", openapi.IN_QUERY, description="Rows per page (default 20, max 100)", type=openapi.TYPE_INTEGER
    ),
]


def _history_page(request, publications, *, statuses, pending_status, serializer_class, view):
    """Filter, count and paginate a history scope, or answer 400 for an unknown status.

    Only the stage's own statuses are listed. The counts are taken after the
    search and before the status and ``decided`` filters, so each count is what
    that status filter would show for the same search, and one answer gives a
    client both the waiting count and the history counts.
    """
    status_filter = (request.query_params.get("status") or "").strip()
    if status_filter and status_filter not in statuses:
        return Response({"status": [_UNKNOWN_HISTORY_STATUS]}, status=status.HTTP_400_BAD_REQUEST)
    decided_only = (request.query_params.get("decided") or "").strip().lower() in ("1", "true")

    publications = publications.filter(status__in=statuses)

    search = (request.query_params.get("search") or "").strip()
    if search:
        publications = publications.filter(
            Q(data_product__name__icontains=search)
            | Q(dataspace_id__icontains=search)
            | Q(description__icontains=search)
            | Q(policy_template_ref__icontains=search)
        )

    status_counts = {value: 0 for value in statuses}
    for row in publications.order_by().values("status").annotate(total=Count("pk")):
        status_counts[row["status"]] = row["total"]

    if status_filter:
        publications = publications.filter(status=status_filter)
    if decided_only:
        publications = publications.exclude(status=pending_status)

    publications = publications.select_related("data_product", "sovereign_tenant")
    if status_filter == pending_status:
        # What is waiting for the reviewer, oldest first, as the queue lists
        # it: the longest-waiting submissions stay on the first page.
        publications = publications.order_by("published_at", "id")
    else:
        # The most recent decision at any stage first; a publication nobody
        # has decided yet by when it was created. A withdraw, a revoke or a
        # resubmit records no time a history can sort on, so it does not
        # move a row.
        latest_decided_at = (
            PublicationApprovalDecision.objects.filter(publication=OuterRef("pk"))
            .order_by("-decided_at")
            .values("decided_at")[:1]
        )
        publications = publications.annotate(
            decided_or_created_at=Coalesce(Subquery(latest_decided_at), "published_at")
        ).order_by("-decided_or_created_at", "-id")
    publications = with_review_decisions(publications)

    paginator = ReviewHistoryPagination()
    page = paginator.paginate_queryset(publications, request, view=view)
    return paginator.get_history_response(
        serializer_class(page, many=True, context=display_names_context(page)).data, status_counts
    )


def _decided_at_stage(stage):
    return Exists(PublicationApprovalDecision.objects.filter(publication=OuterRef("pk"), stage=stage))


def _administered_team_ids(reviewer):
    """The ids of the teams in the caller's organization whose recorded admin is the caller.

    One Keycloak read per request, however many teams the organization has:
    the organization's teams come back with their attributes, and each is
    checked with the same rule as ``_administers_team``. An unreadable
    Keycloak gives no team, so the history fails closed.
    """
    try:
        teams = reviewer.admin.get_group_children(reviewer.organization_id, {"briefRepresentation": False}) or []
    except Exception:
        logger.exception("team-review history: could not read the teams of %s", reviewer.organization_path)
        return []
    return sorted(str(team["id"]) for team in teams if team.get("id") and _is_recorded_admin(reviewer, team))


class TeamReviewHistoryView(APIView):
    """Lists the publications of the caller's teams that reached team review.

    The same scope as the team queue: the caller's tenant, which must take
    part in the dataspace (``_resolve_team_reviewer`` refuses a suspended or
    not-joined one, as for the queue), and the teams the caller is the
    recorded ``team_admin`` of. A publication is listed once it
    has reached team review, whatever has happened to it since, with the team's
    latest decision on it. The team reviewer's comment is not included.
    """

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"GET": DATASPACE_TEAM_REVIEW_SCOPE}

    @swagger_auto_schema(
        operation_summary="List my team's publications that reached team review, pending and decided",
        tags=["Dataspace"],
        operation_description=(
            "Returns the publications, in the caller's tenant, of the teams the caller is the recorded "
            "`team_admin` of, that have reached team review at least once: waiting for it "
            "(`pending_team_review`), sent back (`changes_requested`), approved by the team "
            "(`pending_approval`) and what the organization decided after (`approved`, `rejected`, "
            "`revoked`), rejected by the team (`rejected`), or withdrawn by the drafter (`withdrawn`). "
            "Each row is the team queue's row plus `team_decision`, the team's latest decision with "
            "its revision; the team reviewer's comment is not included. What is waiting "
            "(`status=pending_team_review`) is listed oldest first, as the queue lists it; anything "
            "else by most recent decision, or by creation while undecided. Paginated; `status_counts` "
            "gives the rows per status for the same search, and `decided=true` leaves out what is "
            "still waiting. Authority and the refusal of a suspended or not-joined organization are "
            "the same as for the queue."
        ),
        manual_parameters=_HISTORY_PARAMETERS,
        responses={
            200: openapi.Response("Team review history", TeamReviewHistoryPageSerializer),
            400: "Unknown status filter",
            403: "Caller has no organization, it is not a sovereign tenant, or it is suspended or not joined",
            409: "Caller belongs to more than one organization",
        },
    )
    def get(self, request):
        reviewer, error = _resolve_team_reviewer(request)
        if error is not None:
            return error

        # Reached team review: waiting for it now, or decided at it once. A
        # publication withdrawn with no team decision counts only when the
        # organization never decided it either: it can then only have been
        # withdrawn from team review. Once the organization stage can send a
        # publication back (SPEED-1285), one that skipped team review can be
        # withdrawn too, and it never reached this team.
        publications = (
            DataspacePublication.objects.filter(sovereign_tenant=reviewer.tenant)
            .annotate(
                reached_team_review=_decided_at_stage(PublicationApprovalDecision.Stage.TEAM),
                reached_organization_review=_decided_at_stage(PublicationApprovalDecision.Stage.ORGANIZATION),
            )
            .filter(
                Q(status=DataspacePublication.Status.PENDING_TEAM_REVIEW)
                | Q(reached_team_review=True)
                | Q(status=DataspacePublication.Status.WITHDRAWN, reached_organization_review=False)
            )
            .filter(data_product__team__id__in=_administered_team_ids(reviewer))
        )

        return _history_page(
            request,
            publications,
            statuses=TEAM_HISTORY_STATUSES,
            pending_status=_PENDING_AT_STAGE["team"],
            serializer_class=TeamReviewHistorySerializer,
            view=self,
        )


class ApprovalHistoryView(APIView):
    """Lists the publications of the caller's tenants that reached organization review.

    The same scope as the organization queue: the ``dataspace_manager`` role,
    membership of the publishing tenant's group, and only tenants that take
    part in the dataspace; a caller none of whose tenants takes part is refused
    with the queue's 403 (SPEED-1581). A publication is listed once
    it has reached organization review, with the organization's latest decision
    and the team decision on the revision it applies to.
    """

    permission_classes = [IsKeycloakAuthenticated, IsTenantDataspaceManager]
    keycloak_scopes = {"GET": "dataspace-publication:read"}

    @swagger_auto_schema(
        operation_summary="List my tenants' publications that reached organization review, pending and decided",
        tags=["Dataspace"],
        operation_description=(
            "Returns the publications of the tenants the caller belongs to that have reached "
            "organization review at least once: waiting for it (`pending_approval`), approved, "
            "refused by the dataspace (`dataspace_refused`), rejected or since revoked, and sent back "
            "(`changes_requested`, then back in team review after a resubmit, or withdrawn). Only "
            "tenants that take part in the dataspace are listed. Each row is the organization queue's "
            "row plus `organization_decision`, the latest organization decision with its revision; "
            "`team_decision` is the team decision on the current revision while the publication waits "
            "for the organization, and on the revision the organization decided otherwise (null when "
            "team review did not take part). What is waiting (`status=pending_approval`) is listed "
            "oldest first, as the queue lists it; anything else by most recent decision, or by creation "
            "while undecided. Paginated; `status_counts` gives the rows per status for the same search, "
            "and `decided=true` leaves out what is still waiting. The caller must hold "
            "`dataspace_manager`."
        ),
        manual_parameters=_HISTORY_PARAMETERS,
        responses={
            200: openapi.Response("Organization review history", ApprovalHistoryPageSerializer),
            400: "Unknown status filter",
            403: "Caller does not hold dataspace_manager, or none of their organizations takes part",
            409: "Caller belongs to more than one organization",
        },
    )
    def get(self, request):
        keycloak_user_id = get_current_user_id(request)
        if not keycloak_user_id:
            return Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

        refusal = _refuse_scope_not_taking_part(*IsTenantDataspaceManager.caller_group_scope(request), keycloak_user_id)
        if refusal is not None:
            return refusal

        publications = (
            IsTenantDataspaceManager.scope_to_caller_tenants(request, DataspacePublication.objects.all())
            .filter(SovereignTenant.takes_part_q("sovereign_tenant"))
            .annotate(reached_organization_review=_decided_at_stage(PublicationApprovalDecision.Stage.ORGANIZATION))
            .filter(Q(status=DataspacePublication.Status.PENDING_APPROVAL) | Q(reached_organization_review=True))
        )

        return _history_page(
            request,
            publications,
            statuses=ORGANIZATION_HISTORY_STATUSES,
            pending_status=_PENDING_AT_STAGE["organization"],
            serializer_class=ApprovalHistorySerializer,
            view=self,
        )


def _member_organizations(admin, user_id):
    """The organizations a person belongs to, direct or through a team.

    Returns a dict of top-level group path -> the organization's Keycloak
    group, or ``None`` when Keycloak cannot be read, so callers fail closed.
    The same reading as ``_organization_scope``, but each of the person's own
    top-level groups is fetched by path instead of listing every group in the
    realm: this runs on every load of the drafter's screen. A group fetched by
    path carries its attributes, so the recorded admin can be read from it
    directly, as ``may_create_team_in_org`` does. The Governance Group is a
    top-level group that is not an organization.

    Kept separate from ``_organization_groups`` (SPEED-1274), which reads the
    same memberships but lists every group in the realm and returns summaries
    without attributes: reusing it here would add that full listing to every
    read of the setting, and a second lookup per change for the recorded
    admin.
    """
    try:
        user_groups = admin.get_user_groups(user_id) or []
        top_level_paths = set()
        for group in user_groups:
            parts = str(group.get("path") or "").split("/")
            if len(parts) >= 2 and parts[1] and parts[1] != GOVERNANCE_GROUP:
                top_level_paths.add(f"/{parts[1]}")
        organizations = {}
        for path in sorted(top_level_paths):
            organization = admin.get_group_by_path(path)
            if organization and organization.get("name") != GOVERNANCE_GROUP:
                organizations[path] = organization
    except Exception:
        logger.exception("team-review-setting: could not read the organizations of user %s", user_id)
        return None
    return organizations


def _resolve_member_tenant(user_id):
    """The organization and sovereign tenant a person belongs to.

    Returns ``(organization, tenant, refusal)``, where ``refusal`` is ``None``
    or the reason the tenant cannot be attributed. A person in more than one
    organization is never attributed to one of them.
    """
    try:
        organizations = _member_organizations(get_keycloak_admin(), user_id)
    except Exception:
        logger.exception("team-review-setting: keycloak admin unavailable for user %s", user_id)
        organizations = None
    if organizations is None:
        return None, None, "organization_unresolved"
    if len(organizations) > 1:
        return None, None, "caller_in_multiple_organizations"
    if not organizations:
        return None, None, "not_a_tenant_member"
    organization = next(iter(organizations.values()))
    try:
        tenant = _sovereign_tenant_for_organization(organization)
    except AmbiguousTenantError:
        # Two tenants on one organization: refused rather than one picked.
        return organization, None, "tenant_ambiguous"
    if tenant is None:
        return organization, None, "tenant_not_found"
    return organization, tenant, None


def _tenant_refusal_response(reason):
    if reason == "organization_unresolved":
        # An outage the caller cannot cause, so not hidden behind the 404:
        # the drafter's screen must not read it as "no tenant".
        return Response(
            {"error": "The identity provider is unavailable, please retry."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    if reason == "caller_in_multiple_organizations":
        return Response(
            {"error": "You belong to more than one organization; the tenant cannot be determined."},
            status=status.HTTP_409_CONFLICT,
        )
    if reason == "tenant_ambiguous":
        return Response(
            {"error": "More than one tenant is linked to your organization; the tenant cannot be determined."},
            status=status.HTTP_409_CONFLICT,
        )
    # Not a member and no tenant for the organization answer the same, so the
    # endpoint cannot be used to probe tenants.
    return Response({"error": "Tenant not found."}, status=status.HTTP_404_NOT_FOUND)


def _team_review_setting_body(tenant):
    setting = TenantTeamReviewSetting.objects.filter(tenant=tenant).first()
    return {
        "tenant_id": str(tenant.id),
        "organization_name": tenant.org_name,
        "team_review_enabled": team_review_enabled(tenant),
        "updated_by": setting.updated_by_keycloak_user_id if setting else None,
        "updated_at": setting.updated_at if setting else None,
    }


_TEAM_REVIEW_SETTING_RESPONSE = openapi.Response(
    "The tenant's team review setting",
    openapi.Schema(
        type=openapi.TYPE_OBJECT,
        properties={
            "tenant_id": openapi.Schema(type=openapi.TYPE_STRING, format=openapi.FORMAT_UUID),
            "organization_name": openapi.Schema(type=openapi.TYPE_STRING),
            "team_review_enabled": openapi.Schema(type=openapi.TYPE_BOOLEAN),
            "updated_by": openapi.Schema(type=openapi.TYPE_STRING, x_nullable=True),
            "updated_at": openapi.Schema(type=openapi.TYPE_STRING, format=openapi.FORMAT_DATETIME, x_nullable=True),
        },
    ),
)


class TeamReviewSettingView(APIView):
    """The caller's tenant's switch for team review (ADR 2026-09-24 §3).

    With team review on, a submitted publication goes to the owning team's
    ``team_admin`` before organization review; with it off, straight to
    organization review. Organization review is not a setting. A tenant that
    never changed it reads as on.

    The tenant is always the caller's own organization, resolved from their
    token, never from the path or body. Any member of the tenant, directly or
    through a team, may read it so the drafter's screen can show whether team
    review applies. Only the administrator recorded on that organization may
    change it, the same check as role grants: neither the global
    ``organization_admin`` realm role on its own nor the host (``super_admin``)
    is enough. The body is read only once the caller is known to be that
    administrator, so a malformed probe tells the recorded admin (400) apart
    from anyone else (403). A member of a tenant that does not take part in the
    dataspace (suspended, or not yet active) is refused with a 403 on both, by
    the same check, answer and audit reason as every other dataspace endpoint
    (``_refuse_caller_tenant``, SPEED-1581).

    A caller outside any tenant gets the same 404 as a tenant that does not
    exist; a caller in more than one organization, or whose organization has
    more than one tenant, gets a 409; Keycloak that cannot be read gets a 503.

    Every change (old value -> new value) is written to the audit log in the
    same transaction as the change, so a change that cannot be audited is not
    made. Refused changes are audited too; a refusal changes nothing, so one
    whose audit row cannot be written still stands and is logged as an error
    with its details. Setting the value it already has writes nothing.
    """

    permission_classes = [IsKeycloakAuthenticated]
    # GET: user:read is held by every tenant role (standard_user, team_admin,
    # organization_admin). PATCH: the organization admin's dataspace scope,
    # the one role grants use.
    keycloak_scopes = {"GET": "user:read", "PATCH": "dataspace-role:update"}

    def _audit_denied(self, actor_id, *, reason, tenant=None, organization=None, requested=None):
        recorded = audit_logger.log_event(
            event_type="DATASPACE_TEAM_REVIEW_SETTING_CHANGE_DENIED",
            resource_type="sovereign_tenant" if tenant else "user",
            resource_id=tenant.id if tenant else actor_id,
            user_id=actor_id,
            metadata={
                "reason": reason,
                "sovereign_tenant_id": str(tenant.id) if tenant else None,
                "sovereign_tenant": tenant.org_name if tenant else None,
                "organization_id": str(organization.get("id")) if organization else None,
                "requested_team_review_enabled": requested,
            },
        )
        if not recorded:
            # log_event swallows its own errors; the refusal stands either
            # way, so at least keep the attempt in the application log.
            logger.error(
                "team-review-setting refusal NOT AUDITED: actor=%s reason=%s tenant=%s organization=%s requested=%s",
                actor_id,
                reason,
                tenant.id if tenant else None,
                organization.get("id") if organization else None,
                requested,
            )

    @swagger_auto_schema(
        operation_summary="Read my tenant's team review setting",
        tags=["Dataspace"],
        operation_description=(
            "Whether submitted publications of the caller's tenant go through team review before organization "
            "review. The tenant is the caller's own organization. A tenant that never changed it reads as on."
        ),
        responses={
            200: _TEAM_REVIEW_SETTING_RESPONSE,
            401: "Caller could not be resolved",
            403: "Caller's tenant does not take part in the dataspace (suspended, or not yet active)",
            404: "Caller belongs to no tenant",
            409: "Caller is in more than one organization, or the organization has more than one tenant",
            503: "Keycloak cannot be read",
        },
    )
    def get(self, request):
        actor_id = get_current_user_id(request)
        if not actor_id:
            return Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

        _, tenant, refusal = _resolve_member_tenant(actor_id)
        if refusal:
            return _tenant_refusal_response(refusal)
        not_taking_part = _refuse_caller_tenant(tenant, actor_id)
        if not_taking_part:
            return not_taking_part

        return Response(_team_review_setting_body(tenant))

    @swagger_auto_schema(
        operation_summary="Switch my tenant's team review on or off",
        tags=["Dataspace"],
        operation_description=(
            "Only the organization's recorded admin may change it. The tenant is the caller's own organization, "
            "never one named in the body. Every change and every refused attempt is audited; setting the current "
            "value again writes nothing."
        ),
        request_body=TeamReviewSettingUpdateSerializer,
        responses={
            200: _TEAM_REVIEW_SETTING_RESPONSE,
            400: "team_review_enabled (boolean) is required",
            401: "Caller could not be resolved",
            403: (
                "Caller is not the organization's recorded admin, or their tenant does not take part in the "
                "dataspace (suspended, or not yet active)"
            ),
            404: "Caller belongs to no tenant",
            409: "Caller is in more than one organization, or the organization has more than one tenant",
            500: "The change could not be audited; nothing was changed",
            503: "Keycloak cannot be read",
        },
    )
    def patch(self, request):
        actor_id = get_current_user_id(request)
        if not actor_id:
            # No actor means no one to attribute an audit row to.
            logger.warning("team-review-setting DENIED: reason=unresolved_actor")
            return Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

        # What the caller asked for, recorded on a refusal before the body is
        # validated; anything but a boolean is recorded as unknown.
        raw = request.data if hasattr(request.data, "get") else {}
        attempted = raw.get("team_review_enabled")
        attempted = attempted if isinstance(attempted, bool) else None

        def refuse(reason, response, *, tenant=None, organization=None):
            logger.warning("team-review-setting DENIED: actor=%s reason=%s", actor_id, reason)
            self._audit_denied(actor_id, reason=reason, tenant=tenant, organization=organization, requested=attempted)
            return response

        forbidden = Response(
            {"error": "Only the organization admin can switch team review on or off."},
            status=status.HTTP_403_FORBIDDEN,
        )

        if ORGANIZATION_ADMIN_ROLE not in _caller_roles(request):
            return refuse("not_organization_admin", forbidden)

        organization, tenant, refusal = _resolve_member_tenant(actor_id)
        if refusal:
            return refuse(refusal, _tenant_refusal_response(refusal), organization=organization)

        # The organization's own recorded administrator, not the global realm
        # role and not membership (SPEED-995 review).
        if get_recorded_organization_admin_id(organization) != actor_id:
            return refuse("not_recorded_organization_admin", forbidden, tenant=tenant, organization=organization)

        # A tenant that does not take part in the dataspace (suspended, or not
        # yet active) is refused as on every other dataspace endpoint, with the
        # shared answer and audit reason (SPEED-1581).
        not_taking_part = _not_taking_part(tenant)
        if not_taking_part:
            return refuse(
                not_taking_part,
                _refuse_caller_tenant(tenant, actor_id),
                tenant=tenant,
                organization=organization,
            )

        # A malformed body from the recorded admin is refused without an audit
        # row, as for role grants: nothing was attempted.
        body = TeamReviewSettingUpdateSerializer(data=request.data)
        if not body.is_valid():
            return Response(body.errors, status=status.HTTP_400_BAD_REQUEST)
        requested = body.validated_data["team_review_enabled"]

        try:
            with transaction.atomic():
                # Lock the tenant, not the setting: before the first change
                # there is no setting row to lock, and two first changes must
                # not both read the default.
                SovereignTenant.objects.select_for_update().get(pk=tenant.pk)
                previous = team_review_enabled(tenant)
                if previous != requested:
                    TenantTeamReviewSetting.objects.update_or_create(
                        tenant=tenant,
                        defaults={"team_review_enabled": requested, "updated_by_keycloak_user_id": actor_id},
                    )
                    # Written in the transaction and allowed to raise: the
                    # audit log is the setting's history, so a change it
                    # cannot record is rolled back.
                    AuditLog.objects.create(
                        event_type="DATASPACE_TEAM_REVIEW_SETTING_CHANGED",
                        user_id=actor_id,
                        resource_type="sovereign_tenant",
                        resource_id=tenant.id,
                        metadata={
                            "sovereign_tenant_id": str(tenant.id),
                            "sovereign_tenant": tenant.org_name,
                            "organization_id": str(organization.get("id")),
                            "old_team_review_enabled": previous,
                            "new_team_review_enabled": requested,
                        },
                    )
        except Exception:
            logger.exception("team-review-setting FAILED: actor=%s tenant=%s", actor_id, tenant.id)
            return Response(
                {"error": "The setting could not be changed; nothing was changed."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        return Response(_team_review_setting_body(tenant))

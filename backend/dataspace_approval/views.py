import logging

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Q
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from core.permissions import IsKeycloakAuthenticated
from data_product.models import DataProduct
from dataspace.models import DataspacePublication
from dataspace.policy_rules import build_policy_content, stamp_rules
from tenant_mgmt.models import SovereignTenant
from utils.audit_logger import audit_logger
from utils.keycloak_auth import (
    GOVERNANCE_GROUP,
    get_current_user,
    get_current_user_id,
    get_current_user_organizations,
    get_keycloak_admin,
    get_recorded_organization_admin_id,
)

from .models import PublicationApprovalDecision
from .serializers import (
    DATASPACE_ROLE_CHOICES,
    ApprovalDecisionRequestSerializer,
    DataspaceRoleGrantSerializer,
    PendingPublicationSerializer,
    PublicationApprovalDecisionSerializer,
    PublicationDraftCreateSerializer,
    PublicationDraftSerializer,
    PublicationDraftUpdateSerializer,
    _PublishableProductSerializer,
)

logger = logging.getLogger(__name__)

ACTION_TYPE = PublicationApprovalDecision.ActionType.DATASPACE_PUBLICATION_APPROVAL

# Authority is the additive realm role plus membership of the publishing
# tenant's Keycloak group. A platform privilege (super_admin) does not grant
# it, and an organization_admin only decides when they also hold the role.
# Authority requires both tenant membership and the manager role.
DATASPACE_MANAGER_ROLE = "dataspace_manager"

# Who may hand those roles out: the tenant's own organization admin, and only
# inside their own organization (same ADR, "granted by the tenant's own
# organization admin"). A platform privilege does not grant this either.
ORGANIZATION_ADMIN_ROLE = "organization_admin"

_DECISION_TO_STATUS = {
    PublicationApprovalDecision.Decision.APPROVED: DataspacePublication.Status.APPROVED,
    PublicationApprovalDecision.Decision.REJECTED: DataspacePublication.Status.REJECTED,
}

_EVENT_TYPE_FOR_DECISION = {
    PublicationApprovalDecision.Decision.APPROVED: "DATASPACE_PUBLICATION_APPROVED",
    PublicationApprovalDecision.Decision.REJECTED: "DATASPACE_PUBLICATION_REJECTED",
}

_EVENT_TYPE_FOR_ROLE_ACTION = {
    "grant": "DATASPACE_ROLE_GRANTED",
    "revoke": "DATASPACE_ROLE_REVOKED",
}


def _caller_roles(request):
    """The caller's composite realm roles, as a set of role names."""
    current_user = get_current_user(request) or {}
    return set(current_user.get("roles") or [])


def _org_group_scope(user_id):
    """Return (group_ids, group_names) for a user's top-level Keycloak groups.

    Organizations are Keycloak top-level groups; the group id is the org id.
    Works for any user id, so the same lookup scopes the caller *and* the
    member being acted on. Returns empty sets if Keycloak cannot be reached,
    so authority fails closed rather than admitting anyone.
    """
    try:
        organizations = get_current_user_organizations(user_id) or []
    except Exception:
        return set(), set()
    group_ids = {str(org.get("id")) for org in organizations if org.get("id")}
    group_names = {str(org.get("name")) for org in organizations if org.get("name")}
    return group_ids, group_names


def _organization_scope(admin, user_id):
    """The organizations a user belongs to, direct or through a team.

    Returns a dict of top-level group path -> organization name, or ``None``
    when Keycloak cannot be read, so callers fail closed. People sit either
    in the organization group itself or in one of its teams
    (``/organization/team``), so the top level of each group path is the
    organization — the same reading ``may_administer_team`` uses for teams.
    The Governance Group is a top-level group that is not an organization.

    Kept separate from ``_org_group_scope`` on purpose: the approval views
    keep their direct-membership semantics, which is its own decision.
    """
    try:
        user_groups = admin.get_user_groups(user_id) or []
        organizations = admin.get_groups() or []
    except Exception:
        return None

    names_by_path = {
        str(group.get("path")): str(group.get("name"))
        for group in organizations
        if group.get("path") and group.get("name") and group.get("name") != GOVERNANCE_GROUP
    }

    scope = {}
    for group in user_groups:
        parts = str(group.get("path") or "").split("/")
        if len(parts) < 2 or not parts[1]:
            continue
        top_level = f"/{parts[1]}"
        if top_level in names_by_path:
            scope[top_level] = names_by_path[top_level]
    return scope


def _tenant_scope_q(group_ids, group_names):
    """A Q limiting publications to tenants the caller belongs to.

    ``SovereignTenant.keycloak_group_id`` is the link to the Keycloak group.
    Tenants provisioned before the link existed fall back to matching the
    stored ``org_name`` against the caller's group names. The fallback can be
    dropped once ``backfill_tenant_keycloak_group_ids`` has been run on every
    host, so the tenant link is never derived from a renameable group name.
    """
    q = Q(sovereign_tenant__keycloak_group_id__in=group_ids)
    if group_names:
        q |= Q(sovereign_tenant__keycloak_group_id="", sovereign_tenant__org_name__in=group_names)
    return q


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


class PendingApprovalsView(APIView):
    """Lists the pending publications the caller may decide.

    Only publications of tenants the caller belongs to are returned, and only
    when the caller holds ``dataspace_manager``. The tenant scope is applied in
    the query, so another tenant's ids are never even looked up.
    """

    # KeycloakMiddleware reads keycloak_scopes off view_func.cls before DRF
    # runs and denies any view that does not declare it.
    permission_classes = [IsKeycloakAuthenticated]
    keycloak_scopes = {"GET": "dataspace-publication:read"}

    def get(self, request):
        keycloak_user_id = get_current_user_id(request)
        if not keycloak_user_id:
            return Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

        if DATASPACE_MANAGER_ROLE not in _caller_roles(request):
            return Response(
                {"error": "You do not hold the dataspace_manager role for any tenant."},
                status=status.HTTP_403_FORBIDDEN,
            )

        group_ids, group_names = _org_group_scope(keycloak_user_id)
        publications = (
            DataspacePublication.objects.filter(
                status=DataspacePublication.Status.PENDING_APPROVAL,
            )
            .filter(_tenant_scope_q(group_ids, group_names))
            .select_related("data_product", "sovereign_tenant")
            .distinct()
        )

        return Response(PendingPublicationSerializer(publications, many=True).data)


class DecideApprovalView(APIView):
    """Records a ``dataspace_manager``'s binding decision on a pending publication.

    The caller must hold the ``dataspace_manager`` role and belong to the
    publication's tenant group. The publication is looked up *within the
    caller's tenants*, so a manager of tenant A receives the same 404 for a
    missing id and for an id that belongs to tenant B — no id oracle.
    """

    permission_classes = [IsKeycloakAuthenticated]
    keycloak_scopes = {"POST": "dataspace-publication:approve"}

    def _audit_denied(self, publication, keycloak_user_id, *, reason):
        if publication is None:
            return
        audit_logger.log_event(
            event_type="DATASPACE_PUBLICATION_APPROVAL_DENIED",
            resource_type="dataspace_publication",
            resource_id=publication.asset_id,
            user_id=keycloak_user_id,
            metadata={"reason": reason, "dataspace_id": publication.dataspace_id},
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

        group_ids, group_names = _org_group_scope(keycloak_user_id)
        publication = (
            DataspacePublication.objects.select_related("data_product", "sovereign_tenant")
            .filter(_tenant_scope_q(group_ids, group_names))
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

        # No self-approval: the organization reviewer must be a different person
        # from the drafter. Refused before the status check so it cannot be used
        # to probe state.
        if _is_drafter(publication, keycloak_user_id):
            self._audit_denied(publication, keycloak_user_id, reason="self_approval_refused")
            return Response(
                {"error": "You cannot approve or reject a publication you drafted."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if publication.status != DataspacePublication.Status.PENDING_APPROVAL:
            return Response(
                {"error": "Publication is not pending approval."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        body = ApprovalDecisionRequestSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        decision = body.validated_data["decision"]
        reason = body.validated_data["reason"].strip()

        tenant = publication.sovereign_tenant

        try:
            with transaction.atomic():
                publication.status = _DECISION_TO_STATUS[decision]
                publication.save(update_fields=["status"])

                decision_record = PublicationApprovalDecision.objects.create(
                    publication=publication,
                    action_type=ACTION_TYPE,
                    # This endpoint is the organization-review stage; the team
                    # stage and the per-version decisions come later (ADR §3).
                    stage=PublicationApprovalDecision.Stage.ORGANIZATION,
                    decision=decision,
                    reason=reason,
                    publication_asset_id_snapshot=publication.asset_id,
                    publication_dataspace_id_snapshot=publication.dataspace_id,
                    decided_by_keycloak_user_id=keycloak_user_id,
                    sovereign_tenant_id_snapshot=tenant.id,
                    sovereign_tenant_org_name_snapshot=tenant.org_name,
                )
        except IntegrityError:
            return Response(
                {"error": "Publication has already been decided."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        audit_logger.log_event(
            event_type=_EVENT_TYPE_FOR_DECISION[decision],
            resource_type="dataspace_publication",
            resource_id=publication.asset_id,
            user_id=keycloak_user_id,
            metadata={
                "dataspace_id": publication.dataspace_id,
                "data_product_id": str(publication.data_product_id),
                "sovereign_tenant": tenant.org_name,
                "decided_by": keycloak_user_id,
                "action_type": ACTION_TYPE,
                "reason": reason,
            },
        )

        return Response(
            {
                "publication": PendingPublicationSerializer(publication).data,
                "decision": PublicationApprovalDecisionSerializer(decision_record).data,
            }
        )


class DataspaceRoleGrantsView(APIView):
    """Grants or revokes a tenant's additive dataspace roles.

    The authority to hand the roles out is the administrator recorded on the
    target organization itself. ``organization_admin`` is a realm role global
    to the user, so holding it *and* belonging to some other organization is
    not administration of that organization (SPEED-995 review); the recorded
    ``organization_admin`` attribute of the group named in the request is
    what decides, exactly as ``may_create_team_in_org`` reads it.

    The target must belong to that organization, either directly or through
    one of its teams (``/organization/team`` paths), and must sit in no other
    organization: the dataspace roles are realm roles, so changing one for a
    member of several organizations would change it for every organization
    they belong to, which the caller does not administer. Such a request is
    refused with a 409 until the roles are scoped per organization.

    Everything fails closed: an unreachable Keycloak means the caller cannot
    be confirmed as the recorded administrator or the member's organizations
    cannot be read, both of which are refused. An organization that does not
    exist, a caller who does not administer it and a member who does not
    belong to it all get the same 404, so the endpoint cannot be used to
    probe another tenant. Every refusal is written to the audit log.
    """

    permission_classes = [IsKeycloakAuthenticated]
    keycloak_scopes = {"POST": "dataspace-role:update"}

    def _audit_denied(
        self,
        actor_id,
        *,
        target_user_id=None,
        organization_id=None,
        role_name=None,
        action=None,
        reason,
    ):
        audit_logger.log_event(
            event_type="DATASPACE_ROLE_CHANGE_DENIED",
            resource_type="user",
            resource_id=target_user_id or actor_id,
            user_id=actor_id,
            metadata={
                "reason": reason,
                "organization_id": organization_id,
                "target_user_id": target_user_id,
                "role": role_name,
                "action": action,
            },
        )

    def post(self, request):
        actor_id = get_current_user_id(request)
        if not actor_id:
            return Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

        if ORGANIZATION_ADMIN_ROLE not in _caller_roles(request):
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
        target_user_id = body.validated_data["user_id"].strip()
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

        # The roles are realm roles: for a member of several organizations a
        # change made here would also take effect in the organizations the
        # caller does not administer. Refuse until the roles are scoped.
        if len(member_organizations) > 1:
            logger.warning(
                "dataspace-role DENIED: actor=%s target=%s organization=%s reason=member_in_multiple_organizations",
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
                reason="member_in_multiple_organizations",
            )
            return Response(
                {
                    "error": "The member belongs to more than one organization; a dataspace role cannot be changed for them."
                },
                status=status.HTTP_409_CONFLICT,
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

DATASPACE_USER_ROLE = "dataspace_user"

# One UMA scope covers the drafting surface: list/detail, the eligible
# products list, create, edit, submit and discard. It is granted to
# dataspace_user only, and every view still re-checks the role and ownership.
DATASPACE_DRAFTING_SCOPE = "dataspace-publication:draft"

# How a publication in each state is announced to the caller.
_DRAFTING_EVENT_TYPES = {
    "created": "DATASPACE_PUBLICATION_DRAFT_CREATED",
    "submitted": "DATASPACE_PUBLICATION_SUBMITTED",
    "discarded": "DATASPACE_PUBLICATION_DRAFT_DISCARDED",
}

# Non-draft publications of the caller's tenant are visible to every
# dataspace_user of that tenant; drafts only to their drafter.
_NON_DRAFT_STATUSES = (
    DataspacePublication.Status.PENDING_APPROVAL,
    DataspacePublication.Status.APPROVED,
    DataspacePublication.Status.REJECTED,
    DataspacePublication.Status.REVOKED,
)

# A product/dataspace pair may have at most one publication still in play.
# Until versioned approval lands (SPEED-1259), a second one could only
# collide at decision time with the unique-approved constraint. The open
# statuses live on the model, shared with the partial unique constraint.
_OPEN_PUBLICATION_CONFLICT = (
    "A publication for this data product and dataspace is already a draft, under review or approved."
)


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
    if DATASPACE_USER_ROLE not in _caller_roles(request):
        return Response(
            {"error": "You do not hold the dataspace_user role for any tenant."},
            status=status.HTTP_403_FORBIDDEN,
        )
    return None


def _resolve_caller_tenant(request):
    """Resolve the single sovereign tenant the caller drafts for.

    Returns ``(tenant, error_response)``. The tenant comes from the signed-in
    person's organization, never from the request body. A caller in more than
    one organization is refused with a 409, as the role-grant endpoint does:
    a realm identity cannot be attributed to an ambiguous tenant. A caller in
    no organization, or whose organization has no sovereign tenant, is
    refused with a 403.
    """
    keycloak_user_id = get_current_user_id(request)
    if not keycloak_user_id:
        return None, Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)

    try:
        organizations = get_current_user_organizations(keycloak_user_id) or []
    except Exception:
        return None, Response(
            {"error": "Your organization could not be resolved."},
            status=status.HTTP_403_FORBIDDEN,
        )

    # The Governance Group is a top-level group but not an organization, so
    # membership of it never makes the caller's tenant ambiguous.
    organizations = [org for org in organizations if (org.get("name") or "") != GOVERNANCE_GROUP]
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

    organization = organizations[0]
    tenant = None
    organization_id = str(organization.get("id") or "")
    if organization_id:
        tenant = SovereignTenant.objects.filter(keycloak_group_id=organization_id).order_by("created_at").first()
    if tenant is None:
        # Tenants provisioned before the group link existed are matched by
        # name, the same fallback the approval queries use.
        tenant = (
            SovereignTenant.objects.filter(keycloak_group_id="", org_name=str(organization.get("name") or ""))
            .order_by("created_at")
            .first()
        )
    if tenant is None:
        return None, Response(
            {"error": "Your organization is not provisioned as a sovereign tenant."},
            status=status.HTTP_403_FORBIDDEN,
        )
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


def _next_status_after_submit(publication):
    """The stage a submitted draft goes to.

    Straight to organization review for now. The team-review stage and the
    tenant's switch for it (SPEED-1259) go here: when a tenant switches team
    review on, a submitted draft goes to the team stage first.
    """
    return DataspacePublication.Status.PENDING_APPROVAL


def _audit_publication_event(event_type, publication, keycloak_user_id, *, tenant, revision=None):
    audit_logger.log_event(
        event_type=event_type,
        resource_type="dataspace_publication",
        resource_id=publication.asset_id,
        user_id=keycloak_user_id,
        metadata={
            "dataspace_id": publication.dataspace_id,
            "data_product_id": str(publication.data_product_id),
            "sovereign_tenant": tenant.org_name,
            "status": publication.status,
            "revision": publication.revision if revision is None else revision,
        },
    )


class PublishableProductsView(APIView):
    """Lists the caller's products they may draft a publication for.

    Only products of the caller's own teams, in the caller's tenant, whose
    access type is in ``DATASPACE_PUBLISHABLE_ACCESS_TYPES``. Each product
    carries its existing publications per dataspace and their status, so the
    publish wizard can show "draft in X" or "live in Y".
    """

    permission_classes = [IsKeycloakAuthenticated]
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
    are visible to every ``dataspace_user`` of the tenant. Creating checks
    that the product belongs to one of the caller's teams in the caller's
    tenant and carries a publishable access type (SPEED-1267).
    """

    permission_classes = [IsKeycloakAuthenticated]
    keycloak_scopes = {"GET": DATASPACE_DRAFTING_SCOPE, "POST": DATASPACE_DRAFTING_SCOPE}

    @swagger_auto_schema(
        operation_summary="List my tenant's publications",
        tags=["Dataspace"],
        operation_description=("Returns the caller's tenant's publications. Drafts are visible only to their drafter."),
        responses={200: openapi.Response("List of publications", PublicationDraftSerializer(many=True))},
    )
    def get(self, request):
        denied = _require_dataspace_user(request)
        if denied is not None:
            return denied
        tenant, error = _resolve_caller_tenant(request)
        if error is not None:
            return error
        keycloak_user_id = get_current_user_id(request)

        publications = (
            DataspacePublication.objects.filter(sovereign_tenant=tenant)
            .filter(
                Q(status=DataspacePublication.Status.DRAFT, published_by_keycloak_id=keycloak_user_id)
                | Q(status__in=_NON_DRAFT_STATUSES)
            )
            .select_related("data_product", "sovereign_tenant")
            .order_by("-published_at", "-id")
        )
        return Response(PublicationDraftSerializer(publications, many=True).data)

    @swagger_auto_schema(
        operation_summary="Create a publication draft",
        tags=["Dataspace"],
        operation_description=(
            "Creates a draft for one of the caller's own team's data products. The "
            "drafter and tenant come from the token; body values for them are ignored. "
            "Status flow: `draft` → `pending_approval` → `approved` / `rejected`."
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

        # One open publication per product and dataspace: without versioned
        # approval (SPEED-1259) a second one could only collide at decision
        # time with the unique-approved constraint.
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
    drafter. Edits and discards require the caller to be that drafter and the
    publication to still be a draft; otherwise the answer is 409.
    """

    permission_classes = [IsKeycloakAuthenticated]
    keycloak_scopes = {
        "GET": DATASPACE_DRAFTING_SCOPE,
        "PATCH": DATASPACE_DRAFTING_SCOPE,
        "DELETE": DATASPACE_DRAFTING_SCOPE,
    }

    @swagger_auto_schema(
        operation_summary="Get a publication",
        tags=["Dataspace"],
        operation_description=(
            "Returns one of the caller's tenant's publications. Another person's draft "
            "answers 404, the same as a publication that does not exist."
        ),
        responses={
            200: openapi.Response("Publication", PublicationDraftSerializer),
            404: "Publication not found or not visible to the caller",
        },
    )
    def get(self, request, publication_id):
        denied = _require_dataspace_user(request)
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
            "Edits a draft's metadata and rules. Only the drafter may edit, and only "
            "while the publication is a draft; otherwise 409. Eligibility of the data "
            "product is re-checked."
        ),
        request_body=PublicationDraftUpdateSerializer,
        responses={
            200: openapi.Response("Draft updated", PublicationDraftSerializer),
            400: "Access type is not publishable (or malformed body)",
            403: "Caller does not hold dataspace_user",
            404: "Publication not found or not the caller's own draft",
            409: "Publication is not a draft (or caller is in more than one organization)",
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

            if publication.status != DataspacePublication.Status.DRAFT:
                return Response(
                    {"error": "Only a draft can be edited."},
                    status=status.HTTP_409_CONFLICT,
                )

            body = PublicationDraftUpdateSerializer(data=request.data)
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
                publication.rules = stamp_rules(update["rules"], keycloak_user_id)
                update_fields.append("rules")
            for field in ("dataspace_id", "visibility", "description", "policy_template_ref"):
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
            "while the publication is a draft; otherwise 409."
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
    """Submits the caller's own draft for review.

    The draft moves to ``pending_approval`` and its revision is incremented;
    the first submit makes it 1. Eligibility of the data product is re-checked
    so a product that became unpublishable after drafting is refused here too.
    """

    permission_classes = [IsKeycloakAuthenticated]
    keycloak_scopes = {"POST": DATASPACE_DRAFTING_SCOPE}

    @swagger_auto_schema(
        operation_summary="Submit a publication draft",
        tags=["Dataspace"],
        operation_description=(
            "Moves the caller's own draft from `draft` to `pending_approval`. It then "
            "appears in the organization reviewer's pending approvals, where the existing "
            "decide endpoint approves or rejects it. Only a draft can be submitted; "
            "otherwise 409."
        ),
        responses={
            200: openapi.Response("Draft submitted", PublicationDraftSerializer),
            400: "Access type is not publishable",
            403: "Caller does not hold dataspace_user",
            404: "Publication not found or not the caller's own draft",
            409: "Publication is not a draft (or caller is in more than one organization)",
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

            if publication.status != DataspacePublication.Status.DRAFT:
                return Response(
                    {"error": "Only a draft can be submitted."},
                    status=status.HTTP_409_CONFLICT,
                )

            try:
                _assert_product_is_publishable(
                    publication.data_product, tenant=tenant, team_ids=_caller_team_ids(request)
                )
            except PublishEligibilityError as exc:
                return Response({"error": exc.detail}, status=exc.status_code)

            publication.status = _next_status_after_submit(publication)
            publication.revision = publication.revision + 1
            publication.save(update_fields=["status", "revision"])

            _audit_publication_event(_DRAFTING_EVENT_TYPES["submitted"], publication, keycloak_user_id, tenant=tenant)

        return Response(PublicationDraftSerializer(publication).data)

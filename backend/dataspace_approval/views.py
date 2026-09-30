import logging

from django.db import IntegrityError, transaction
from django.db.models import Q
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from core.permissions import IsKeycloakAuthenticated
from dataspace.models import DataspacePublication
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

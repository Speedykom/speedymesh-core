"""Who may commit for a tenant in the dataspace.

Authority is the additive ``dataspace_manager`` realm role *and* membership of
the owning tenant's Keycloak group, checked together: the role alone lets a
manager of tenant B act on tenant A, and membership alone lets any member of
tenant A act for it.

A platform privilege grants none of this. ``super_admin`` is not exempt here
the way it is from ``IsNotOrganizationAdmin``: the host takes no part in a
tenant's decisions, in any deployment , so a super admin without
the role is refused like anyone else. ``organization_admin`` on its own is
refused too, and is not blocked when it comes with the role.
"""

import logging

from django.db.models import Count, Q
from rest_framework import status
from rest_framework.exceptions import APIException
from rest_framework.permissions import BasePermission

from tenant_mgmt.models import SovereignTenant
from utils.audit_logger import audit_logger
from utils.keycloak_auth import (
    GOVERNANCE_GROUP,
    get_current_user,
    get_current_user_id,
    get_current_user_organizations,
    get_current_user_teams,
)

logger = logging.getLogger(__name__)

DATASPACE_MANAGER_ROLE = "dataspace_manager"
DATASPACE_USER_ROLE = "dataspace_user"
MULTI_ORGANIZATION_DATASPACE_ROLE_ERROR = (
    "The member belongs to more than one organization, so a dataspace role cannot be used."
)


class MultipleOrganizationDataspaceMember(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = MULTI_ORGANIZATION_DATASPACE_ROLE_ERROR
    default_code = "multiple_organizations"


def caller_roles(request):
    """The caller's composite realm roles, as a set of role names."""
    current_user = get_current_user(request) or {}
    return set(current_user.get("roles") or [])


def org_group_scope(user_id):
    """Return (group_ids, group_names) for a user's organization groups.

    Organizations are Keycloak top-level groups; teams contribute their
    organization's name so that indirect membership counts for the
    multi-organization guard. Works for any user id, so the same lookup
    scopes the caller and the member being acted on.
    """
    try:
        organizations = get_current_user_organizations(user_id) or []
        teams = get_current_user_teams(user_id) or []
    except Exception:
        return set(), set()
    group_ids = set()
    group_names = set()
    for org in organizations:
        path = org.get("path") or ""
        # Organization groups are top-level, except for the reserved Governance Group.
        if path.count("/") != 1 or org.get("name") == GOVERNANCE_GROUP:
            continue
        if org.get("id"):
            group_ids.add(str(org["id"]))
        if org.get("name"):
            group_names.add(str(org["name"]))
    group_names.update(
        str(team["organization"])
        for team in teams
        if team.get("organization") and team["organization"] != GOVERNANCE_GROUP
    )
    return group_ids, group_names


def ensure_single_organization_dataspace_member(request, group_ids, group_names):
    """Refuse and audit any dataspace-role holder whose global role spans organizations."""
    roles = caller_roles(request) & {DATASPACE_MANAGER_ROLE, DATASPACE_USER_ROLE}
    if roles and (len(group_ids) > 1 or len(group_names) > 1):
        user_id = get_current_user_id(request)
        if user_id:
            audit_logger.log_event(
                event_type="DATASPACE_ROLE_USE_DENIED",
                resource_type="user",
                resource_id=user_id,
                request=request,
                user_id=user_id,
                metadata={
                    "reason": "member_in_multiple_organizations",
                    "roles": sorted(roles),
                    "organizations": sorted(group_names),
                    "path": getattr(request, "path", ""),
                    "method": getattr(request, "method", ""),
                },
            )
        raise MultipleOrganizationDataspaceMember()


def tenant_scope_q(group_ids, group_names):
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


def tenants_in_scope(group_ids, group_names):
    """The sovereign tenants of these organization groups, matched as ``tenant_scope_q`` matches them."""
    q = Q(keycloak_group_id__in=group_ids)
    if group_names:
        q |= Q(keycloak_group_id="", org_name__in=group_names)
    return SovereignTenant.objects.filter(q)


def _without_ambiguous_groups(group_ids):
    """Drop the groups linked to more than one sovereign tenant.

    ``keycloak_group_id`` is indexed but not unique. Two tenants on one
    organization is a data error, and drafting refuses it with a 409; here
    such a group counts as none of the caller's tenants, so the manager gets
    the same empty queue and 404 as for a tenant that is not theirs, rather
    than deciding for either. ``org_name`` is unique, so the name fallback
    cannot be ambiguous.
    """
    if not group_ids:
        return group_ids
    ambiguous = set(
        SovereignTenant.objects.filter(keycloak_group_id__in=group_ids)
        .values("keycloak_group_id")
        .annotate(tenants=Count("id"))
        .filter(tenants__gt=1)
        .values_list("keycloak_group_id", flat=True)
    )
    for group_id in sorted(ambiguous):
        logger.error("dataspace manager scope: more than one sovereign tenant is linked to organization %s", group_id)
    return group_ids - ambiguous


def _caller_tenant_scope(request):
    """``org_group_scope`` for the caller, read from Keycloak once per request.

    A group linked to more than one tenant is left out
    (``_without_ambiguous_groups``). The scope as read, with those groups, is
    kept on the request too (``_caller_group_scope``).
    """
    scope = getattr(request, "_dataspace_tenant_scope", None)
    if scope is None:
        user_id = get_current_user_id(request)
        group_ids, group_names = org_group_scope(user_id) if user_id else (set(), set())
        request._dataspace_group_scope = (group_ids, group_names)
        scope = (_without_ambiguous_groups(group_ids), group_names)
        request._dataspace_tenant_scope = scope
    return scope


def _caller_group_scope(request):
    """The caller's organization groups as read, before ambiguous groups are left out."""
    _caller_tenant_scope(request)
    return request._dataspace_group_scope


class IsSingleOrganizationDataspaceMember(BasePermission):
    """Refuse dataspace-role holders whose membership cannot be scoped to one organization."""

    @staticmethod
    def caller_group_scope(request):
        """The caller's organization groups, including a group linked to more than one tenant."""
        return _caller_group_scope(request)

    def has_permission(self, request, view):
        if caller_roles(request) & {DATASPACE_MANAGER_ROLE, DATASPACE_USER_ROLE}:
            ensure_single_organization_dataspace_member(request, *_caller_group_scope(request))
        return True


class IsTenantDataspaceManager(IsSingleOrganizationDataspaceMember):
    """The caller holds ``dataspace_manager`` and belongs to the resource's tenant.

    ``has_permission`` checks the manager role, so a caller without it is
    refused before any lookup; a role holder belonging to multiple
    organizations gets a 409 because realm roles cannot distinguish which
    organization granted them. The tenant half needs the resource: views look it up
    through ``scope_to_caller_tenants`` so that an id in another tenant and an
    id that does not exist both answer 404 (no id oracle), and
    ``has_object_permission`` checks the object they got, for views that look
    it up any other way. Both read the same tenant link.

    The resource must carry a ``sovereign_tenant``; a resource without one
    belongs to no tenant and is refused.
    """

    message = "You do not hold the dataspace_manager role for this tenant."

    def has_permission(self, request, view):
        if DATASPACE_MANAGER_ROLE not in caller_roles(request):
            return False
        return super().has_permission(request, view)

    def has_object_permission(self, request, view, obj):
        tenant = getattr(obj, "sovereign_tenant", None)
        if tenant is None:
            return False
        group_ids, group_names = _caller_tenant_scope(request)
        if tenant.keycloak_group_id:
            return tenant.keycloak_group_id in group_ids
        return tenant.org_name in group_names

    @staticmethod
    def caller_group_scope(request):
        """``(group_ids, group_names)`` of the caller's organizations, including a group linked to two tenants.

        For telling whether the caller's organization takes part in the dataspace at all: an ambiguous group is a
        data error, not an organization that never joined.
        """
        return _caller_group_scope(request)

    @staticmethod
    def scope_to_caller_tenants(request, queryset):
        """Limit ``queryset`` to resources of the tenants the caller belongs to."""
        group_ids, group_names = _caller_tenant_scope(request)
        return queryset.filter(tenant_scope_q(group_ids, group_names))

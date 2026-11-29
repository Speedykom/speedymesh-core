"""The organization admin decides for the organization in the dataspace (SPEED-1445).

Under the role model of ADR 2026-09-24 (section 2) the organization admin is the organization's only decider and holds
the ``dataspace_manager`` role. It is given automatically when the organization joins, which is when it is provisioned
as a sovereign tenant, and it moves with the recorded organization admin when a new admin is recorded.

Nothing here may break the thing it follows: provisioning a tenant or changing an organization's admin still succeeds
when the role cannot be given. The result says what happened, and the command that backfills tenants that already
joined can be run again.
"""

import logging
import uuid

from keycloak.exceptions import KeycloakGetError

from utils.audit_logger import audit_logger
from utils.keycloak_auth import GOVERNANCE_GROUP, get_keycloak_admin, get_recorded_organization_admin_id

from .models import SovereignTenant

logger = logging.getLogger(__name__)

DATASPACE_MANAGER_ROLE = "dataspace_manager"

# The person behind an automatic grant that no signed-in person started (a command), not a user.
DECIDER_ACTOR_ID = uuid.uuid5(uuid.NAMESPACE_URL, "speedymesh:actor:dataspace-decider-role")

GRANTED = "granted"
ALREADY_HELD = "already_held"
NO_ORGANIZATION = "no_organization"
NO_RECORDED_ADMIN = "no_recorded_admin"
DATASPACE_NOT_ENABLED = "dataspace_not_enabled"
SEVERAL_ORGANIZATIONS = "several_organizations"
FAILED = "failed"


def _find_group(admin, tenant):
    """The tenant's organization group: by its linked id, or by name for a tenant that was never linked."""
    if tenant.keycloak_group_id:
        try:
            return admin.get_group(tenant.keycloak_group_id)
        except KeycloakGetError as exc:
            if getattr(exc, "response_code", None) != 404:
                raise
    for group in admin.get_groups() or []:
        if group.get("name") == tenant.org_name and group.get("name") != GOVERNANCE_GROUP:
            return admin.get_group(group["id"])
    return None


def _tenant_for(group):
    """The tenant of this organization group, matched by id and then by name, as drafting does."""
    tenant = SovereignTenant.objects.filter(keycloak_group_id=str(group.get("id") or "")).first()
    if tenant is None:
        tenant = SovereignTenant.objects.filter(keycloak_group_id="", org_name=str(group.get("name") or "")).first()
    return tenant


def _takes_part(tenant):
    return tenant is not None and tenant.takes_part


def _organizations_of(admin, user_id):
    """The organizations a person belongs to, directly or through a team: the top level of each group path."""
    return {
        str(group.get("path")).split("/")[1]
        for group in admin.get_user_groups(user_id) or []
        if group.get("path")
        and len(str(group["path"]).split("/")) > 1
        and str(group["path"]).split("/")[1]
        and str(group["path"]).split("/")[1] != GOVERNANCE_GROUP
    }


def person_dataspace_standing(admin, user_id):
    """Whether this person's organization has joined the dataspace, and if not, whether it is suspended.

    Returns ``(joined, suspended)``. An organization has joined while its
    sovereign tenant takes part (``SovereignTenant.takes_part``): a suspended
    or removed tenant has not (SPEED-1581). ``suspended`` is true only when no
    organization of the person takes part and one of them is suspended, so the
    screens can say why the dataspace is gone rather than show a generic page.

    The answer drives which dataspace screens the person is offered, so a
    person whose Keycloak groups cannot be read counts as joined: showing a
    screen is harmless, the endpoints behind it still refuse, and hiding it
    wrongly would lock people out on a Keycloak blip.
    """
    try:
        top_levels = {
            "/" + str(group["path"]).split("/")[1]
            for group in admin.get_user_groups(user_id) or []
            if group.get("path") and len(str(group["path"]).split("/")) > 1 and str(group["path"]).split("/")[1]
        }
        organizations = [
            group
            for group in admin.get_groups() or []
            if str(group.get("path")) in top_levels and group.get("name") != GOVERNANCE_GROUP
        ]
    except Exception:
        logger.exception("Could not read the organizations of user %s", user_id)
        return True, False
    tenants = [_tenant_for(group) for group in organizations]
    joined = any(_takes_part(tenant) for tenant in tenants)
    suspended = not joined and any(tenant is not None and tenant.is_suspended for tenant in tenants)
    return joined, suspended


def person_organization_has_joined(admin, user_id):
    """Whether any organization this person belongs to has joined the dataspace (``person_dataspace_standing``)."""
    return person_dataspace_standing(admin, user_id)[0]


def _holds_role(admin, user_id):
    return any(role.get("name") == DATASPACE_MANAGER_ROLE for role in admin.get_realm_roles_of_user(user_id) or [])


def _audit(event_type, target_user_id, organization_id, action, *, request, actor_id, reason=None):
    metadata = {
        "role": DATASPACE_MANAGER_ROLE,
        "action": action,
        "organization_id": organization_id,
        "target_user_id": target_user_id,
        "automatic": True,
    }
    if reason:
        metadata["reason"] = reason
    # A change made by a signed-in person is attributed to them. One that nobody started (a command) is attributed
    # to the decider actor, so the audit log never silently drops it.
    audit_logger.log_event(
        event_type=event_type,
        resource_type="user",
        resource_id=target_user_id,
        request=request,
        user_id=actor_id or (None if request is not None else DECIDER_ACTOR_ID),
        metadata=metadata,
    )


def _give(admin, user_id, organization, *, request, actor_id):
    organization_id = str(organization.get("id") or "")
    try:
        realm_role = admin.get_realm_role(DATASPACE_MANAGER_ROLE)
    except KeycloakGetError as exc:
        if getattr(exc, "response_code", None) == 404:
            # A realm without the dataspace roles: the feature is off here, so there is nothing to give.
            return DATASPACE_NOT_ENABLED
        raise
    if len(_organizations_of(admin, user_id)) > 1:
        # The roles are realm roles: a grant for one organization would take effect in the others too.
        _audit(
            "DATASPACE_ROLE_CHANGE_DENIED",
            user_id,
            organization_id,
            "grant",
            request=request,
            actor_id=actor_id,
            reason="member_in_multiple_organizations",
        )
        return SEVERAL_ORGANIZATIONS
    if _holds_role(admin, user_id):
        return ALREADY_HELD
    admin.assign_realm_roles(user_id, roles=[realm_role])
    _audit("DATASPACE_ROLE_GRANTED", user_id, organization_id, "grant", request=request, actor_id=actor_id)
    return GRANTED


def _take(admin, user_id, organization, *, request, actor_id):
    organization_id = str(organization.get("id") or "")
    try:
        realm_role = admin.get_realm_role(DATASPACE_MANAGER_ROLE)
    except KeycloakGetError as exc:
        if getattr(exc, "response_code", None) == 404:
            return DATASPACE_NOT_ENABLED
        raise
    if not _holds_role(admin, user_id):
        return ALREADY_HELD
    admin.delete_realm_roles_of_user(user_id, [realm_role])
    _audit("DATASPACE_ROLE_REVOKED", user_id, organization_id, "revoke", request=request, actor_id=actor_id)
    return GRANTED


def organization_admin_id_of(tenant, *, admin=None):
    """The tenant's recorded organization admin, who decides for it in the dataspace; None when there is none."""
    admin = admin or get_keycloak_admin()
    organization = _find_group(admin, tenant)
    return get_recorded_organization_admin_id(organization) if organization else None


def give_organization_admin_the_manager_role(tenant, *, request=None, actor_id=None, admin=None):
    """Give the tenant's recorded organization admin the manager role. Returns what happened, never raises."""
    try:
        admin = admin or get_keycloak_admin()
        organization = _find_group(admin, tenant)
        if organization is None:
            return NO_ORGANIZATION
        # The link by id survives a rename of the organization, which the match by name does not.
        if not tenant.keycloak_group_id:
            tenant.keycloak_group_id = str(organization.get("id") or "")
            tenant.save(update_fields=["keycloak_group_id"])
        admin_id = get_recorded_organization_admin_id(organization)
        if not admin_id:
            return NO_RECORDED_ADMIN
        return _give(admin, admin_id, organization, request=request, actor_id=actor_id)
    except Exception:
        logger.exception("dataspace manager role for tenant %s organization admin FAILED", tenant.id)
        return FAILED


def move_manager_role(organization_id, old_admin_id, new_admin_id, *, request=None, actor_id=None, admin=None):
    """A new organization admin was recorded: take the role from the old one and give it to the new one.

    Only for an organization that has joined, and never raises, so changing the admin still succeeds. Both changes
    are audited.
    """
    try:
        admin = admin or get_keycloak_admin()
        organization = admin.get_group(organization_id)
        if _tenant_for(organization) is None:
            return NO_ORGANIZATION
        if old_admin_id and old_admin_id != new_admin_id:
            _take(admin, old_admin_id, organization, request=request, actor_id=actor_id)
        return _give(admin, new_admin_id, organization, request=request, actor_id=actor_id)
    except Exception:
        logger.exception("dataspace manager role move for organization %s FAILED", organization_id)
        return FAILED

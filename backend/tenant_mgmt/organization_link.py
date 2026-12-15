"""The one place a tenant is matched to its organization by name (SPEED-1592).

A tenant belongs to the organization whose Keycloak group id it carries, and everything reads that link only: an
organization can be renamed and its old name taken by a new organization, so a name read later can point at the
wrong one. The name is read once, when the super admin adds the organization to the dataspace and has just picked
it, before the tenant is created, and the group id found then is kept for good. A retry of a failed add reuses it
and never reads the name again.
"""

import logging

from django.db import IntegrityError, transaction

from utils.keycloak_auth import get_all_orgs

from .models import SovereignTenant

logger = logging.getLogger(__name__)

# Why a tenant was added without a link, kept on the tenant so the super admin sees it next to the organization.
ORGANIZATION_LINK_ERROR_KEY = "organization_link_error"


class OrganizationLinkError(Exception):
    """The organization cannot be added to the dataspace, so no tenant is created."""


class OrganizationsUnreadable(OrganizationLinkError):
    """Keycloak could not be read. Nothing is created, so adding the organization again is safe."""


class OrganizationAlreadyInDataspace(OrganizationLinkError):
    """The organization already has a tenant, under the name it had when it was added."""


def organization_group_for(org_name):
    """The Keycloak group id of the organization a tenant is being added for, read once, before it is created.

    The name matches in any case. Returns ``(group_id, name, "")`` when exactly one organization carries the name,
    with the organization's own spelling of it. Returns ``("", org_name, reason)`` when none or several do: the
    tenant is then added without a link (an organization added under a name no organization has yet) and is refused
    everywhere until it is linked by hand. Raises ``OrganizationsUnreadable`` when Keycloak cannot be read, and
    ``OrganizationAlreadyInDataspace`` when the organization already has a tenant (it was renamed after it joined),
    so no second tenant is created for it.
    """
    try:
        organizations = get_all_orgs()
    except Exception as exc:
        logger.exception("Could not read the organizations to add %r to the dataspace", org_name)
        raise OrganizationsUnreadable("The organizations could not be read. Try again in a moment.") from exc

    matches = [
        org
        for org in organizations or []
        if org.get("id") and str(org.get("name") or "").casefold() == org_name.casefold()
    ]
    if not matches:
        return "", org_name, f"No organization is named {org_name!r}, so the tenant is not linked to one."
    if len(matches) > 1:
        return "", org_name, f"{len(matches)} organizations are named {org_name!r}, so the tenant is not linked to one."

    group_id = str(matches[0]["id"])
    existing = SovereignTenant.objects.filter(keycloak_group_id=group_id).first()
    if existing is not None:
        raise OrganizationAlreadyInDataspace(
            f"This organization already takes part in the dataspace, as {existing.org_name!r}."
        )
    return group_id, str(matches[0]["name"]), ""


def new_tenant_fields(org_name, group_id, link_error):
    """The link fields of a tenant being created: its group id, or why it has none."""
    if link_error:
        logger.warning("Adding %r to the dataspace without a link: %s", org_name, link_error)
        return {"keycloak_group_id": "", "metadata": {ORGANIZATION_LINK_ERROR_KEY: link_error}}
    return {"keycloak_group_id": group_id}


def create_tenant(org_name, group_id, link_error, **fields):
    """Create the tenant with the link read by ``organization_group_for``.

    The checks before it read first and write after, so two adds of the same organization at the same moment can
    both pass them. The unique ``org_name`` and ``keycloak_group_id`` let only one of them create the tenant, and the
    other is refused here as ``OrganizationAlreadyInDataspace`` (409) instead of ending in a database error.
    """
    try:
        with transaction.atomic():
            return SovereignTenant.objects.create(
                org_name=org_name, **fields, **new_tenant_fields(org_name, group_id, link_error)
            )
    except IntegrityError as exc:
        raise OrganizationAlreadyInDataspace(
            "This organization was just added to the dataspace by another request."
        ) from exc

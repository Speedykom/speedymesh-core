import json
import logging

from django.http import JsonResponse
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from keycloak.exceptions import KeycloakPostError
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from access_request.models import AccessRequest
from core.roles import UserRole
from data_contract.models import DataContract
from data_product.models import DataProduct
from invitations.models import UserInvitation
from tenant_mgmt.decider import move_manager_role, person_dataspace_standing
from utils.audit_logger import audit_logger
from utils.group_names import clashing_name, is_reserved_organization_name
from utils.keycloak_auth import (
    GOVERNANCE_GROUP,
    get_all_org_admins,
    get_current_user_id,
    get_keycloak_admin,
    get_recorded_organization_admin_id,
    organization_has_any_admin_role_holder,
    retrieve_current_user_id,
)
from utils.keycloak_directory_sync import upsert_organization
from utils.policy_team_manager import can_remove_from_group

from .directory import organizations

logger = logging.getLogger(__name__)


def _organization_name_error(admin, name, exclude_id=None):
    """A 409 if the name is reserved or taken in any case, else None."""
    if is_reserved_organization_name(name):
        return JsonResponse({"error": f"'{name}' is a reserved name."}, status=409)
    clash = clashing_name(name, admin.get_groups(), exclude_id=exclude_id)
    if clash:
        return JsonResponse({"error": f"organization '{clash}' already exists."}, status=409)
    return None


def _mirror_organization(group_id, name):
    """Copy a just-created or just-renamed Keycloak organization into the local
    Organization table.

    Best-effort: Keycloak already holds the change by the time this runs, so a
    local failure is logged and never fails the request. The row is then repaired
    by the next ``manage.py sync_keycloak_directory`` run.
    """
    try:
        upsert_organization({"id": group_id, "name": name})
    except Exception:
        logger.exception("Failed to mirror organization %s locally; sync_keycloak_directory will repair it", group_id)


def _record_organization_admin(keycloak_admin, group_id, admin_id):
    """Record who administers this organization directly on its own group.

    Mirrors the ``team_admin`` attribute teams already carry on their own
    group. It's the only reliable way to answer "who administers *this*
    organization" — ``organization_admin`` is a realm role global to the
    user, not scoped to any one organization, so scanning a group's members
    for a role holder (the previous approach, still used by
    ``get_organization_admin``) returns whichever member with that role
    Keycloak lists first, which may administer a *different* org entirely
    (see SPEED-995 review).

    Best-effort: a failure here does not fail organization creation or
    reassignment, since the group membership and role grant — the parts a
    user actually notices — already succeeded by the time this runs. It
    does mean checks reading this attribute fail closed for this org until
    it is retried or backfilled (``backfill_organization_admins``), which
    is the safe direction to fail. Returns whether the attribute was written.
    """
    try:
        user = keycloak_admin.get_user(admin_id)
        group = keycloak_admin.get_group(group_id)
        if "attributes" not in group:
            group["attributes"] = {}
        group["attributes"]["organization_admin"] = [
            f"{user['firstName']} {user['lastName']}",
            user["username"],
            user["email"],
            user["id"],
        ]
        keycloak_admin.update_group(group_id=group_id, payload=group)
        return True
    except Exception:
        logger.exception("Failed to record organization_admin attribute for org %s", group_id)
        return False


def _listed_organization_admin(keycloak_admin, organization, members, recorded, role_holder_ids, organization_names):
    """The member the organization list shows as admin, or ``None`` (SPEED-2086).

    The admin recorded on the organization itself, while still a member.
    Otherwise backfill_organization_admins' rule: exactly one member holds
    the organization_admin realm role and none of their groups (teams
    included) sits in another organization. On top of that they must be
    recorded as no organization's admin. The role is global to the user, so
    anyone else may only belong here (SPEED-995). The Governance Group never
    gets one.
    """
    # Imported here: the command imports this module.
    from organization.management.commands.backfill_organization_admins import _other_organizations

    recorded_id = recorded[organization["id"]]
    by_id = {member.get("id"): member for member in members}
    if recorded_id and recorded_id in by_id:
        return by_id[recorded_id]
    if organization.get("name") not in organization_names:
        return None
    admins = [member for member in members if member.get("id") in role_holder_ids]
    if len(admins) != 1 or admins[0]["id"] in set(recorded.values()):
        return None
    if _other_organizations(keycloak_admin, admins[0], organization, organization_names):
        return None
    return admins[0]


# Create your views here.
class OrganizationsView(APIView):
    keycloak_scopes = {
        "GET": "organization:read",
        "POST": "organization:add",
        "PUT": "organization:update",
        "DELETE": "organization:remove",
    }

    @swagger_auto_schema(
        operation_summary="List organizations or get a specific organization",
        operation_description="Without ID: lists all Keycloak groups (organizations) with their recorded admin, or the one member holding the organization_admin role, else null. With ID: returns the organization's admin, teams, and name.",
        tags=["Organizations"],
        responses={
            200: openapi.Response(description="Organization data"),
            404: "Organization not found",
        },
    )
    def get(self, request, id=None):
        """Endpoint for listing all the Organizations in Speedymesh"""
        current_user = request.current_user
        if id is None:
            keycloak_admin = get_keycloak_admin()
            current_user_id = current_user["id"]
            if current_user_id is None:
                return JsonResponse({"message": "Unauthorized"}, status=404)
            groups = organizations(keycloak_admin, with_attributes=True)
            recorded = {group["id"]: get_recorded_organization_admin_id(group) for group in groups}
            organization_names = {group.get("name") for group in groups if group.get("name") != GOVERNANCE_GROUP}
            try:
                role_holder_ids = {u["id"] for u in keycloak_admin.get_realm_role_members("organization_admin")}
            except Exception:
                logger.exception("Failed to read organization_admin role holders for the organization list")
                role_holder_ids = set()

            for group in groups:
                # The full representation is only fetched to read the recorded
                # admin; the list keeps the shape it had before.
                for key in ("attributes", "realmRoles", "clientRoles"):
                    group.pop(key, None)
                try:
                    members = keycloak_admin.get_group_members(group["id"]) or []
                    group["organization_admin"] = _listed_organization_admin(
                        keycloak_admin, group, members, recorded, role_holder_ids, organization_names
                    )
                except Exception:
                    group["organization_admin"] = None
            data = {"organizations": groups}
            return Response(data)
        else:
            keycloak_admin = get_keycloak_admin()
            groups = keycloak_admin.get_group(id)
            if not groups:
                return JsonResponse({"message": "organization not found"}, status=404)

            members = keycloak_admin.get_group_members(id) or []

            try:
                admin_members = keycloak_admin.get_realm_role_members("organization_admin")
                admin_ids = {m["id"] for m in admin_members}
            except Exception:
                admin_ids = set()

            admins, others = [], []
            for member in members:
                if member["id"] in admin_ids:
                    admins.append(member)
                else:
                    others.append(member)
            organization_admin = admins + others

            teams_count = groups.get("subGroupCount", 0)
            teams_list = groups.get("subGroups", [])
            organization_name = groups.get("name", "")

            data = {
                "organization_admin": organization_admin,
                "teams_count": teams_count,
                "teams": teams_list,
                "organization_name": organization_name,
            }

            return Response(data)

    @swagger_auto_schema(
        operation_summary="Create an organization",
        tags=["Organizations"],
        responses={200: "Organization created", 400: "Invalid data"},
    )
    def post(self, request):
        """
        Endpoint for creating an organization
        Required Parameters:
            name : string : name of the organization
            admin_id : uuid : id of the user that will be the manager of the organization
        """
        keycloak_admin = get_keycloak_admin()

        try:
            data = json.loads(request.body)
            org_name = str(data["body"].get("name") or "").strip()
            admin_id = data["body"].get("admin_id")
        except json.JSONDecodeError:
            return JsonResponse({"error": "Invalid JSON data"}, status=400)

        if not org_name:
            return JsonResponse({"error": "Missing Parameter: 'name' is required."}, status=400)

        name_error = _organization_name_error(keycloak_admin, org_name)
        if name_error:
            return name_error

        # Stopgap: refuse creating organization if products still reference this name
        from data_product.models import DataProduct

        if DataProduct.objects.filter(organization__iexact=org_name).exists():
            return JsonResponse(
                {
                    "error": f"Cannot create organization '{org_name}': products still reference this name. Rename the existing organization or update products first."
                },
                status=400,
            )

        if admin_id:
            user_groups = keycloak_admin.get_user_groups(admin_id)
            number_of_owned_orgs = sum(1 for e in user_groups if e["path"].count("/") == 1)
            if number_of_owned_orgs >= 1:
                return JsonResponse({"validation": "user already owns an organization"})

        group_payload = {"name": org_name}
        try:
            group_id = keycloak_admin.create_group(payload=group_payload)
        except KeycloakPostError as e:
            if e.response_code == 409:
                error_message = f"organization '{org_name}' already exists."
                return JsonResponse({"error": error_message}, status=409)
            return JsonResponse({"error": "An unexpected error occurred while creating the organization"}, status=500)

        # Mirror as soon as the group exists, before the admin assignment below
        # can return early: the organization is real in Keycloak either way.
        _mirror_organization(group_id, org_name)

        if admin_id:
            try:
                keycloak_admin.group_user_add(user_id=admin_id, group_id=group_id)
            except KeycloakPostError as e:
                error_message = f"Failed to assign user to organization, error: {e}"
                return JsonResponse({"error": error_message}, status=500)

            _record_organization_admin(keycloak_admin, group_id, admin_id)

        audit_logger.log_event(
            event_type="ORGANIZATION_CREATED",
            resource_type="organization",
            resource_id=group_id,
            request=request,
            metadata={"organization_name": org_name},
        )
        return Response({"id": group_id, "message": "organization created successfully."}, status=201)

    @swagger_auto_schema(
        operation_summary="Update an organization",
        operation_description="Updates the organization's name and/or admin user in Keycloak.",
        tags=["Organizations"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["organization_name", "organization_admin"],
            properties={
                "organization_name": openapi.Schema(type=openapi.TYPE_STRING),
                "organization_admin": openapi.Schema(type=openapi.TYPE_STRING, description="New admin user ID"),
            },
        ),
        responses={
            200: openapi.Response(description="Updated organization"),
            400: "Invalid input",
            403: "Cannot reassign admin",
            500: "Update error",
        },
    )
    def put(self, request, id):
        try:
            admin = get_keycloak_admin()
            group = admin.get_group(id)
            body = json.loads(request.body)
            organization_name = str(body.get("organization_name") or "").strip()
            organization_admin = body.get("organization_admin") or None

            if not organization_name:
                return JsonResponse({"error": "organization_name is required"}, status=400)

            # Only a changed name is checked, so a legacy case twin does not block an admin change.
            if organization_name != group["name"]:
                name_error = _organization_name_error(admin, organization_name, exclude_id=id)
                if name_error:
                    return name_error

            # The current name, read before any change: the admin swap below does
            # not touch it, and both guards must run before a single mutating call
            # so a 400 leaves members, accounts, roles, products and tenants as they were.
            old_name = group["name"]

            # Stopgap: refuse renaming into a name that products still reference,
            # so an orphaned name (earlier rename, deleted organization) cannot
            # be reused to claim products that outlive the organization they belonged to.
            # Products are tied to an organization by its exact name, so only this
            # organization's own products (exactly old_name) may share the new name
            # in another case: a case-only rename of "Acme" to "ACME" must not take
            # over products a deleted "ACME" left behind.
            if (
                organization_name != old_name
                and DataProduct.objects.filter(organization__iexact=organization_name)
                .exclude(organization=old_name)
                .exists()
            ):
                return JsonResponse(
                    {
                        "error": (
                            f"Cannot rename organization to '{organization_name}': "
                            "products still reference this name. "
                            "Rename the existing organization or update products first."
                        )
                    },
                    status=400,
                )

            # Stopgap: refuse renaming into a name another sovereign tenant already
            # holds. org_name is unique, so the tenant update below would raise
            # IntegrityError after Keycloak and the products were already renamed.
            if organization_name != old_name:
                from tenant_mgmt.models import SovereignTenant

                tenant_conflict = (
                    SovereignTenant.objects.filter(org_name__iexact=organization_name)
                    .exclude(keycloak_group_id=id)
                    .exclude(keycloak_group_id="", org_name=old_name)
                    .exists()
                )
                if tenant_conflict:
                    return JsonResponse(
                        {
                            "error": (
                                f"Cannot rename organization to '{organization_name}': "
                                "another sovereign tenant already uses this name."
                            )
                        },
                        status=400,
                    )

            if organization_admin:
                user_groups = admin.get_user_groups(organization_admin)

                # Exclude the org being edited and non-real groups from the ownership count
                number_of_owned_orgs = sum(
                    1
                    for e in user_groups
                    if e["path"].count("/") == 1 and e.get("name") != "Governance Group" and e.get("id") != id
                )

                if number_of_owned_orgs >= 1:
                    return JsonResponse({"error": "user already owns an organization"}, status=400)

                # get_group_members returns *all* members of the org group, not just
                # the admin. Explicitly find the member holding the organization_admin
                # role instead of assuming the first entry is the admin.
                old_members = admin.get_group_members(id)
                old_admin_member = None
                for member in old_members:
                    realm_roles = admin.get_realm_roles_of_user(member["id"])
                    if any(r["name"] == "organization_admin" for r in realm_roles):
                        old_admin_member = member
                        break

                if old_admin_member and old_admin_member["id"] != organization_admin:
                    # Check if removal is allowed (policy team protection)
                    current_user_id = retrieve_current_user_id(request)
                    removal_check = can_remove_from_group(old_admin_member["id"], id, current_user_id)

                    if not removal_check["allowed"]:
                        return JsonResponse(
                            {"error": f"Cannot reassign organization admin: {removal_check['reason']}"}, status=403
                        )

                    admin.group_user_remove(user_id=old_admin_member["id"], group_id=id)
                    try:
                        admin.update_user(old_admin_member["id"], {"enabled": False})
                    except Exception:
                        pass

                if not old_admin_member or old_admin_member["id"] != organization_admin:
                    admin.group_user_add(user_id=organization_admin, group_id=id)
                    try:
                        admin.update_user(organization_admin, {"enabled": True})
                    except Exception:
                        pass
                    try:
                        org_admin_realm_role = admin.get_realm_role("organization_admin")
                        admin.assign_realm_roles(organization_admin, roles=[org_admin_realm_role])
                    except Exception:
                        pass

                _record_organization_admin(admin, id, organization_admin)

                # One row for the replacement, once the swap has gone through. Ids only, no names or e-mails.
                if old_admin_member and old_admin_member["id"] != organization_admin:
                    audit_logger.log_event(
                        event_type="ORGANIZATION_ADMIN_REPLACED",
                        resource_type="organization",
                        resource_id=id,
                        request=request,
                        metadata={
                            "organization_id": str(id),
                            "previous_admin_id": str(old_admin_member["id"]),
                            "new_admin_id": str(organization_admin),
                        },
                    )

                # An organization that has joined the dataspace: the decider role moves with the admin. Changing
                # the admin has already succeeded, so a failure here is logged and never fails the update.
                if not old_admin_member or old_admin_member["id"] != organization_admin:
                    move_manager_role(
                        id,
                        old_admin_member["id"] if old_admin_member else None,
                        organization_admin,
                        request=request,
                        admin=admin,
                    )

            # Auto-assign new organization admin to policy team
            # add_user_to_policy_team(organization_admin)
            # Re-fetch the group so the final update_group does not clobber the
            # organization_admin attribute written by _record_organization_admin (SPEED-1069).
            group = admin.get_group(id)

            group["name"] = organization_name
            group["path"] = f"/{organization_name}"

            admin.update_group(payload=group, group_id=id)
            _mirror_organization(id, organization_name)

            # Stopgap: update products that reference the old organization name
            DataProduct.objects.filter(organization=old_name).update(organization=organization_name)

            # Keep the linked sovereign tenant's org_name in sync with the renamed
            # organization, so _assert_product_is_publishable and
            # PublishableProductsView keep finding the tenant's own products.
            from tenant_mgmt.models import SovereignTenant

            SovereignTenant.objects.filter(keycloak_group_id=id).update(org_name=organization_name)
            # Fallback: tenants matched by name (keycloak_group_id blank) before the
            # group link existed; bring them under the renamed organization.
            SovereignTenant.objects.filter(keycloak_group_id="", org_name=old_name).update(
                org_name=organization_name, keycloak_group_id=id
            )
        except Exception:
            return JsonResponse({"error": "error when updating group"}, status=500)
        return JsonResponse({"message": group})

    @swagger_auto_schema(
        operation_summary="Delete an organization",
        operation_description="Deletes a Keycloak group (organization) and revokes the admin's organization_admin role.",
        tags=["Organizations"],
        responses={
            200: "Organization deleted successfully",
            400: "Organization ID required or unauthorized",
            404: "Organization not found",
        },
    )
    def delete(self, request, id):
        """
        endpoint for deleting an organization
        params:
            id: id of the organization
        """
        if id is None:
            return JsonResponse({"error": "organization ID is required"}, status=400)

        current_user_id = get_current_user_id(request)
        if current_user_id is None:
            return JsonResponse({"message": "unauthorized to delete organization"}, status=400)

        try:
            keycloak_admin = get_keycloak_admin()

            try:
                org = keycloak_admin.get_group(id)
            except Exception:
                return JsonResponse({"error": "organization not found"}, status=404)

            # SPEED-1069: only draft organizations (no admin assigned, no pending
            # admin invite) may be deleted — same rule as teams, generalized here.
            recorded_admin_id = get_recorded_organization_admin_id(org)
            has_admin_role_holder = organization_has_any_admin_role_holder(keycloak_admin, id)

            has_pending_admin_invite = UserInvitation.objects.filter(
                target_id=id,
                invited_role="organization_admin",
                status=UserInvitation.STATUS_PENDING,
            ).exists()

            if recorded_admin_id or has_pending_admin_invite or has_admin_role_holder:
                return JsonResponse(
                    {
                        "error": "Only draft organizations can be deleted. This organization has an admin assigned or a pending admin invitation."
                    },
                    status=403,
                )

            try:
                members = keycloak_admin.get_group_members(id)
                org_admin_realm_role = keycloak_admin.get_realm_role("organization_admin")
                for member in members:
                    try:
                        keycloak_admin.delete_realm_roles_of_user(member["id"], [org_admin_realm_role])
                    except Exception:
                        pass
            except Exception:
                logger.warning("Role cleanup failed for org %s, proceeding with deletion", id)

            organization_name = org.get("name", "")

            keycloak_admin.delete_group(id)

            audit_logger.log_event(
                event_type="ORGANIZATION_DELETED",
                resource_type="organization",
                resource_id=id,
                request=request,
                metadata={
                    "organization_id": str(id),
                    "organization_name": organization_name,
                },
            )

            return Response({"message": "org deleted successfully"})

        except Exception as e:
            logger.exception("Failed to delete organization %s", id)
            return JsonResponse({"error": str(e)}, status=500)


class OrganizationUsers(APIView):
    keycloak_scopes = {
        "GET": "organization:read",
    }

    @swagger_auto_schema(
        operation_summary="List available organization admin users",
        operation_description="Returns users with the `organization_admin` realm role who are not yet assigned to any organization.",
        tags=["Organizations"],
        responses={200: openapi.Response(description="List of available organization admin users")},
    )
    def get(self, request):
        try:
            admin = get_keycloak_admin()
            users = admin.get_users()
            assigned_org_admin_ids = {u["id"] for u in get_all_org_admins()}
            users_with_org_roles = []
            for user in users:
                user_id = user["id"]
                if user_id in assigned_org_admin_ids:
                    continue
                realm_roles = admin.get_realm_roles_of_user(user_id)
                roles = [role["name"] for role in realm_roles]
                if UserRole.ORGANIZATION_ADMIN.value in roles:
                    users_with_org_roles.append(user)
            return JsonResponse({"users": users_with_org_roles})
        except Exception:
            return JsonResponse(
                {"error": "error when listing users with organization or super admin roles"}, status=500
            )


class UserRealmRole(APIView):
    keycloak_scopes = {
        "GET": "user:read",
    }

    @swagger_auto_schema(
        operation_summary="Get current user's realm role",
        operation_description="Returns the most privileged realm role of the currently authenticated user.",
        tags=["Organizations"],
        responses={
            200: openapi.Response(description="User role data"),
            400: "User ID missing",
            404: "No roles found",
            500: "Internal server error",
        },
    )
    def get(self, request):
        keycloak_admin = get_keycloak_admin()

        try:
            user_id = retrieve_current_user_id(request)
            if not user_id:
                return JsonResponse({"error": "user ID is missing"}, status=400)

            realm_roles = keycloak_admin.get_realm_roles_of_user(user_id)

            if not realm_roles:
                return JsonResponse({"error": "no roles found for the user"}, status=404)

            role_names = list(set(role["name"] for role in realm_roles))

            current_role_obj = next((role for role in UserRole if role.value in role_names), None)

            current_role = current_role_obj.value if current_role_obj else None

            dataspace_joined, dataspace_suspended = person_dataspace_standing(keycloak_admin, user_id)
            response_data = {
                "role": current_role,
                "realm_roles": role_names,
                "user_id": user_id,
                # False when none of the person's organizations takes part in
                # the dataspace, so the frontend can hide the dataspace screens.
                "dataspace_joined": dataspace_joined,
                # True when that is because the organization's dataspace access
                # is suspended (SPEED-1581), so the screens can say so.
                "dataspace_suspended": dataspace_suspended,
            }
            return JsonResponse({"user_data": response_data}, status=200)

        except Exception as e:
            return JsonResponse({"error": f"{str(e)}"}, status=500)


class OrganizationMap(APIView):
    keycloak_scopes = {
        "GET": "organization:read",
    }

    @swagger_auto_schema(
        operation_summary="Get organization data map",
        operation_description="Returns all organizations with data product/contract counts and a mapping of cross-organization approved access agreements. Returns an empty organizations list rather than an error when none exist.",
        tags=["Organizations"],
        responses={
            200: openapi.Response(description="Organization map with agreements"),
        },
    )
    def get(self, request):
        keycloak_admin = get_keycloak_admin()
        groups = keycloak_admin.get_groups()

        # Filter out the Governance Group from organization mapping
        # as it's not a real organization
        # organization_groups = [group for group in groups
        #                      if group.get("name") != "Governance Group"]

        organizations = [{"id": group["id"], "name": group["name"], "path": group["path"]} for group in groups]

        dp_count = DataProduct.objects.count()
        dc_count = DataContract.objects.count()

        agreements = list(AccessRequest.objects.filter(status="APPROVED").values())

        org_agreements = {}

        for agreement in agreements:
            if not agreement["requester_team"] or not agreement["resource_team"]:
                continue

            # One request whose team is gone, or whose team path has no organization, is left out
            # of the map instead of failing the whole page.
            try:
                requester_team = keycloak_admin.get_group(str(agreement["requester_team"]))
                resource_team = keycloak_admin.get_group(str(agreement["resource_team"]))
                if not isinstance(requester_team, dict) or not isinstance(resource_team, dict):
                    continue
                requester_org_name = requester_team["path"].split("/")[1]
                resource_org_name = resource_team["path"].split("/")[1]
            except Exception:
                logger.warning(
                    "organization map: access request %s left out, its teams could not be read",
                    agreement["id"],
                    exc_info=True,
                )
                continue

            org_pair = "--".join(sorted([requester_org_name, resource_org_name]))

            agreement_metadata = {
                "resource": str(agreement["resource"]),
                "resource_name": agreement["resource_name"],
                "resource_type": agreement["resource_type"],
                "requester": str(agreement["requester"]),
                "status": agreement["status"],
                "creation_date": agreement["created_at"].isoformat(),
                "access_scope": agreement["access_scope"],
                "purpose": agreement["purpose"],
                "direction": f"{requester_org_name} → {resource_org_name}",
                "organizations": sorted([requester_org_name, resource_org_name]),
            }

            if org_pair not in org_agreements:
                org_agreements[org_pair] = []

            org_agreements[org_pair].append(agreement_metadata)

        agreements_list = []
        for org_pair, agreements_data in org_agreements.items():
            org1, org2 = org_pair.split("--")
            agreements_list.append(
                {"organization_pair": [org1, org2], "agreements": agreements_data, "count": len(agreements_data)}
            )

        data = {
            "organizations": organizations,
            "data_product_count": dp_count,
            "data_contract_count": dc_count,
            "agreements": agreements_list,
        }

        return Response(data, status=status.HTTP_200_OK)

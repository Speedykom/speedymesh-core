from django.shortcuts import render
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from keycloak import KeycloakOpenIDConnection
from utils.keycloak_auth import get_keycloak_admin, retrieve_current_user_id, get_organization_admin
from utils.policy_team_manager import add_user_to_policy_team, can_remove_from_group
from django.http import JsonResponse
from keycloak.exceptions import KeycloakPostError
import json
from enum import Enum
from data_product.models import DataProduct
from data_contract.models import DataContract
from access_request.models import AccessRequest
from drf_yasg.utils import swagger_auto_schema
from drf_yasg import openapi

# Create your views here.
class OrganizationsView(APIView):
    keycloak_scopes = {
        "GET": "organization:read",
        "POST": "organization:add",
        "PUT": "organization:update",
        "DELETE": "organization:remove"
    }
    
    @swagger_auto_schema(
        operation_summary="List organizations or get a specific organization",
        operation_description="Without ID: lists all Keycloak groups (organizations) with their first member as admin. With ID: returns the organization's admin, teams, and name.",
        tags=["Organizations"],
        responses={
            200: openapi.Response(description="Organization data"),
            404: "Organization not found",
        },
    )
    def get(self, request, id=None):
        '''Endpoint for listing all the Organizations in Speedymesh'''
        current_user = request.current_user
        if id is None:       
            keycloak_admin = get_keycloak_admin()
            current_user_id = current_user["id"]
            if current_user_id is None:
                return JsonResponse({"message": "Unauthorized"}, status=404)
            groups = keycloak_admin.get_groups()
            
            # Filter out the Governance Group from organization listing
            # as it's not a real organization
            # organization_groups = [group for group in groups 
            #                      if group.get("name") != "Governance Group"]
            
            for group in groups:
                members = keycloak_admin.get_group_members(group["id"])
                group["organization_admin"] = members[0] if members else None
            data = {"organizations": groups}
            return Response(data)
        else:
            keycloak_admin = get_keycloak_admin()
            groups = keycloak_admin.get_group(id)
            if not groups:
                return JsonResponse({"message": "organization not found"}, status=404)

            organization_admin = keycloak_admin.get_group_members(id)
            if organization_admin is None:
                organization_admin = []

            teams_count = groups.get("subGroupCount", 0)
            teams_list = groups.get("subGroups", [])
            organization_name = groups.get("name", '')

            data = {
                "organization_admin": organization_admin,
                "teams_count": teams_count,
                "teams": teams_list,
                "organization_name": organization_name
            }
            
            return Response(data)

    @swagger_auto_schema(
        operation_summary="Create an organization",
        tags=["Organizations"],
        responses={200: "Organization created", 400: "Invalid data"},
    )
    def post(self, request):
        '''
            Endpoint for creating an organization
            Required Parameters:
                name : string : name of the organization
                admin_id : uuid : id of the user that will be the manager of the organization 
        '''
        current_user = request.current_user
        keycloak_admin = get_keycloak_admin()

        try:
            data = json.loads(request.body)
            org_name = data["body"].get("name")
            admin_id = data["body"].get("admin_id")
        except json.JSONDecodeError:
            return JsonResponse({"error": "Invalid JSON data"}, status=400)

        user_groups = keycloak_admin.get_user_groups(admin_id)

        # Count top-level groups but exclude the "Governance Group" 
        # as it's not a real organization
        # number_of_owned_orgs = sum(1 for e in user_groups 
        #                          if e["path"].count("/") == 1 and 
        #                          e.get("name") != "Governance Group")
        
        number_of_owned_orgs = sum(1 for e in user_groups if e["path"].count("/") == 1)
        
        if number_of_owned_orgs >= 1:
            return JsonResponse({"validation": "user already owns an organization"})
        
        if org_name is None or admin_id is None:
            return JsonResponse({"error": "Missing Parameters: 'org_name' and 'admin_id' are required."}, status=400)

        group_payload = {"name": org_name}
        try:
            group_id = keycloak_admin.create_group(payload=group_payload)
        except KeycloakPostError as e:
            if e.response_code == 409:
                error_message = f"organization '{org_name}' already exists."
                return JsonResponse({"error": error_message})
            return JsonResponse({"error": "An unexpected error occurred while creating the organization"}, status=500)

        try:
            keycloak_admin.group_user_add(user_id=admin_id, group_id=group_id)
            
            # Auto-assign organization admin to policy team
            # add_user_to_policy_team(admin_id)
            
        except KeycloakPostError as e:
            error_message = f"Failed to assign user to organization, error: {e}"
            return JsonResponse({"error": error_message}, status=500)

        return Response({"message": "organization created successfully and user assigned."}, status=201)
    
    @swagger_auto_schema(
        operation_summary="Update an organization",
        operation_description="Updates the organization's name and/or admin user in Keycloak.",
        tags=["Organizations"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=['organization_name', 'organization_admin'],
            properties={
                'organization_name': openapi.Schema(type=openapi.TYPE_STRING),
                'organization_admin': openapi.Schema(type=openapi.TYPE_STRING, description="New admin user ID"),
            }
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
            organization_name = body.get("organization_name")
            organization_admin = body.get("organization_admin")
            if not organization_admin or not organization_name:
                return JsonResponse({"error": "organization_name and organization_admin are required"}, status=400)
            
            user_groups = admin.get_user_groups(organization_admin)
            
            # Count top-level groups but exclude the "Governance Group" 
            # as it's not a real organization
            number_of_owned_orgs = sum(1 for e in user_groups 
                                     if e["path"].count("/") == 1 and 
                                     e.get("name") != "Governance Group")
            
            if number_of_owned_orgs >= 1:
                return JsonResponse({"validation": "user already owns an organization"})
            
            old_admin = admin.get_group_members(id)
            if not old_admin[0]["id"]:
                return JsonResponse({"error": "failed to get the organization admin"}, status=400)
            
            # Check if removal is allowed (policy team protection)
            current_user_id = retrieve_current_user_id(request)
            removal_check = can_remove_from_group(old_admin[0]["id"], id, current_user_id)
            
            if not removal_check['allowed']:
                return JsonResponse({
                    'error': f"Cannot reassign organization admin: {removal_check['reason']}"
                }, status=403)
            
            admin.group_user_remove(user_id=old_admin[0]["id"], group_id=id)
            admin.group_user_add(user_id=organization_admin, group_id=id)
            
            # Auto-assign new organization admin to policy team
            # add_user_to_policy_team(organization_admin)
            
            group["name"] = organization_name
            group["path"] = f"/{organization_name}"
            
            admin.update_group(payload=group, group_id=id)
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
        '''
        endpoint for deleting an organization
        params:
            id: id of the organization
        '''
        if id is None:
            return JsonResponse({"error": "organization ID is required"}, status=400)

        keycloak_admin = get_keycloak_admin()
        
        current_user_id = retrieve_current_user_id(request)
        if current_user_id is None:
            return JsonResponse({"message": "unauthorized to delete organization"}, status=400)
        
        try:
            members = keycloak_admin.get_group_members(id)
            if members:
                admin_user = members[0]
                org_admin_realm_role = keycloak_admin.get_realm_role("organization_admin")
                keycloak_admin.delete_realm_roles_of_user(admin_user["id"], [org_admin_realm_role])

            keycloak_admin.delete_group(id)
            
            return Response({"message": "org deleted successfully"})
            
        except Exception as e:
            return JsonResponse({"error": "organization not found/ cannot be deleted"}, status=404)

class UserRole(Enum):
    ORG_ADMIN = "organization_admin"
    SUPER_ADMIN = "super_admin"
    TEAM_ADMIN = "team_admin"
    STANDARD_USER = "standard_user"

class OrganizationUsers(APIView):
    keycloak_scopes = {
        "GET": "organization:read",
    }
    
    @swagger_auto_schema(
        operation_summary="List organization admin users",
        operation_description="Returns all users who have the `organization_admin` realm role.",
        tags=["Organizations"],
        responses={200: openapi.Response(description="List of organization admin users")},
    )
    def get(self, request):
        try:
            admin = get_keycloak_admin()
            users = admin.get_users()
            users_with_org_roles = []
            for user in users:
                user_id = user["id"]
                realm_roles = admin.get_realm_roles_of_user(user_id)
                roles = [role["name"] for role in realm_roles]
                if UserRole.ORG_ADMIN.value in roles:
                    users_with_org_roles.append(user)
            return JsonResponse({"users": users_with_org_roles})
        except Exception:
            return JsonResponse({"error": "error when listing users with organization or super admin roles"}, status=500)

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
            
            current_role_obj = next(
                (role for role in UserRole if role.value in role_names), None
            )
            
            current_role = current_role_obj.value if current_role_obj else None

            response_data = {
                "role": current_role,
                "realm_roles": role_names
            }
            return JsonResponse({"user_data": response_data}, status=200)
        
        except Exception as e:
            return JsonResponse({"error": f"{str(e)}"}, status=500)



class OrganizationMap(APIView):
    @swagger_auto_schema(
        operation_summary="Get organization data map",
        operation_description="Returns all organizations with data product/contract counts and a mapping of cross-organization approved access agreements.",
        tags=["Organizations"],
        responses={
            200: openapi.Response(description="Organization map with agreements"),
            404: "No organizations found",
        },
    )
    def get(self, request):
        keycloak_admin = get_keycloak_admin()
        groups = keycloak_admin.get_groups()
        
        if not groups:
            return Response({"error": "no organizations found"}, status=status.HTTP_404_NOT_FOUND)
        
        # Filter out the Governance Group from organization mapping
        # as it's not a real organization
        # organization_groups = [group for group in groups 
        #                      if group.get("name") != "Governance Group"]
        
        organizations = [{"id": group["id"], "name": group["name"], "path": group["path"]} 
                        for group in groups]

        dp_count = DataProduct.objects.count()
        dc_count = DataContract.objects.count()
        
        agreements = list(AccessRequest.objects.filter(status="APPROVED").values())
        
        org_agreements = {}

        for agreement in agreements:
            requester_team = keycloak_admin.get_group(str(agreement["requester_team"]))
            resource_team = keycloak_admin.get_group(str(agreement["resource_team"]))
            requester_org_name = requester_team['path'].split('/')[1]
            resource_org_name = resource_team['path'].split('/')[1]
            
            org_pair = "--".join(sorted([requester_org_name, resource_org_name]))
            
            agreement_metadata = {
                "resource": str(agreement["resource"]),
                "resource_name": agreement["resource_name"],
                "resource_type": agreement["resource_type"],
                "requester": str(agreement["requester"]),
                "status": agreement["status"],
                "creation_date": agreement["creation_date"].isoformat(),
                "access_scope": agreement["access_scope"],
                "purpose": agreement["purpose"],
                "direction": f"{requester_org_name} → {resource_org_name}",
                "organizations": sorted([requester_org_name, resource_org_name])
            }
            
            if org_pair not in org_agreements:
                org_agreements[org_pair] = []
                
            org_agreements[org_pair].append(agreement_metadata)
        
        agreements_list = []
        for org_pair, agreements_data in org_agreements.items():
            org1, org2 = org_pair.split("--")
            agreements_list.append({
                "organization_pair": [org1, org2],
                "agreements": agreements_data,
                "count": len(agreements_data)
            })
            
        data = {
            "organizations": organizations,
            "data_product_count": dp_count,
            "data_contract_count": dc_count,
            "agreements": agreements_list,
        }
        
        return Response(data, status=status.HTTP_200_OK)

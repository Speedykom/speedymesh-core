from django.shortcuts import render
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from keycloak import KeycloakOpenIDConnection
from utils.keycloak_auth import get_keycloak_admin, retrieve_current_user_id, get_organization_admin
from django.http import JsonResponse
from keycloak.exceptions import KeycloakPostError
import json

# Create your views here.
class OrganizationsView(APIView):
    keycloak_scopes = {
        "GET": "organization:read",
        "POST": "organization:add",
        "PUT": "organization:update",
        "DELETE": "organization:delete"
    }
    
    def get(self, request, id=None):
        '''Endpoint for listing all the Organizations in Speedymesh'''
        current_user = request.current_user
        if id is None:       
            keycloak_admin = get_keycloak_admin()
            current_user_id = current_user["id"]
            if current_user_id is None:
                return JsonResponse({"message": "Unauthorized"}, status=404)
            current_user_roles = current_user["roles"]
            # super_admin_or_org_admin = any(role in current_user_roles for role in ["super_admin", "organization_admin"])
            # if not super_admin_or_org_admin:
            #     return JsonResponse({"message": "Unauthorized"}, status=403)
            
            groups = keycloak_admin.get_groups()
            for group in groups:
                members = keycloak_admin.get_group_members(group["id"])
                group["organization_admin"] = members[0] if members else None
            data = {"organizations": groups}
            return Response(data)
        else:
            keycloak_admin = get_keycloak_admin()
            current_user_id = current_user["id"]
            if current_user_id is None:
                return JsonResponse({"message": "Unauthorized"}, status=404)
            
            current_user_roles = current_user["roles"]
            
            # super_admin_or_org_admin = any(role in current_user_roles for role in ["super_admin", "organization_admin"])
            # if not super_admin_or_org_admin:
            #     return JsonResponse({"message": "Unauthorized"}, status=404)
            try: 
                group = keycloak_admin.get_group(id)
                members = keycloak_admin.get_group_members(group["id"])
                group["organization_admin"] = members[0] if members else None
                data = {"organization": group}
                return Response(data)
            except Exception:
                return JsonResponse({"message": "Orgnization not found"}, status=404)

    def post(self, request):
        '''
            Endpoint for creating an organization
            Required Parameters:
                name : string : name of the organization
                admin_id : uuid : id of the user that will be the manager of the organization 
        '''
        ### CHECK THE ROLE, ONLY IF THE CURRENT USER IS SUPER ADMIN ( FROM SPEEDYKOM TEAM )
        current_user = request.current_user
        keycloak_admin = get_keycloak_admin()
        
        # current_user_id = current_user["id"]
        # if current_user_id is None:
        #     return JsonResponse({"message": "Unauthorized to create an organization"}, status=404)
        # current_user_roles = current_user["roles"]
        # super_admin_or_org_admin = any(role in current_user_roles for role in ["super_admin", "organization_admin"])

        # if not super_admin_or_org_admin:
        #     return JsonResponse({"message": "Unauthorized to create an organization"}, status=404)
        
        try:
            data = json.loads(request.body)
            name = data["body"].get("name")
            admin_id = data["body"].get("admin_id")
        except json.JSONDecodeError:
            return JsonResponse({"error": "Invalid JSON data"}, status=400)

        if name is None or admin_id is None:
            return JsonResponse({"error": "Missing Parameters"}, status=400)

        organization = {"name": name}
        keycloak_admin = get_keycloak_admin()
        try:
            group_id = keycloak_admin.create_group(organization)
        except KeycloakPostError as e:
            if e.response_code == 409:
                error_message = f"Organization '{name}' already exists."
                return JsonResponse({"error": error_message}, status=409)
            return JsonResponse({"error": "An unexpected error occurred while creating the organization."}, status=500)

        org_admin_realm_role = keycloak_admin.get_realm_role("organization_admin")
        keycloak_admin.assign_realm_roles(admin_id, [org_admin_realm_role])
        keycloak_admin.group_user_add(admin_id, group_id)

        return Response({"message": "organization created successfully"})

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
            return JsonResponse({"message": "unauthorized to delete organization"}, status=404)
        
        current_user_roles = keycloak_admin.get_realm_roles_of_user(current_user_id)
        # super_admin_or_org_admin = any(role in current_user_roles for role in ["super_admin", "organization_admin"])
        
        # if not super_admin_or_org_admin:
        #     return JsonResponse({"message": "unauthorized to delete organization"}, status=404)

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

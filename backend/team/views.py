from django.shortcuts import render
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from keycloak import KeycloakOpenIDConnection
from utils.keycloak_auth import get_keycloak_admin, retrieve_current_user_id, get_current_user_teams
from django.http import JsonResponse
from keycloak.exceptions import KeycloakPostError
from utils.generators import get_random_secret
import smtplib
from jinja2 import Template
import os 
from email.mime.text import MIMEText
from enum import Enum
from utils.keycloak_auth import get_current_user


# Create your views here.
class TeamsView(APIView):
    keycloak_scopes = {
        # "GET": "team:read",
        "POST": "team:add",
        "DELETE": "team:delete"
    }
    
    def get(self, request, id=None):
        if id is None:
            '''Endpoint for listing all the Teams in Organization or teams the user is a member of'''
            keycloak_admin = get_keycloak_admin()
            current_user_id = retrieve_current_user_id(request)
            current_user_roles = keycloak_admin.get_realm_roles_of_user(current_user_id)
            groups = keycloak_admin.get_user_groups(current_user_id)
            if len(groups) == 0:
                data = {"teams": []}
                return Response(data)

            parent_group = groups[0]["path"].split("/")[1]
            
            teams = [group for group in groups if group["path"] != f"/{parent_group}"]
            data = {"teams": teams}

            return Response(data)
        else :
            keycloak_admin = get_keycloak_admin()
            current_user_id = retrieve_current_user_id(request)
            current_user_roles = keycloak_admin.get_realm_roles_of_user(current_user_id)
            
            current_user_roles = [role['name'] for role in current_user_roles]

            group = keycloak_admin.get_group(id)
            data = {"team": group}
            return Response(data)

    def post(self, request):
        '''
        Endpoint for creating a team
        Required Parameters:
            name : string : name of the organization
            admin_id : uuid : id of the user that will be the manager of the organization 
        '''
        try:
            keycloak_admin = get_keycloak_admin()
            current_user = request.current_user
            if current_user is None:
                return JsonResponse({"message": "Unauthorized"}, status=401)  # Changed to 401 for unauthorized

            name = request.data['body'].get("name")
            admin_id = request.data['body'].get("admin_id")
            parent = request.data['body'].get('parent')
            if name is None or admin_id is None:
                return JsonResponse({"error": "Missing Parameters"}, status=400)
            
            current_user_id = retrieve_current_user_id(request)
                
            team = {"name": name}
            try:
                group_id = keycloak_admin.create_group(team, parent=parent)
            except KeycloakPostError as e:
                if e.response_code == 409:
                    return JsonResponse({"error": f"org '{name}' exists."}, status=409)
                return JsonResponse({"error": f"keycloak error: {str(e)}"}, status=500)
                
            try:
                team_admin_realm_role = keycloak_admin.get_realm_role("team_admin")
                keycloak_admin.assign_realm_roles(admin_id, [team_admin_realm_role])
            except Exception as e:
                try:
                    keycloak_admin.delete_group(group_id)
                except:
                    pass
                return JsonResponse({"error": f"error assigning admin role: {str(e)}"}, status=500)
                
            try:
                keycloak_admin.group_user_add(current_user_id, group_id)
                keycloak_admin.group_user_add(admin_id, group_id)
            except Exception as e:
                return JsonResponse({"error": f"adding team to group failure: {str(e)}"}, status=500)
                
            return JsonResponse({"message": "team created !"})
            
        except Exception as e:
            import traceback
            print(f"error team creation: {str(e)}")
            print(traceback.format_exc())
            return JsonResponse({"error": "An unexpected error occurred"}, status=500)
        
    def delete(self, request, id):
        '''
        endpoint for deleting a team by its ID
        params:
            id : id of team
        '''
        try:
            keycloak_admin = get_keycloak_admin()
            current_user = request.current_user
            
            try:
                team = keycloak_admin.get_group(id)
            except Exception as e:
                return JsonResponse({"error": "team not found"}, status=404)
            
            current_user_id = retrieve_current_user_id(request)
            user_groups = keycloak_admin.get_user_groups(current_user_id)
            
            if not user_groups:
                return JsonResponse({"error": "no asscicated groups"}, status=400)
            
            try:
                keycloak_admin.delete_group(id)
                return JsonResponse({"message": "Team deleted successfully"})
            except Exception as e:
                return JsonResponse({"error": f"can't delete team"}, status=500)
                
        except Exception as e:
            import traceback
            print(f"Error deleting team: {str(e)}")
            print(traceback.format_exc())
            return JsonResponse({"error": "An unexpected error occurred"}, status=500)
    
class UserRole(Enum):
    SUPER_ADMIN = "super_admin"
    ORGANIZATION_ADMIN = "organization_admin"
    TEAM_ADMIN = "team_admin"
    STANDARD_USER = "standard_user"

class TeamMemberManagement(APIView):
    keycloak_scopes = {
        "GET": "users:delete",
        "POST": "users:delete",
        "DELETE": "users:delete"
    }

    def get(self, request, id):
        
        try:
            if not id:
                return JsonResponse({"error": "team id is required"}, status=400)
                
            admin = get_keycloak_admin()
            
            allowed_role_names = {role.value for role in UserRole}
            
            members = admin.get_group_members(id)
            
            members_with_roles = []
            for member in members:
                user_id = member['id']
                realm_roles = admin.get_realm_roles_of_user(user_id)
                
                filtered_roles = [
                    {
                        'name': role['name']
                    }
                    for role in realm_roles
                    if role['name'] in allowed_role_names
                ]
                
                member_info = {
                    **member,
                    'realm_roles': filtered_roles
                }
                members_with_roles.append(member_info)
            
            return Response({
                'members': members_with_roles
            })
            
        except Exception as e:
            return JsonResponse({"error": f"internal server error while retreiving users with realm roles, {e}"}, status=500)
        
    def post(self, request, id):
        '''completely create user with roles and realm roles and assign it to the current team (as a member)'''
        try:
            
            if not id:
                return JsonResponse({"error": "team id is required"}, status=400)
            
            required_fields = ["username", "firstName", "lastName", "email", "password", "realm_role"]
            if not all(field in request.data for field in required_fields):
                return JsonResponse({"error": "missing required fields"}, status=400)
            
            admin = get_keycloak_admin()
            realm_roles = {role['name']: role for role in admin.get_realm_roles()}  
            valid_roles = {UserRole.SUPER_ADMIN.value, UserRole.ORGANIZATION_ADMIN.value, 
                           UserRole.TEAM_ADMIN.value, UserRole.STANDARD_USER.value}
            
            clients = {client['clientId']: client['id'] for client in admin.get_clients()}
            client_roles = {cid: {role['name']: role for role in admin.get_client_roles(client_id=cid)} 
                            for cid in clients.values()}
            
            user_id = admin.create_user({
                "username": request.data['username'],
                "firstName": request.data['firstName'],
                "lastName": request.data['lastName'],
                "email": request.data['email'],
                "enabled": True,
                "credentials": [{"type": "password", "value": request.data['password'], "temporary": False}]
            })
            
            role_mappings = {
                'realm-management': "realm-admin",
                'minio': "consoleAdmin",
                'superset': "superset_admin",
                'airflow': "airflow_admin"
            }
            
            for client_id, role_name in role_mappings.items():
                if role_name in client_roles.get(clients.get(client_id), {}):
                    admin.assign_client_role(user_id, clients[client_id], [client_roles[clients[client_id]][role_name]])
            
            if request.data['realm_role'] in realm_roles:
                admin.assign_realm_roles(user_id, [realm_roles[request.data['realm_role']]])
            
            admin.group_user_add(user_id, id)
            
            return JsonResponse({"user_id": id})
        except Exception as e:
            return JsonResponse({"error": f"internal server error while creating user, {e}"}, status=500)

    def delete(self, request, id=None):

        keycloak_admin = get_keycloak_admin()

        current_user = get_current_user(request)
       
        ### VERIFY IF THE USER HAS ROLE _team_admin
        is_team_admin = "team_admin" in current_user["roles"]

        
        if not is_team_admin:
            return JsonResponse({"message": "unauthorized"}, status=404)  
        team = current_user['teams'][0]
        # Check if the user that will be deleted is in the same team as the team_admin who made the request
        try:
            deleted_user_team = keycloak_admin.get_user_groups(id)[0]["id"]
            deleted_user_in_same_team = (team == deleted_user_team)
            if not deleted_user_in_same_team: 
                return JsonResponse({"message": "unauthorized"}, status=404)
            
            keycloak_admin.delete_user(id)
            return JsonResponse({"message": "User deleted"}, status=202)
        except Exception as e :
            if e.response_code == 404:
                return JsonResponse({"message": "User not found"}, status=400)
            else:
                return JsonResponse({"message": "Bad request"}, status=400)


class CurrentUserTeamsView(APIView):
    def get(self, request):
        """
        Retrieve the list of teams that the current user is a part of
        """
        try:
            current_user_id = retrieve_current_user_id(request)
            user_teams = get_current_user_teams(current_user_id)

            return Response({"teams":user_teams}, status=status.HTTP_200_OK)

        except Exception as e:
            return Response({"error": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


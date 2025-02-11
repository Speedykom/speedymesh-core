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
from organization.views import UserRole


# Create your views here.
class TeamsView(APIView):
    keycloak_scopes = {
        "GET": "team:read",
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
        try:
            if 'team_admin_id' not in request.data and 'team_name' not in request.data:
                return JsonResponse({"error": "missing required fields (team admin id & team name)"}, status=400)
            
            team_admin_id = request.data['team_admin_id']
            team_name = request.data['team_name']
            
            if not team_name or len(team_name) < 3:
                return JsonResponse({"error": "team name not given or too short"}, status=400)

            admin = get_keycloak_admin()
            try:
                user = admin.get_user(team_admin_id)
            except Exception:
                return JsonResponse({"error": "invalid team_admin_id, user not found."}, status=400)
            
            current_group_id = admin.get_user_groups(user_id=retrieve_current_user_id(request))[0]["id"]

            extra_attributes = {
                "team_admin": [f"{user['firstName']} {user['lastName']}", user['username'], user['email'], user['id']],
            }

            payload = {
                "name": team_name
            }

            new_group_id = admin.create_group(payload=payload, parent=current_group_id)

            new_group_details = admin.get_group(new_group_id)

            if 'attributes' not in new_group_details:
                new_group_details['attributes'] = {}

            new_group_details['attributes'].update(extra_attributes)
            admin.group_user_add(user_id=team_admin_id, group_id=new_group_id)

            admin.update_group(group_id=new_group_id, payload=new_group_details)

            updated_group_details = admin.get_group(new_group_id)

            return JsonResponse({"created_group": updated_group_details}, status=200)
        
        except Exception as e:
            return JsonResponse({"error": str(e)}, status=500)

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

    def delete(self, request, id):
        try:
            admin = get_keycloak_admin()
            user_id = request.data.get('user_id')
            super_admin_permission = request.data.get('super_admin_permission', False)
            
            if not user_id:
                return JsonResponse({'error': 'user id is required'}, status=400)
            
            if super_admin_permission :
                admin.delete_user(user_id)
                return JsonResponse({'success': f'user {user_id} removed from team and deleted forever :( '}, status=200)
            else:
                admin.group_user_remove(user_id=user_id, group_id=id)
                return JsonResponse({'success': f'user {user_id} removed from team'}, status=200)
        except Exception as e:
            return JsonResponse({'error': f'{str(e)}'}, status=500)

class TeamUsers(APIView):
    keycloak_scopes = {
        "GET": "team:read",
    }
    
    def get(self, request):
        try:
            admin = get_keycloak_admin()
            users = admin.get_users()
            users_with_team_roles = []
            for user in users:
                user_id = user["id"]
                realm_roles = admin.get_realm_roles_of_user(user_id)
                roles = [role["name"] for role in realm_roles]
                if UserRole.SUPER_ADMIN.value in roles or UserRole.ORG_ADMIN.value or UserRole.TEAM_ADMIN.value in roles:
                    users_with_team_roles.append(user)
            return JsonResponse({"users": users_with_team_roles})
        except Exception:
            return JsonResponse({"error": "error when listing users with organization, super admin and team admin roles"}, status=500)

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


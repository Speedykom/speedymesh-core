from django.shortcuts import render
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from keycloak import KeycloakOpenIDConnection
from utils.keycloak_auth import get_keycloak_admin, retrieve_current_user_id
from django.http import JsonResponse
from keycloak.exceptions import KeycloakPostError
from utils.generators import get_random_secret
import smtplib
from jinja2 import Template
import os 
from email.mime.text import MIMEText
from enum import Enum

# class UserRole(Enum):
#     SUPER_ADMIN = "super_admin"
#     ORGANIZATION_ADMIN = "organization_admin"
#     TEAM_ADMIN = "team_admin"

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
            if current_user_id is None:
                return JsonResponse({"message": "unauthorized"}, status=404)
            current_user_roles = keycloak_admin.get_realm_roles_of_user(current_user_id)
            current_user_roles = [role['name'] for role in current_user_roles]

            # super_team_org_admin = any(role.value in current_user_roles for role in [
            #     UserRole.SUPER_ADMIN,
            #     UserRole.ORGANIZATION_ADMIN,
            #     UserRole.TEAM_ADMIN
            # ])
            
            # if not super_team_org_admin:
            #     return JsonResponse({"message": "Unauthorized"}, status=404)
            
            groups = keycloak_admin.get_user_groups(current_user_id)
            if len(groups) == 0:
                data = {"organizations": []}
                return Response(data)

            parent_group = groups[0]["path"].split("/")[1]
            
            teams = [group for group in groups if group["path"] != f"/{parent_group}"]
            data = {"organizations": teams}

            return Response(data)
        else :
            keycloak_admin = get_keycloak_admin()
            current_user_id = retrieve_current_user_id(request)
            if current_user_id is None:
                return JsonResponse({"message": "Unauthorized"}, status=404)
            current_user_roles = keycloak_admin.get_realm_roles_of_user(current_user_id)
            
            current_user_roles = [role['name'] for role in current_user_roles]

            # super_team_org_admin = any(role.value in current_user_roles for role in [
            #     UserRole.SUPER_ADMIN,
            #     UserRole.ORGANIZATION_ADMIN,
            #     UserRole.TEAM_ADMIN
            # ])
            
            
            # if not super_team_org_admin:
            #     return JsonResponse({"message": "Unauthorized"}, status=404)
            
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
            
            # super_team_org_admin = any(role in current_user['roles'] for role in [
            #     UserRole.SUPER_ADMIN,
            #     UserRole.ORGANIZATION_ADMIN,
            #     UserRole.TEAM_ADMIN
            # ])
            
            # if not super_team_org_admin:
            #     return JsonResponse({"message": "Unauthorized"}, status=403)  # Changed to 403 for forbidden
            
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
            
            # super_team_org_admin = any(role in current_user['roles'] for role in [
            #     UserRole.SUPER_ADMIN,
            #     UserRole.ORGANIZATION_ADMIN,
            #     UserRole.TEAM_ADMIN
            # ])
                        
            # if super_team_org_admin is None:
            #     return JsonResponse({"message": "unauthorized"}, status=401)
            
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
    

class TeamMemberManagement(APIView):
    keycloak_scopes = {
        "GET": "user:delete",
        "POST": "user:delete",
        "DELETE": "user:delete"
    }
    
    def get(self, request):
        keycloak_admin = get_keycloak_admin()
        current_user_id = retrieve_current_user_id(request)
        current_user_roles = keycloak_admin.get_realm_roles_of_user(current_user_id)
        if current_user_id is None:
            return JsonResponse({"message": "unauthorized"}, status=403)
        # is_team_admin = False
        # for role in current_user_roles:
        #     if role["name"] == "team_admin" :
        #         is_team_admin = True
        #         break
        # if not is_team_admin:
        #     return JsonResponse({"message": "unauthorized to create a team"}, status=403)  
        team = keycloak_admin.get_user_groups(current_user_id)[0]["id"]

        members = keycloak_admin.get_group_members(team)
        return JsonResponse({'members': members})
    
    def post(self, request):
        '''Create a user and add it to the team'''
        ### VERIFY IF THE USER HAS ROLE _team_admin
        keycloak_admin = get_keycloak_admin()
        current_user = request.current_user
        if current_user is None:
            return JsonResponse({"message": "Unauthorized"}, status=403)
        is_team_admin = "team_admin" in current_user["roles"]
        if not is_team_admin:
            return JsonResponse({"message": "unauthorized"}, status=403)  
        team = current_user['team']
        
        current_language = request.data.get("currentLanguage", None)

        generate_password = get_random_secret(10)

        form_data = {
            "firstName": request.data.get("firstName", None),
            "lastName": request.data.get("lastName", None),
            "username": request.data.get("username", None),
            "email": request.data.get("email", None),
            "enabled": request.data.get("enabled", None),
            "emailVerified": request.data.get("emailVerified", None),
            "attributes": {
                "code": request.data.get("code", None),
                "phone": request.data.get("phone", None),
                "gender": request.data.get("gender", None),
                "country": request.data.get("country", None),
            },
            "credentials": [
                {
                    "type": "password",
                    "value": generate_password,
                    "temporary": True
                }
            ]
        }
        keycloak_admin = get_keycloak_admin()
        try:
            keycloak_admin.create_user(form_data)
        except Exception:
            return JsonResponse({"message": "cannot create the user"}, status=400)
        user_id = keycloak_admin.get_user_id(form_data["username"])
        keycloak_admin.group_user_add(user_id, team)
        # Send email to notify to the new created user
        if current_language.upper() == 'EN':
            subject = "Action Required - New account in Speedymesh"
        elif current_language.upper() == 'FR':
            subject = "Action requise - Nouveau compte dans Speedymesh"
        template_file_name = f"new_account_{current_language.upper()}.jinja.html"    
        frontend_url = os.getenv("KEYCLOAK_REDIRECT_URI")
        with open("email_templates/" + template_file_name) as f:
            body = Template(f.read()).render(name=form_data["firstName"], username=form_data["username"], password=form_data["password"], frontend_url=frontend_url)
        
        sender = os.getenv("MAIL_USER")
        recipients = [f"{form_data['email']}"]
        password = os.getenv("MAIL_PASSWORD")

        msg = MIMEText(body, 'html')
        msg['Subject'] = subject
        msg['From'] = sender
        msg['To'] = ', '.join(recipients)
        with smtplib.SMTP_SSL('smtp.gmail.com', 465) as smtp_server:
            smtp_server.login(sender, password)
            smtp_server.sendmail(sender, recipients, msg.as_string()) 


        return JsonResponse({"message":"user added successfully"})


    def delete(self, request, id=None):

        keycloak_admin = get_keycloak_admin()

        current_user = request.current_user
        if current_user is None:
            return JsonResponse({"message": "Unauthorized"}, status=404)
        if id is None:
            return JsonResponse({"message": "Bad request"}, status=400)

        ### VERIFY IF THE USER HAS ROLE _team_admin
        is_team_admin = "team_admin" in current_user["roles"]

        
        if not is_team_admin:
            return JsonResponse({"message": "unauthorized"}, status=404)  
        team = current_user['team']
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


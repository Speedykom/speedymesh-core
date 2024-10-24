from django.shortcuts import render
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from keycloak import KeycloakOpenIDConnection
from utils.keycloak_auth import get_keycloak_admin, retrieve_current_user_id, get_current_user
from django.http import JsonResponse
from keycloak.exceptions import KeycloakPostError
from utils.generators import get_random_secret
import smtplib
from jinja2 import Template
import os 
from email.mime.text import MIMEText

# Create your views here.
class TeamsView(APIView):
    def get(self, request, id=None):
        if id is None:
            '''Endpoint for listing all the Teams in Organization or teams the user is a member of'''
            keycloak_admin = get_keycloak_admin()

            current_user_id = retrieve_current_user_id(request)
            if current_user_id is None:
                return JsonResponse({"message": "unauthorized"}, status=404)
            current_user_roles = keycloak_admin.get_realm_roles_of_user(current_user_id)
            is_team_admin = False
            for role in current_user_roles:
                if role["name"] == "team_admin" or role["name"] == "organization_admin" :
                    is_team_admin = True
                    break
            print(is_team_admin)
            if not is_team_admin:
                return JsonResponse({"message": "Unauthorized"}, status=404)
            
            groups = keycloak_admin.get_user_groups(current_user_id, brief_representation=False)
            if len(groups) == 0:
                data = {"organizations": []}
                return Response(data)

            parent_group = groups[0]["path"].split("/")[1]
            
            teams = [group for group in groups if group["path"] != f"/{parent_group}"]
            for team in teams :
                team_admin_id = team["attributes"]["team_admin"][0]
                team["attributes"]["team_admin"] = keycloak_admin.get_user(team_admin_id)
            
            data = {"organizations": teams}

            return Response(data)
        else :
            keycloak_admin = get_keycloak_admin()
            current_user_id = retrieve_current_user_id(request)
            if current_user_id is None:
                return JsonResponse({"message": "Unauthorized"}, status=404)
            current_user_roles = keycloak_admin.get_realm_roles_of_user(current_user_id)
            is_super_admin = False
            for role in current_user_roles:
                if role["name"] == "organization_admin" or "team_admin" :
                    is_super_admin = True
                    break
            if not is_super_admin:
                return JsonResponse({"message": "Unauthorized"}, status=404)
            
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
        ### CHECK THE ROLE, ONLY IF THE CURRENT USER IS an organization admin to create a team
        keycloak_admin = get_keycloak_admin()
        current_user = request.current_user
        if current_user is None:
            return JsonResponse({"message": "Unauthorized"}, status=404)
        is_org_admin = "organization_admin" in current_user["roles"]
        if not is_org_admin:
            return JsonResponse({"message": "unauthorized"}, status=404)  
        team = current_user['team']
        name = request.POST.get("name")
        admin_id = request.POST.get("admin_id")
        if name == None or admin_id == None:
            error_message = {
                "error" : "Missing Parameters"
            }
            return JsonResponse(error_message, status=400)
        team = {
            "name": name,
            "attributes": {
                "team_admin": [admin_id]
            }
        }
        current_user_id = retrieve_current_user_id(request)
        groups = keycloak_admin.get_user_groups(current_user_id)
        
        
        parent_group = groups[0]["path"].split("/")[1]
        parent_group_id = ""
        for group in groups:
            if group["name"] == parent_group:
                parent_group_id = group["id"]
                break


        try:
            group_id = keycloak_admin.create_group(team, parent=parent_group_id)
        except KeycloakPostError as e:
            if e.response_code == 409:
                error_message = f"Organization '{name}' already exists."
                return JsonResponse({"error": error_message}, status=409)
            return JsonResponse({"error": "An unexpected error occurred while creating the Team."}, status=500)

        team_admin_realm_role = keycloak_admin.get_realm_role("team_admin")
        keycloak_admin.assign_realm_roles(admin_id, [team_admin_realm_role])

        
        message = {
            "message": "Team created successfully"
        }
        keycloak_admin.group_user_add(current_user_id, group_id)
        keycloak_admin.group_user_add(admin_id, group_id)

        return Response(message)
    

    

class TeamMemberManagement(APIView):
    def get(self, request, team_id=None, member_id=None):
        if id is None:
            return JsonResponse({"message", "missing parameter"}, status=401)
        keycloak_admin = get_keycloak_admin()
        current_user = get_current_user(request)        
        current_user_id = str(current_user["id"])
        current_user_roles = current_user["roles"]
        is_team_admin = "team_admin" in current_user_roles

        if is_team_admin and current_user["team"] == team_id:
            if member_id is None:
                members = keycloak_admin.get_group_members(team_id)
                return JsonResponse({'members': members})
            else :
                member = keycloak_admin.get_user(member_id)
                member_groups = keycloak_admin.get_user_groups(member_id)
                is_part_of_same_group = (team_id == member_groups[0]["id"])
                print(team_id)
                print(member_groups)
                if not is_part_of_same_group:
                    return JsonResponse({"message": "Bad request"}, status=400)
                return JsonResponse({'member': member})
        else:
            is_organization_admin = "organization_admin" in current_user_roles
            if is_organization_admin:
                parent_group = keycloak_admin.get_group(team_id)["parentId"]
                if parent_group == current_user["team"]:
                    try:
                        if member_id is None:
                            members = keycloak_admin.get_group_members(team_id)
                            return JsonResponse({'members': members})
                        else:
                            member = keycloak_admin.get_user(member_id)
                            member_groups = keycloak_admin.get_user_groups(member_id)
                            is_part_of_same_group = (team_id == member_groups[0]["id"])
                            if not is_part_of_same_group:
                                return JsonResponse({"message": "Bad Request"}, status=400)
                            return JsonResponse({'member': member})
                    except Exception :
                        return JsonResponse({"message": "Wrong Parameter"}, status=400)
            return JsonResponse({"message": "unauthorized"}, status=401)  

    def post(self, request):
        '''Create a user and add it to the team'''
        ### VERIFY IF THE USER HAS ROLE _team_admin
        keycloak_admin = get_keycloak_admin()
        current_user = request.current_user
        if current_user is None:
            return JsonResponse({"message": "Unauthorized"}, status=401)
        is_team_admin = "team_admin" in current_user["roles"]
        if not is_team_admin:
            return JsonResponse({"message": "unauthorized"}, status=401)  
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



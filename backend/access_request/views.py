from rest_framework.views import APIView
from utils.keycloak_auth import get_keycloak_admin, get_current_user
from django.http import JsonResponse
from access_request.models import AccessRequest
from dataproduct.models import DataProduct
from uuid import UUID
from django.core.serializers import serialize
import json
import os
import smtplib
from email.mime.text import MIMEText
from jinja2 import Template
from .constants import *
from django.core.exceptions import ObjectDoesNotExist, ValidationError
from uuid import UUID
from dataproduct.models import DataProduct
from dataproduct.serializers import DataProductSerializer
from django.core.exceptions import ObjectDoesNotExist
from keycloak.exceptions import KeycloakError

# Create your views here.
class AccessRequests(APIView):
    def get(self, request):
        '''endpoint for listing all the access requests'''

        current_user = get_current_user(request)

        # I WILL BE USING SCOPES INSTEAD OF MANUALLY VERIFYING WITH 
        # ROLES AFTER THE MERGE OF MANAGEMENT ROLES PR

        team = current_user['teams'][0]

        if not("team_admin" in current_user["roles"]):
            return JsonResponse({"message": "Unauthorized"}, status=401)

        keycloak_admin = get_keycloak_admin()
        
        try:
            team_uuid = UUID(str(team))
        except ValueError:
            return JsonResponse({"message": "invalid uuid (request access id)"}, status=400)

        access_requests = AccessRequest.objects.filter(resource_team=team_uuid).all()

        result = []
        
        for i, access_request in enumerate(access_requests):
            try:
                user = keycloak_admin.get_user(access_request.requester)

                user_groups = keycloak_admin.get_user_groups(user["id"])

                user_team = user_groups[0]["name"] if user_groups else ""

                user_data = {
                    "username": user.get("username"),
                    "first_name": user.get('firstName', ''),
                    "last_name": user.get('lastName', ''),
                    "team": user_team
                }

                try:
                    data_product = DataProduct.objects.get(id=access_request.resource)
                    e = {
                        "user": user_data,
                        "data_product": data_product.name
                    }
                    result.append(e)
                
                except ObjectDoesNotExist:
                    print(f"data product does not exist")
                    continue

            except KeycloakError as e:
                print(f"keycloak error in access requests get method")
                continue

        return JsonResponse({"access_requests": result}, safe=False)

    def post(self, request):
        '''Endpoing for requesting access to a resource'''
        current_user = get_current_user(request) 
        teams = current_user['teams']


        requested_resource_id = request.POST.get("requested_resource_id", None)
        resource_team = request.POST.get("resource_team", None)
        resource_type = request.POST.get("resource_type", None)
        resource_name = request.POST.get("resource_name", None)
        access_type = request.POST.get("access_type", None)
        user_language = request.POST.get("user_language", None)
        access_scope = request.POST.get("access_scope", None)
        cond = (requested_resource_id and resource_team and resource_type and resource_name and access_type and access_scope) 
        if cond is None:
            return JsonResponse({"message": "Bad Request"}, status=400)

        access_request = AccessRequest.objects.create(
            requester=current_user["id"],
            requester_team = teams,
            resource=requested_resource_id,
            resource_team=resource_team,
            resource_type=resource_type,
            status=STATUS_PENDING,
            access_type=access_type,
            resource_name=resource_name,
            user_language=user_language,
            access_scope=access_scope
        )
        access_request.save()
        return JsonResponse({"message":"Access Request Created"}, status=201)

    def patch(self, request):
        '''endpoint for updating'''
        current_user = get_current_user(request)
        
        try:
            request_decision = request.data["request_decision"]
            request_id = request.data["request_id"]
        except Exception:
            return JsonResponse({"message":"Missing params"}, status=400)
       
        request = AccessRequest.objects.filter(id=request_id).first()
        if request is None:
            return JsonResponse({"message":"No request with this id"}, status=400)
        if not ((str(request.resource_team) in current_user["teams"]) and ("team_admin" in current_user["roles"])):
            return JsonResponse({"message": "Unauthorized"}, status=401)
        request.status = request_decision
        request.save()

        #
        #   SEND EMAIL TO THE CONCERNED USER TO TELL IF THE REQUEST IS DENIED / ACCEPTED
        #
            
        # The resource name should be queried from that database
        keyclaok_admin = get_keycloak_admin()

        resource_name = request.resource_name
        language = request.user_language
        if request_decision.upper() == STATUS_APPROVED:
            if request.access_type.upper() == VIEW_REQUEST:
                role = keyclaok_admin.get_realm_role(f"{request.resource}_viewer")                
            elif request.access_type.upper() == EDIT_REQUEST: 
                role = keyclaok_admin.get_realm_role(f"{request.resource}_editor")
            else:
                return JsonResponse({"message": "Bad request"}, status=400)
            if request.access_scope.upper() == SINGLE_USER_SCOPE:               
                keyclaok_admin.assign_realm_roles(request.requester, role)
            elif request.access_scope.upper() == TEAM_SCOPE:
                keyclaok_admin.assign_group_realm_roles(request.requester_team, role)
            else:
                return JsonResponse({"message": "Bad request"}, status=400)
        if language.upper() == ENGLISH:
            subject = "Access request status update"
            resource_status = request_decision
        elif language.upper() == FRENCH:
            subject = "Mise à jour du statut de la demande d'accès"
            if request_decision.upper() == STATUS_APPROVED:
                resource_status ="acceptée"
            elif request_decision.upper() == STATUS_PENDING:
                resource_status ="refusée"
        user = keyclaok_admin.get_user(request.requester)
        requester_email, requester_name = user["email"], user["firstName"]
        template_file_name = f"access_request_status_{language.upper()}.jinja.html"    
        frontend_url = os.getenv("KEYCLOAK_REDIRECT_URI")
        with open("email_templates/" + template_file_name) as f:
            body = Template(f.read()).render(resource_name=resource_name, resource_status=resource_status, requester_name=requester_name)            
        sender = os.getenv("MAIL_USER")
        # querie the user email from keycloak
        
        recipients = [f"{requester_email}"]
        password = os.getenv("MAIL_PASSWORD")

        msg = MIMEText(body, 'html')
        msg['Subject'] = subject
        msg['From'] = sender
        msg['To'] = ', '.join(recipients)
        with smtplib.SMTP_SSL('smtp.gmail.com', 465) as smtp_server:
            smtp_server.login(sender, password)
            smtp_server.sendmail(sender, recipients, msg.as_string())
        return JsonResponse({"message": "request updated successfully"})
        

class AccessRequestsDataProducts(APIView):
    def get(self, request):
        '''endpoint for listing the access requests of a data product'''

        keycloak_admin = get_keycloak_admin()

        dp_id = request.query_params.get('dp_id')
        
        if not dp_id:
            raise ValidationError("data product id param is required")
                
        access_requests = AccessRequest.objects.filter(resource=dp_id).all()

        result = []
        for i, access_request in enumerate(access_requests):
            try:
                user = keycloak_admin.get_user(access_request.requester)

                user_groups = keycloak_admin.get_user_groups(user["id"])

                user_team = user_groups[0]["name"] if user_groups else ""

                user_data = {
                    "username": user.get("username"),
                    "first_name": user.get('firstName', ''),
                    "last_name": user.get('lastName', ''),
                    "team": user_team
                }

                try:
                    data_product = DataProduct.objects.get(id=access_request.resource)
                    e = {
                        "user": user_data,
                        "visibility": data_product.access_type
                    }
                    result.append(e)
                
                except ObjectDoesNotExist:
                    print(f"data product does not exist")
                    continue

            except KeycloakError as e:
                print(f"keycloak error in access requests get method")
                continue
            
        return JsonResponse({"access_requests": result}, safe=False)

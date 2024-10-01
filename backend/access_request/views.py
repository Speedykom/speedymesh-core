from django.shortcuts import render
from rest_framework.views import APIView
from utils.keycloak_auth import get_keycloak_admin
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

# Create your views here.
class AccessRequests(APIView):
    def get(self, request):
        '''Endpoing for listing all the access requests'''
        keycloak_admin = get_keycloak_admin()

        current_user = request.current_user
        if current_user is None:
            return JsonResponse({"message": "Unauthorized"}, status=404)

        ### VERIFY IF THE USER HAS ROLE _team_admin
        is_team_admin = "team_admin" in current_user["roles"]

        if not is_team_admin:
            return JsonResponse({"message": "unauthorized"}, status=404)  
        team = current_user['team']

        ## Lising all access requests where resource_team == the admin's team

        access_requests = AccessRequest.objects.filter(resource_team=UUID(team)).all()
        serialized_data = serialize("json", access_requests)
        serialized_data = json.loads(serialized_data)

        return JsonResponse({"access_requests": serialized_data}, safe=False)


    def post(self, request):
        '''Endpoing for requesting access to a resource'''
        current_user = request.current_user
        if current_user is None:
            return JsonResponse({"message": "Unauthorized"}, status=404) 
        team = current_user['team']


        requested_resource_id = request.POST.get("requested_resource_id", None)
        resource_team = request.POST.get("resource_team", None)
        resource_type = request.POST.get("resource_type", None)
        resource_name = request.POST.get("resource_name", None)
        access_type = request.POST.get("access_type", None)


        cond = (requested_resource_id and resource_team and resource_type and resource_name and access_type) 
        if cond is None:
            return JsonResponse({"message": "Bad Request"}, status=400)

        access_request = AccessRequest.objects.create(
            requester=current_user["id"],
            resource=requested_resource_id,
            resource_team=resource_team,
            resource_type=resource_type,
            status="Pending",
            resource_name=resource_name,
            access_type=access_type
        )
        access_request.save()
        return JsonResponse({"message":"Access Request Created"}, status=201)

    def patch(self, request):
        '''endpoint for updating'''
        current_user = request.current_user
        if current_user is None:
            return JsonResponse({"message": "Unauthorized"}, status=404) 
        
        is_team_admin = "team_admin" in current_user["roles"]
        if not is_team_admin:
            return JsonResponse({"message": "unauthorized"}, status=404)
        
        team = current_user['team']
        try:
            request_decision = request.data["request_decision"]
            request_id = request.data["request_id"]
        except Exception:
            return JsonResponse({"message":"Missing params"})

        if request_decision == None or request_id == None:
            return JsonResponse({"missing params request_decision or request_id"})
        
        request = AccessRequest.objects.filter(id=request_id).first()
        if request is None:
            return JsonResponse({"message":"No request with this id"}, status=400)
        request.status = request_decision
        request.save()

        #
        #   SEND EMAIL TO THE CONCERNED USER TO TELL IF THE REQUEST IS DENIED / ACCEPTED
        #
        # current_language = request.data["current_language"]
        current_language = "EN"
        # The resource name should be queried from that database
        resource_name = request.resource_name
        
        if current_language.upper() == 'EN':
            subject = "Access request status update"
            resource_status = request_decision
        elif current_language.upper() == 'FR':
            subject = "Mise à jour du statut de la demande d'accès"
            if request_decision.upper() == "APPROVED":
                resource_status ="acceptée"
            elif request_decision.upper() == "DENIED":
                resource_status ="refusée"
        keyclaok_admin = get_keycloak_admin()
        user = keyclaok_admin.get_user(request.requester)
        requester_email, requester_name = user["email"], user["firstName"]
        template_file_name = f"access_request_status_{current_language.upper()}.jinja.html"    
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
        





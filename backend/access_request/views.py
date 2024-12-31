from rest_framework.views import APIView
from utils.keycloak_auth import get_keycloak_admin, get_current_user, assign_role_to_team, assign_role_to_user, get_current_user_profile
from core.settings import EMAIL_HOST_USER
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
from rest_framework.response import Response
from django.core.mail import send_mail
from rest_framework import status
from django.core.exceptions import ImproperlyConfigured
from socket import error as socket_error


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
        try:
            pk = request.data.get("dataproduct_id", '')
            if pk == '':
                return Response({
                    "status": "Fail", "message": "No data product id specified."},
                    status=status.HTTP_400_BAD_REQUEST)
            access_scope = request.data.get("access_scope", "")
            if not (access_scope.upper() == SINGLE_USER_SCOPE or access_scope.upper()==TEAM_SCOPE):
                return Response(
                    {"status": "Fail", "message": "access_scope can be SINGLE_USER or TEAM"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            
            purpose = request.data.get('purpose', '').strip()
            access_type = request.data.get('access_type', 'viewer') # Viewing or Consuming
            selected_team = request.data.get('selected_team', '').strip()

            if access_scope == TEAM_SCOPE and selected_team == "":
                return Response(
                    {"status": "Fail", "message": "selected_team is required"},
                    status=status.HTTP_400_BAD_REQUEST
                )

            if not purpose:
                return Response(
                    {"status": "Fail", "message": "purpose is required"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            
            data_product = DataProduct.objects.get(id=pk)
            data_product_name = data_product.name
            data_product_owner = get_current_user_profile(data_product.owner_id)
            current_user = get_current_user(request)
            current_user_profile = get_current_user_profile(current_user["id"])

            

            

            # Check if the access request already exists
            if AccessRequest.objects.filter(
                requester=current_user["id"],
                resource=pk,
                access_scope=access_scope
            ).exists():
                return Response(
                    {"status": "Fail", "message": "Access request already exists."},
                    status=status.HTTP_400_BAD_REQUEST
                )
            else:
                self.save_access_request(data_product, purpose, access_type, selected_team, current_user, access_scope)
                self.send_access_request_email(data_product_name, data_product_owner, current_user_profile["firstName"])
        except DataProduct.DoesNotExist:
            return Response(
                {"status": "Fail", "message": f"DataProduct {data_product.name} not found "},
                status=status.HTTP_404_NOT_FOUND,
            )
        except (ImproperlyConfigured, socket_error) as e:
            return Response({"status": "Fail", "message": f"Email notification failed : {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        return Response({"message": "Access request sent successfully"}, status=status.HTTP_200_OK)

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
            
        if not (f"{request.resource}_owner" in current_user["roles"]):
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
                if request.access_scope.upper() == SINGLE_USER_SCOPE:
                    assign_role_to_user(request.requester, f"{request.requester}_viewer")
                if request.access_scope.upper() == TEAM_SCOPE:
                    assign_role_to_team(request.requester_team, f"{request.requester}_viewer")
            if request.access_type.upper() == CONSUME_REQUEST:
                if request.access_scope.upper() == SINGLE_USER_SCOPE:
                    assign_role_to_user(request.requester, f"{request.requester}_consumer")
                if request.access_scope.upper() == TEAM_SCOPE:
                    assign_role_to_team(request.requester_team, f"{request.requester}_consumer")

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
    
    def send_access_request_email(self, data_product_name, data_product_owner, username):
        subject = f"Access Request for {data_product_name}"
        message = f"User {username} has requested access to the data product {data_product_name}."
        html_message = f"""
            <html>
                <body>
                    <p>Dear <strong>{data_product_owner['firstName']}</strong> <strong>{data_product_owner['lastName']}</strong>,</p>
                    <p>User <strong>{username}</strong> has requested access to the data product <strong>{data_product_name}</strong>.</p>
                    <p>Please review the request and take the necessary actions.</p>
                    <p>Kind regards,</p>
                    <p>SpeedyMesh Team.</p>
                </body>
            </html>
            """
        send_mail(subject, message, EMAIL_HOST_USER, [data_product_owner['email']], html_message=html_message)

    def save_access_request(self, data_product, purpose, access_type, selected_team, current_user, access_scope):
        access_request = AccessRequest.objects.create(
                requester=current_user["id"],
                resource=data_product.id,
                resource_team=data_product.team_id,
                resource_type="DATA_PRODUCT",
                status="Pending",
                resource_name=data_product.name,
                access_type=access_type,
                purpose=purpose,
                team_name=selected_team,
                access_scope=access_scope
            )
        access_request.save()
        

class AccessRequestsDataProducts(APIView):
    def get(self, request):
        '''endpoint for listing the access requests of a data product'''
        current_user = get_current_user(request)

        keycloak_admin = get_keycloak_admin()

        dp_id = request.query_params.get('dp_id')

        if not dp_id:
            raise ValidationError("data product id param is required")
        
        if not(f"{dp_id}_owner" in current_user["roles"]):
            return Response({
                    "status": "Unauthorized"},
                    status=status.HTTP_401_UNAUTHORIZED)

        access_requests = AccessRequest.objects.filter(resource=dp_id).all()

        result = []
        for i, access_request in enumerate(access_requests):
            try:
                user = keycloak_admin.get_user(access_request.requester)
                user_data = {
                    "username": user.get("username"),
                    "first_name": user.get('firstName', ''),
                    "last_name": user.get('lastName', ''),
                    "team": access_request.requester_team
                }

                try:
                    data_product = DataProduct.objects.get(id=access_request.resource)
                    e = {
                        "user": user_data,
                        "visibility": access_request.access_scope,  
                        "scope": access_request.access_type
                    }
                    result.append(e)
                
                except ObjectDoesNotExist:
                    print(f"data product does not exist")
                    continue

            except KeycloakError as e:
                print(f"keycloak error in access requests get method")
                continue
            
        return JsonResponse({"access_requests": result}, safe=False)


    

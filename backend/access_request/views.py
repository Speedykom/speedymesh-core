from rest_framework.views import APIView
from utils.keycloak_auth import get_keycloak_admin, get_current_user, assign_role_to_team, assign_role_to_user, get_current_user_profile
from core.settings import EMAIL_HOST_USER
from django.http import JsonResponse
from access_request.models import AccessRequest
from data_product.models import DataProduct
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
from data_product.models import DataProduct
from data_product.serializers import DataProductSerializer
from django.core.exceptions import ObjectDoesNotExist
from keycloak.exceptions import KeycloakError
from rest_framework.response import Response
from django.core.mail import send_mail
from rest_framework import status
from django.core.exceptions import ImproperlyConfigured
from socket import error as socket_error
from utils.notification_service import NotificationService
import logging

logger = logging.getLogger(__name__)


# Create your views here.
class AccessRequests(APIView):

    def __init__(self):
        self.notification_service = NotificationService()

    def get(self, request):
        '''endpoint for listing all the access requests for all users'''
        current_user = get_current_user(request)
        team = current_user['teams'][0]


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
            selected_team = request.data.get('selected_team', '').strip()
            selected_team_name = request.data.get('selected_team_name', '').strip()

            if access_scope == TEAM_SCOPE and not selected_team:
                return Response(
                    {"status": "Fail", "message": "Team is required"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if access_scope == TEAM_SCOPE:
                current_user = get_current_user(request)
                if "team_admin" not in current_user["roles"]:
                    return Response(
                        {"status": "Fail", "message": "Only team admins can request access for a team."},
                        status=status.HTTP_403_FORBIDDEN,
                    )

            if not purpose:
                return Response(
                    {"status": "Fail", "message": "Purpose is required"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            try:
                data_product = DataProduct.objects.get(id=pk)
            except DataProduct.DoesNotExist:
                return Response(
                    {"status": "Fail", "message": f"DataProduct not found"},
                    status=status.HTTP_404_NOT_FOUND,
                )

            data_product_name = data_product.name
            data_product_owner = get_current_user_profile(data_product.owner_id)
            current_user = get_current_user(request)
            current_user_profile = get_current_user_profile(current_user["id"])

            # Check if the access request already exists
            if access_scope == SINGLE_USER_SCOPE:
                if AccessRequest.objects.filter(requester=current_user["id"], resource=pk).exists():
                    return Response(
                        {"status": "Fail", "message": "Access request already exists."},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            elif access_scope == TEAM_SCOPE:
                if AccessRequest.objects.filter(requester_team=selected_team, resource=pk).exists():
                    return Response(
                        {"status": "Fail", "message": "Access request already exists."},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            else:
                return Response(
                    {"status": "Bad Request", "message": "Specify a correct access_scope."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            self.save_access_request(data_product, purpose, selected_team, selected_team_name, current_user, access_scope)
            self.send_access_request_email(data_product_name, data_product_owner, current_user_profile["firstName"])

        except (ImproperlyConfigured, socket_error) as e:
            return Response({"status": "Fail", "message": f"Email notification failed: {str(e)}"},
                            status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        return Response({"message": "Access request sent successfully"}, status=status.HTTP_200_OK)

    def patch(self, request):
        '''endpoint for updating'''
        current_user = get_current_user(request)

        try:
            request_decision = request.data["request_decision"]
            request_id = request.data["request_id"]
        except Exception:
            return JsonResponse({"message":"Missing params"}, status=400)

        access_request = AccessRequest.objects.filter(id=request_id).first()
        if access_request is None:
            logger.warning(f"Access request not found with ID: {request_id}")
            return JsonResponse({"message":"No request with this id"}, status=400)

        if not (f"{access_request.resource}_owner" in current_user["roles"]):
            return JsonResponse({"message": "Unauthorized"}, status=401)

        language = request.data.get("user_language", "EN")
        access_request.status = request_decision
        access_request.save()

        # The resource name should be queried from that database
        keycloak_admin = get_keycloak_admin()
        resource_name = access_request.resource_name

        if request_decision.upper() == STATUS_APPROVED:
            if access_request.access_scope.upper() == SINGLE_USER_SCOPE:
                assign_role_to_user(access_request.requester, f"{access_request.resource}_consumer")
                logger.info(f"Assigned consumer role to user {access_request.requester}")
            if access_request.access_scope.upper() == TEAM_SCOPE:
                assign_role_to_team(access_request.requester_team, f"{access_request.resource}_consumer")
                logger.info(f"Assigned consumer role to team {access_request.requester_team}")

        # Prepare notification message based on language and decision
        try:
            if language.upper() == ENGLISH:
                notification_title = "Access request status update"
                if request_decision.upper() == STATUS_APPROVED:
                    notification_message = f"Your access request for {resource_name} has been approved"
                else:
                    notification_message = f"Your access request for {resource_name} has been denied"
            elif language.upper() == FRENCH:
                notification_title = "Mise à jour du statut de la demande d'accès"
                if request_decision.upper() == STATUS_APPROVED:
                    notification_message = f"Votre demande d'accès pour {resource_name} a été acceptée"
                else:
                    notification_message = f"Votre demande d'accès pour {resource_name} a été refusée"

            # Send email notification
            email_sent = False
            try:
                if language.upper() == ENGLISH:
                    email_subject = "Access request status update"
                    resource_status = request_decision
                elif language.upper() == FRENCH:
                    email_subject = "Mise à jour du statut de la demande d'accès"
                    if request_decision.upper() == STATUS_APPROVED:
                        resource_status ="acceptée"
                    elif request_decision.upper() == STATUS_DENIED:
                        resource_status ="refusée"

                user = keycloak_admin.get_user(access_request.requester)
                requester_email, requester_name = user["email"], user["firstName"]

                template_file_name = f"access_request_status_{language.upper()}.jinja.html"
                with open("email_templates/" + template_file_name) as f:
                    body = Template(f.read()).render(
                        resource_name=resource_name,
                        resource_status=resource_status,
                        requester_name=requester_name
                    )

                sender = os.getenv("MAIL_USER")
                recipients = [f"{requester_email}"]
                password = os.getenv("MAIL_PASSWORD")

                msg = MIMEText(body, 'html')
                msg['Subject'] = email_subject
                msg['From'] = sender
                msg['To'] = ', '.join(recipients)

                with smtplib.SMTP_SSL('smtp.gmail.com', 465) as smtp_server:
                    smtp_server.login(sender, password)
                    smtp_server.sendmail(sender, recipients, msg.as_string())

                email_sent = True
                logger.info(f"Successfully sent email notification for request {request_id} to {requester_email}")
            except Exception as email_error:
                logger.error(
                    f"Failed to send email notification for request {request_id}: {str(email_error)}",
                    exc_info=True,
                    extra={
                        'request_id': request_id,
                        'recipient': requester_email,
                        'resource': resource_name
                    }
                )

            # Send in-app notification
            try:
                self.notification_service.notify_user_sync(
                    user_id=access_request.requester,
                    message=notification_message,
                    title=notification_title,
                    notification_type='INFO' if request_decision.upper() == STATUS_APPROVED else 'WARNING'
                )
                logger.info(f"Successfully sent in-app notification for request {request_id} to user {access_request.requester}")
            except Exception as notification_error:
                logger.error(
                    f"Failed to send in-app notification for request {request_id}: {str(notification_error)}",
                    exc_info=True,
                    extra={
                        'request_id': request_id,
                        'user_id': access_request.requester,
                        'resource': resource_name
                    }
                )

            if not email_sent:
                logger.warning(f"Email notification failed for request {request_id}")

        except Exception as e:
            logger.error(
                f"Error preparing notifications for request {request_id}: {str(e)}",
                exc_info=True,
                extra={
                    'request_id': request_id,
                    'resource': resource_name,
                    'decision': request_decision
                }
            )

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

    def save_access_request(self, data_product, purpose, selected_team, selected_team_name, current_user, access_scope):
        if selected_team == "":
            selected_team = None
        access_request = AccessRequest.objects.create(
                requester=current_user["id"],
                resource=data_product.id,
                resource_team=data_product.team_id,
                resource_type="DATA_PRODUCT",
                status="PENDING",
                resource_name=data_product.name,
                purpose=purpose,
                requester_team=selected_team,
                requester_team_name=selected_team_name,
                access_scope=access_scope
            )
        access_request.save()

class UserAccessRequests(APIView):

    def get(self, request):
        '''Endpoint for listing non-revoked access requests issued by the current user'''
        current_user = get_current_user(request)
        user_id = current_user["id"]
        result = []

        try:
            # Get non-revoked requests where user is the direct requester
            user_requests = AccessRequest.objects.filter(
                requester=user_id
            ).exclude(status='REVOKED').order_by('-creation_date')
            print(user_requests)
            # Get non-revoked requests where user is a team admin requesting for their team
            team_requests = []
            if "team_admin" in current_user["roles"]:
                user_teams = current_user.get("teams", [])
                if user_teams:
                    team_requests = AccessRequest.objects.filter(
                        requester_team__in=user_teams
                    ).exclude(status='REVOKED').order_by('-creation_date')
            print(team_requests)

            all_requests = list(user_requests) + list(team_requests)
            print(all_requests)
            unique_requests = {req.id: req for req in all_requests}.values()
            print(unique_requests)

            keycloak_admin = get_keycloak_admin()

            for req in unique_requests:
                try:
                    if not req.resource:
                        continue

                    data_product = DataProduct.objects.get(id=req.resource)

                    requester_info = {
                        "type": "user",
                        "name": "Unknown",
                        "username": "unknown"
                    }

                    if req.access_scope == 'SINGLE_USER':
                        try:
                            user = keycloak_admin.get_user(req.requester)
                            requester_info = {
                                "type": "user",
                                "name": f"{user.get('firstName', '')} {user.get('lastName', '')}".strip() or "Unknown User",
                                "username": user.get('username', 'unknown')
                            }
                        except Exception as e:
                            print(f"Keycloak error for user {req.requester}: {str(e)}")
                    else:
                        requester_info = {
                            "type": "team",
                            "name": req.requester_team_name or "Unknown Team",
                            "id": req.requester_team
                        }

                    result.append({
                        "id": str(req.id),
                        "resource": {
                            "id": str(req.resource),
                            "name": getattr(data_product, 'name', 'Unknown Resource'),
                            "type": req.resource_type
                        },
                        "requester": requester_info,
                        "created_at": req.creation_date.strftime("%Y-%m-%d"),
                        "status": req.status,
                        "purpose": req.purpose or "No purpose provided",
                        "access_scope": req.access_scope,
                        "can_cancel": req.status == 'PENDING' and (
                            req.requester == user_id or
                            ("team_admin" in current_user["roles"] and
                            req.requester_team in current_user.get("teams", []))
                        )
                    })

                except Exception as e:
                    print(f"Error processing request {req.id}: {str(e)}")
                    continue

            return JsonResponse({"requests": result}, status=200)

        except Exception as e:
            print(f"Error in get_my_requests: {str(e)}")
            return JsonResponse(
                {
                    "error": str(e),
                    "message": "An error occurred while fetching your requests"
                },
                status=500
            )

    def delete(self, request, request_id):
        '''Endpoint for canceling/deleting an access request'''
        current_user = get_current_user(request)

        try:
            try:
                request_uuid = UUID(str(request_id))
            except ValueError:
                return JsonResponse(
                    {"message": "Invalid request ID format"},
                    status=status.HTTP_400_BAD_REQUEST
                )

            access_request = AccessRequest.objects.get(id=request_uuid)

            can_cancel = (
                access_request.status == 'PENDING' and
                (
                    access_request.requester == current_user["id"] or
                    (
                        "team_admin" in current_user["roles"] and
                        access_request.requester_team in current_user.get("teams", [])
                    )
                )
            )

            if not can_cancel:
                return JsonResponse(
                    {"message": "You cannot cancel this request"},
                    status=status.HTTP_403_FORBIDDEN
                )

            access_request.delete()

            return JsonResponse(
                {"message": "Request canceled successfully"},
                status=status.HTTP_200_OK
            )

        except AccessRequest.DoesNotExist:
            return JsonResponse(
                {"message": "Request not found"},
                status=status.HTTP_404_NOT_FOUND
            )
        except Exception as e:
            print(f"Error canceling request {request_id}: {str(e)}")
            return JsonResponse(
                {"message": "An error occurred while canceling the request"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class AccessRequestsDataProducts(APIView):
    def get(self, request):
        '''endpoint for listing the access requests of a data product'''
        current_user = get_current_user(request)

        keycloak_admin = get_keycloak_admin()

        dp_id = request.query_params.get('dp_id')

        if not dp_id:
            return Response(
                {"message": "Missing param: dp_id"},
                status=status.HTTP_400_BAD_REQUEST
            )
        if not (f"{dp_id}_owner" in current_user["roles"]):
            return Response(
                {"status": "Forbidden", "message": "You are not the owner of this data product."},
                status=status.HTTP_401_UNAUTHORIZED
            )

        if not DataProduct.objects.filter(id=dp_id).exists():
            return Response(
                {"status": "Fail", "message": "There is no Data Product with this id"},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Only return requests with PENDING status
        access_requests = AccessRequest.objects.filter(
            resource=dp_id,
            status="Pending"
        ).all()

        result = []
        for access_request in access_requests:
            try:
                user = keycloak_admin.get_user(access_request.requester)
                request_details = {
                    "id": str(access_request.id),
                    "user": {
                        "username": user.get("username"),
                        "first_name": user.get('firstName', ''),
                        "last_name": user.get('lastName', ''),
                        "team": access_request.requester_team_name
                    },
                    "visibility": access_request.access_scope,
                    "scope": access_request.access_scope
                }
                result.append(request_details)
            except KeycloakError as e:
                continue
        return JsonResponse({"access_requests": result}, safe=False)




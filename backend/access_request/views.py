import logging
import os
from datetime import datetime
from functools import partial
from socket import error as socket_error
from uuid import UUID

from django.conf import settings as django_settings
from django.core.exceptions import ImproperlyConfigured
from django.core.mail import EmailMessage
from django.http import JsonResponse
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from jinja2 import Template
from keycloak.exceptions import KeycloakError
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from access_request.models import AccessRequest
from access_request.notification_metadata import (
    build_access_request_list_notification_metadata,
    build_access_request_notification_metadata,
)
from access_request.tasks import trigger_access_request_email, trigger_decision_email
from core.request_id import safe_exception_frames
from data_product.models import DataProduct
from mailer.brand import email_brand
from utils.audit_logger import (
    log_access_request_approved,
    log_access_request_denied,
    log_access_request_revoked,
    log_access_request_submitted,
)
from utils.keycloak_auth import (
    DataProductScope,
    get_current_user,
    get_current_user_profile,
    get_keycloak_admin,
    get_team_admins,
    grant_consume_permission_to_team,
    grant_consume_permission_to_user,
    revoke_consume_permission_from_team,
    revoke_consume_permission_from_user,
    user_has_dp_permission,
)
from utils.notification_i18n import notification_i18n
from utils.notification_service import NotificationService
from utils.superset_roles import refresh_superset_roles

from .constants import *

logger = logging.getLogger(__name__)


def _owner_text(product):
    """The owner of an already loaded data product as text, or None when it has none.
    Every audit event about a request records its owner through this one function.
    `owner_id` is a property read from the product's team and raises when the team has no
    owner; writing an audit event must never take the request down with it."""
    try:
        owner = product.owner_id if product else None
    except Exception:
        logger.warning("Could not read the owner of data product %s for the audit event", getattr(product, "id", None))
        return None
    return str(owner) if owner else None


def _product_owner_id(resource_id):
    """The owner of a data product, given only its id, as text, or None when it cannot be found.
    Audit logging must never stop a decision, so a failed lookup gives None."""
    try:
        # owner_id is a property of the loaded product, not a column, so it cannot go through
        # values_list(): load the product, then read it.
        product = DataProduct.objects.filter(id=resource_id).first()
    except Exception:
        logger.warning("Could not look up the owner of data product %s for the audit event", resource_id)
        return None
    return _owner_text(product)


def access_request_event_metadata(access_request, resource_name):
    """What the audit trail records about a decision on a request. The product id and
    its owner let the audit trail show the event to the owner of the product."""
    return {
        "resource_name": resource_name,
        "access_scope": access_request.access_scope,
        "requester": access_request.requester,
        "data_product_id": str(access_request.resource),
        "data_product_owner": _product_owner_id(access_request.resource),
    }


def _branded_email(subject, body, recipient, brand):
    """Build an HTML mail with the brand logo inline, sent through the deployment's mail server.

    SPEED-1949: the decision and revocation mails used to open their own
    connection to Gmail. Every access request mail is now an EmailMessage like
    the invitations, so Django sends it with the configured backend
    (mailer.backends), which refuses when the deployment set no server.
    """
    msg = EmailMessage(
        subject=subject,
        body=body,
        from_email=django_settings.DEFAULT_FROM_EMAIL,
        to=[recipient],
    )
    msg.content_subtype = "html"
    # Embed the logo as a related inline part so `cid:` resolves in the client.
    msg.mixed_subtype = "related"
    msg.attach(brand.logo_part())
    return msg


_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_EMAIL_TEMPLATES_DIR = os.path.join(_BACKEND_DIR, "email_templates")


def _resolve_group_org_and_team(group_id):
    """Return the (organisation, team) names for a Keycloak group id, best effort."""
    if not group_id:
        return "", ""
    try:
        group = get_keycloak_admin().get_group(str(group_id))
        parts = [p for p in group.get("path", "").split("/") if p]
        if len(parts) == 1:
            return parts[0], ""
        if len(parts) >= 2:
            return parts[0], parts[-1]
    except Exception:
        logger.warning("Could not resolve group %s for access request email", group_id)
    return "", ""


def _administered_team_name(user_id, group_id):
    """Return the team name if ``group_id`` is a team administered by ``user_id``.

    A team is a sub-group (path ``/organisation/team``) whose administrator the
    team module records in the group attribute ``team_admin``; its fourth element
    is the user id (see ``team.views.may_administer_team``). A top-level
    organisation group, a team administered by someone else or a group that does
    not resolve all return "" so the caller denies. A Keycloak failure is raised,
    not swallowed, so the caller can fail closed instead of trusting the body.
    """
    group = get_keycloak_admin().get_group(str(group_id)) or {}
    parts = [p for p in (group.get("path") or "").split("/") if p]
    if len(parts) < 2:
        return ""
    recorded_admin = (group.get("attributes") or {}).get("team_admin") or []
    if len(recorded_admin) < 4 or recorded_admin[3] != user_id:
        return ""
    return parts[-1]


ACCESS_SCOPE_LABELS = {
    ENGLISH: {SINGLE_USER_SCOPE: "Individual access", TEAM_SCOPE: "Team access"},
    FRENCH: {SINGLE_USER_SCOPE: "Accès individuel", TEAM_SCOPE: "Accès d'équipe"},
}


def _access_scope_label(access_request, language):
    """Human-readable access scope for emails, naming the team on team-scoped requests."""
    labels = ACCESS_SCOPE_LABELS.get(language.upper(), ACCESS_SCOPE_LABELS[ENGLISH])
    label = labels.get(access_request.access_scope, access_request.access_scope)
    if access_request.access_scope == TEAM_SCOPE and access_request.requester_team_name:
        return f"{label} ({access_request.requester_team_name})"
    return label


def _resolve_resource_org_name(keycloak_admin, group_id):
    """First segment of the owning team's Keycloak group path, i.e. its organisation."""
    if not group_id:
        return ""
    try:
        group = keycloak_admin.get_group(str(group_id))
        parts = [part for part in group.get("path", "").split("/") if part]
        return parts[0] if parts else ""
    except Exception:
        logger.warning("Could not resolve organisation for group %s", group_id)
        return ""


def _get_cached_keycloak_value(cache, key, loader):
    cache_key = str(key)
    if cache_key not in cache:
        try:
            cache[cache_key] = (True, loader(cache_key))
        except Exception as error:
            cache[cache_key] = (False, error)

    loaded, value = cache[cache_key]
    if not loaded:
        raise value
    return value


def _refresh_superset_roles_for(access_request):
    # a team grant reaches every member, so every user re-checks
    if (access_request.access_scope or "").upper() == SINGLE_USER_SCOPE:
        refresh_superset_roles(user_ids=[access_request.requester])
    else:
        refresh_superset_roles(everyone=True)


class AccessRequests(APIView):
    keycloak_scopes = {
        "GET": "data-product:read",
        "POST": "data-product:read",
        # patch() is the approve/deny decision. Without this entry the
        # fail-closed scope middleware denied every PATCH before the view ran,
        # so no owner could ever approve an access request (SPEED-913). The
        # object-level authority stays the UMA own check inside patch().
        "PATCH": "data-product:read",
    }

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.notification_service = NotificationService()

    @swagger_auto_schema(
        operation_summary="List all access requests",
        tags=["Access Requests"],
        operation_description="Returns all access requests sent to the current user's team.",
        responses={200: openapi.Response("List of access requests")},
    )
    def get(self, request):
        """endpoint for listing all the access requests for all users"""
        current_user = get_current_user(request)
        if current_user is None:
            return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)
        team = current_user["teams"][0]

        keycloak_admin = get_keycloak_admin()

        try:
            team_uuid = UUID(str(team))
        except ValueError:
            return JsonResponse({"message": "invalid uuid (request access id)"}, status=400)

        access_requests = list(AccessRequest.objects.filter(resource_team=team_uuid).order_by("-created_at"))
        data_products = DataProduct.objects.in_bulk({access_request.resource for access_request in access_requests})
        user_cache = {}
        group_cache = {}

        result = []

        for access_request in access_requests:
            try:
                user = _get_cached_keycloak_value(
                    user_cache,
                    access_request.requester,
                    keycloak_admin.get_user,
                )

                if access_request.access_scope == AccessRequest.AccessScope.TEAM:
                    user_team = access_request.requester_team_name or ""
                else:
                    user_groups = _get_cached_keycloak_value(
                        group_cache,
                        user["id"],
                        keycloak_admin.get_user_groups,
                    )
                    user_team = user_groups[0]["name"] if user_groups else ""

                user_data = {
                    "username": user.get("username"),
                    "first_name": user.get("firstName", ""),
                    "last_name": user.get("lastName", ""),
                    "team": user_team,
                }

                data_product = data_products.get(access_request.resource)
                if data_product is None:
                    continue
                result.append(
                    {
                        "id": str(access_request.id),
                        "user": user_data,
                        "data_product": data_product.name,
                        "data_product_id": str(data_product.id),
                        "purpose": access_request.purpose,
                        "status": access_request.status,
                        "access_scope": access_request.access_scope,
                        "created_at": access_request.created_at.strftime("%Y-%m-%d")
                        if access_request.created_at
                        else None,
                        "response_notes": access_request.response_notes or "",
                        "updated_at": access_request.updated_at.strftime("%Y-%m-%d")
                        if access_request.updated_at
                        else None,
                    }
                )

            except KeycloakError:
                continue

        return JsonResponse({"access_requests": result}, safe=False)

    @swagger_auto_schema(
        operation_summary="Request access to a data product",
        tags=["Access Requests"],
        operation_description="Submit a request for access to a specific data product, either for the current user or their team. The access_scope field is always required. For 'TEAM' also send selected_team, the id of a team you belong to and administer; the team name is taken from Keycloak.",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["dataproduct_id", "access_scope", "purpose"],
            properties={
                "dataproduct_id": openapi.Schema(
                    type=openapi.TYPE_STRING, format="uuid", description="ID of the data product to request access for."
                ),
                "access_scope": openapi.Schema(
                    type=openapi.TYPE_STRING,
                    enum=["SINGLE_USER", "TEAM"],
                    description="Choose 'SINGLE_USER' to request access for yourself, or 'TEAM' to request for your team. This will appear as a dropdown.",
                ),
                "purpose": openapi.Schema(type=openapi.TYPE_STRING, description="Purpose of the access request."),
                "selected_team": openapi.Schema(
                    type=openapi.TYPE_STRING,
                    format="uuid",
                    description="Required only if access_scope is 'TEAM': the id of a team you belong to and administer. Leave blank for 'SINGLE_USER'.",
                ),
                "selected_team_name": openapi.Schema(
                    type=openapi.TYPE_STRING,
                    description="Ignored. The team name is resolved from Keycloak.",
                ),
            },
            example={
                "dataproduct_id": "123e4567-e89b-12d3-a456-426614174000",
                "access_scope": "SINGLE_USER",
                "purpose": "For analytics project",
            },
        ),
        responses={
            200: "Access request sent successfully",
            400: "Bad request or missing parameters",
            403: "Not authorized to perform this request",
            404: "Data product not found, or not visible to the caller",
            503: "The team could not be verified with the identity provider",
        },
    )
    def post(self, request):
        """Endpoint for requesting access to a resource"""
        try:
            pk = request.data.get("dataproduct_id", "")
            if pk == "":
                return Response(
                    {"status": "Fail", "message": "No data product id specified."}, status=status.HTTP_400_BAD_REQUEST
                )
            access_scope = str(request.data.get("access_scope", "")).strip().upper()
            if access_scope not in (SINGLE_USER_SCOPE, TEAM_SCOPE):
                return Response(
                    {"status": "Fail", "message": "access_scope can be SINGLE_USER or TEAM"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            purpose = request.data.get("purpose", "").strip()
            selected_team = request.data.get("selected_team", "").strip()
            selected_team_name = request.data.get("selected_team_name", "").strip()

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
                # The team comes from the body. ``team_admin`` is a realm role, so it
                # proves nothing about which team; bind the request to a team the
                # caller belongs to AND administers, and take the displayed name from
                # Keycloak, never from the body (SPEED-1026).
                if selected_team not in current_user.get("teams", []):
                    return Response(
                        {"status": "Fail", "message": "You can only request access for a team you belong to."},
                        status=status.HTTP_403_FORBIDDEN,
                    )
                try:
                    selected_team_name = _administered_team_name(current_user["id"], selected_team)
                except KeycloakError as error:
                    logger.warning(
                        "Could not verify team %s for an access request error_type=%s",
                        selected_team,
                        type(error).__name__,
                    )
                    return Response(
                        {"status": "Fail", "message": "Could not verify the team, please try again."},
                        status=status.HTTP_503_SERVICE_UNAVAILABLE,
                    )
                if not selected_team_name:
                    return Response(
                        {"status": "Fail", "message": "You can only request access for a team you administer."},
                        status=status.HTTP_403_FORBIDDEN,
                    )

            if not purpose:
                return Response(
                    {"status": "Fail", "message": "Purpose is required"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if len(purpose) > PURPOSE_MAX_LENGTH:
                return Response(
                    {"status": "Fail", "message": f"Purpose must be at most {PURPOSE_MAX_LENGTH} characters"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # A product the caller cannot see answers exactly like an unknown id. Otherwise
            # a request on a private product of another team would put its name and owner
            # in the caller's own request list, and the answer would tell which ids exist
            # (SPEED-1961). VIEW is the same check the product's own page makes.
            not_found = Response(
                {"status": "Fail", "message": "DataProduct not found"},
                status=status.HTTP_404_NOT_FOUND,
            )
            if not user_has_dp_permission(request, pk, DataProductScope.VIEW):
                return not_found
            try:
                data_product = DataProduct.objects.get(id=pk)
            except DataProduct.DoesNotExist:
                return not_found

            data_product_name = data_product.name
            data_product_owner = get_current_user_profile(data_product.owner_id)
            current_user = get_current_user(request)
            current_user_profile = get_current_user_profile(current_user["id"])

            # Check if the access request already exists and isn't revoked
            if access_scope == SINGLE_USER_SCOPE:
                existing_request = (
                    AccessRequest.objects.filter(requester=str(current_user["id"]), resource=pk)
                    .exclude(status__in=["REVOKED", "DENIED"])
                    .first()
                )

                if existing_request:
                    return Response(
                        {
                            "status": "Fail",
                            "message": "You already have an active access request for this data product.",
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )
            elif access_scope == TEAM_SCOPE:
                existing_request = (
                    AccessRequest.objects.filter(requester_team=selected_team, resource=pk)
                    .exclude(status__in=["REVOKED", "DENIED"])
                    .first()
                )

                if existing_request:
                    return Response(
                        {
                            "status": "Fail",
                            "message": "Your team already has an active access request for this data product.",
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )
            else:
                return Response(
                    {"status": "Bad Request", "message": "Specify a correct access_scope."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            access_request = self.save_access_request(
                data_product, purpose, selected_team, selected_team_name, current_user, access_scope
            )
            notification_metadata = build_access_request_notification_metadata(
                access_request,
                data_product.id,
            )
            # The owner's locale drives both the email and the in-app notification below.
            try:
                keycloak_admin = get_keycloak_admin()
                owner_keycloak_user = keycloak_admin.get_user(data_product.owner_id)
                owner_language = owner_keycloak_user.get("attributes", {}).get("locale", [ENGLISH])[0].upper()
            except Exception as e:
                logger.error("Error fetching the owner's language error_type=%s", type(e).__name__)
                owner_language = ENGLISH

            # SPEED-985: queued, not sent here
            trigger_access_request_email(
                partial(
                    self.send_access_request_email,
                    data_product,
                    data_product_owner,
                    current_user_profile,
                    requester_team_name=selected_team_name if access_scope == TEAM_SCOPE else "",
                    purpose=purpose,
                    language=owner_language,
                )
            )

            # Log access request submission event
            log_access_request_submitted(
                access_request_id=access_request.id,
                request=request,
                metadata={
                    "data_product_name": data_product_name,
                    "access_scope": access_scope,
                    "purpose": purpose,
                    "requester_team": selected_team_name if access_scope == TEAM_SCOPE else None,
                    "data_product_id": str(data_product.id),
                    "data_product_owner": _owner_text(data_product),
                },
            )

            # Send in-app notification to the data product owner
            if owner_language == FRENCH:
                notification_title = "Nouvelle demande d'accès"
                notification_message = f"L'utilisateur {current_user_profile['firstName']} a demandé l'accès à votre produit de données {data_product_name}."
            else:
                notification_title = "New Access Request"
                notification_message = f"User {current_user_profile['firstName']} has requested access to your data product {data_product_name}."

            try:
                self.notification_service.notify_user_sync(
                    user_id=data_product.owner_id,
                    message=notification_message,
                    title=notification_title,
                    notification_type="INFO",
                    metadata=notification_i18n(
                        "notifications.accessRequest.newTitle",
                        "notifications.accessRequest.newOwner",
                        metadata=notification_metadata,
                        user=current_user_profile["firstName"],
                        product=data_product_name,
                    ),
                )
                logger.info("Sent an in-app notification to the data product owner about a new access request")
            except Exception as e:
                logger.error(
                    "Failed to send an in-app notification to the data product owner error_type=%s",
                    type(e).__name__,
                )

            # Notify team admins of the data product's owning team
            if data_product.team:
                try:
                    team_admins = get_team_admins(data_product.team_id)
                    for admin in team_admins:
                        if admin["id"] == data_product.owner_id:
                            continue

                        # Get admin's language preference
                        try:
                            keycloak_admin = get_keycloak_admin()
                            admin_keycloak_user = keycloak_admin.get_user(admin["id"])
                            admin_language = admin_keycloak_user.get("attributes", {}).get("locale", ["EN"])[0].upper()
                        except Exception as e:
                            logger.error("Error fetching a team admin's language error_type=%s", type(e).__name__)
                            admin_language = "EN"

                        if admin_language == FRENCH:
                            team_title = "Nouvelle demande d'accès"
                            team_message = f"Une demande d'accès a été effectuée pour le produit de données {data_product_name} par {current_user_profile['firstName']}."
                        else:
                            team_title = "New Access Request"
                            team_message = f"An access request for data product {data_product_name} has been made by {current_user_profile['firstName']}."

                        # Send notification to team admin
                        try:
                            self.notification_service.notify_user_sync(
                                user_id=admin["id"],
                                message=team_message,
                                title=team_title,
                                notification_type="INFO",
                                metadata=notification_i18n(
                                    "notifications.accessRequest.newTitle",
                                    "notifications.accessRequest.newTeamAdmin",
                                    metadata=notification_metadata,
                                    user=current_user_profile["firstName"],
                                    product=data_product_name,
                                ),
                            )
                            logger.info("Notified a team admin about an access request")
                        except Exception as e:
                            logger.error("Failed to notify a team admin error_type=%s", type(e).__name__)
                except Exception as e:
                    logger.error("Error notifying the data product's team admins error_type=%s", type(e).__name__)

        except (ImproperlyConfigured, socket_error) as e:
            return Response(
                {"status": "Fail", "message": f"Email notification failed: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        return Response({"message": "Access request sent successfully"}, status=status.HTTP_200_OK)

    @swagger_auto_schema(
        operation_summary="Update access request status",
        tags=["Access Requests"],
        operation_description="Allows a data product owner to approve or deny an access request.",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["request_id", "request_decision"],
            properties={
                "request_id": openapi.Schema(type=openapi.TYPE_STRING, format="uuid"),
                "request_decision": openapi.Schema(type=openapi.TYPE_STRING, enum=["APPROVED", "DENIED"]),
                "user_language": openapi.Schema(type=openapi.TYPE_STRING, enum=["EN", "FR"]),
                "response_notes": openapi.Schema(
                    type=openapi.TYPE_STRING,
                    description="Note to the requester. Required (not blank) to deny, optional to approve.",
                ),
            },
        ),
        responses={
            200: "Request updated successfully",
            400: "Bad request, missing parameters or a denial without a reason",
            401: "Unauthorized to approve/deny this request",
            403: "Not allowed to decide this request",
            409: "Request already decided",
            500: "Granting access failed, request left pending",
        },
    )
    def patch(self, request):
        """endpoint for updating"""
        try:
            request_decision = str(request.data["request_decision"]).strip().upper()
            request_id = request.data["request_id"]
        except Exception:
            return JsonResponse({"message": "Missing params"}, status=400)

        # status is a choice field; only the two decisions may be written here (SPEED-1026)
        if request_decision not in (STATUS_APPROVED, STATUS_DENIED):
            return JsonResponse({"message": "request_decision must be APPROVED or DENIED"}, status=400)

        # The requester is told why they were refused, so a denial needs a reason.
        # The portal asks for one; the API has to as well (SPEED-1951). Approve stays optional.
        response_notes = request.data.get("response_notes")
        if response_notes is None:
            response_notes = ""
        if request_decision == STATUS_DENIED and (not isinstance(response_notes, str) or not response_notes.strip()):
            return JsonResponse({"message": "response_notes is required to deny a request"}, status=400)

        access_request = AccessRequest.objects.filter(id=request_id).first()
        if access_request is None:
            logger.warning(f"Access request not found with ID: {request_id}")
            return JsonResponse({"message": "No request with this id"}, status=400)

        if not user_has_dp_permission(request, access_request.resource, DataProductScope.OWN):
            return JsonResponse({"message": "Unauthorized"}, status=403)

        if access_request.status != STATUS_PENDING:
            logger.warning(f"Attempt to decide non-pending request {request_id} ({access_request.status})")
            return JsonResponse({"message": "Only pending requests can be approved or denied"}, status=409)

        language = request.data.get("user_language", "EN")

        # The resource name should be queried from that database
        keycloak_admin = get_keycloak_admin()
        resource_name = access_request.resource_name

        if request_decision == STATUS_APPROVED:
            # Grant first: the helpers return False instead of raising, and the status
            # must not say APPROVED while Keycloak never got the role (SPEED-1026).
            granted = False
            if access_request.access_scope.upper() == SINGLE_USER_SCOPE:
                granted = grant_consume_permission_to_user(access_request.requester, access_request.resource)
            elif access_request.access_scope.upper() == TEAM_SCOPE:
                granted = grant_consume_permission_to_team(access_request.requester_team, access_request.resource)
            if granted is not True:
                logger.error(f"Failed to grant consume role for request {request_id}, leaving it pending")
                return JsonResponse({"message": "Failed to grant access"}, status=500)
            logger.info(f"Assigned consumer role for request {request_id} ({access_request.access_scope.upper()})")

        access_request.status = request_decision
        access_request.response_notes = response_notes
        access_request.save()

        if request_decision == STATUS_APPROVED:
            _refresh_superset_roles_for(access_request)
            # Log access request approval event
            log_access_request_approved(
                access_request_id=access_request.id,
                request=request,
                metadata=access_request_event_metadata(access_request, resource_name),
            )
        else:
            # Only APPROVED and DENIED reach this point. A denial is a decision on the
            # request too, so the requester and the product's owner must be able to see it.
            log_access_request_denied(
                access_request_id=access_request.id,
                request=request,
                metadata=access_request_event_metadata(access_request, resource_name),
            )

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
                    resource_status = "approved" if request_decision.upper() == STATUS_APPROVED else "denied"
                elif language.upper() == FRENCH:
                    email_subject = "Mise à jour du statut de la demande d'accès"
                    if request_decision.upper() == STATUS_APPROVED:
                        resource_status = "acceptée"
                    elif request_decision.upper() == STATUS_DENIED:
                        resource_status = "refusée"

                user = keycloak_admin.get_user(access_request.requester)
                requester_email = user.get("email", "")
                requester_name = user.get("firstName", "")
                if not requester_email:
                    raise ValueError("Requester has no email address")

                brand = email_brand()
                approved = request_decision.upper() == STATUS_APPROVED
                frontend_url = os.getenv("KEYCLOAK_REDIRECT_URI", "")

                template_file_name = f"access_request_status_{language.upper()}.jinja.html"
                with open("email_templates/" + template_file_name) as f:
                    # autoescape: the resource name and the owner's notes are user supplied.
                    body = Template(f.read(), autoescape=True).render(
                        requester_name=requester_name,
                        resource_name=resource_name,
                        resource_status=resource_status,
                        approved=approved,
                        access_scope=_access_scope_label(access_request, language),
                        response_notes=access_request.response_notes,
                        decided_date=access_request.updated_at.strftime("%Y-%m-%d"),
                        org_name=_resolve_resource_org_name(keycloak_admin, access_request.resource_team),
                        # The requester's own list, where the decision shows whichever way it went.
                        requests_link=f"{frontend_url}/access-requests?tab=sent" if frontend_url else "",
                        brand=brand.context(),
                        # Approval keeps the brand accent; a denial takes the danger one, as revocation does.
                        accent_color=brand.colors["primary"] if approved else brand.colors["danger"],
                        current_year=datetime.now().year,
                    )

                msg = _branded_email(email_subject, body, requester_email, brand)

                # SPEED-985: queued, not sent here
                trigger_decision_email(partial(msg.send, fail_silently=False), "decision email", request_id)
                email_sent = True
            except Exception as error:
                logger.error(
                    "Failed to send the decision email for request %s error_type=%s",
                    request_id,
                    type(error).__name__,
                    extra={"request_id": request_id},
                )

            # Send in-app notification
            try:
                self.notification_service.notify_user_sync(
                    user_id=access_request.requester,
                    message=notification_message,
                    title=notification_title,
                    notification_type="INFO" if request_decision.upper() == STATUS_APPROVED else "WARNING",
                    metadata=notification_i18n(
                        "notifications.accessRequest.decisionTitle",
                        "notifications.accessRequest.approved"
                        if request_decision.upper() == STATUS_APPROVED
                        else "notifications.accessRequest.denied",
                        metadata=build_access_request_notification_metadata(access_request),
                        product=resource_name,
                    ),
                )
                logger.info("Sent the in-app decision notification for request %s", request_id)
            except Exception as error:
                logger.error(
                    "Failed to send the in-app decision notification for request %s error_type=%s",
                    request_id,
                    type(error).__name__,
                    extra={"request_id": request_id},
                )

            if not email_sent:
                logger.warning(f"Decision email could not be prepared for request {request_id}")

        except Exception as e:
            # A catch-all that swallows the failure and still answers success, so
            # the log line is the only record. safe_exception_frames gives the code
            # path without the exception text, source lines or locals (SPEED-662).
            frames = safe_exception_frames(e)
            logger.error(
                "Error preparing the decision notifications for request %s error_type=%s frames=%s",
                request_id,
                type(e).__name__,
                frames,
                extra={"request_id": request_id, "decision": request_decision},
            )

        return JsonResponse({"message": "request updated successfully"})

    def send_access_request_email(
        self,
        data_product,
        data_product_owner,
        requester_profile,
        requester_team_name="",
        purpose="",
        language=ENGLISH,
    ):
        """Notify the data product owner of a new access request with the branded email template."""
        language = language.upper() if language else ENGLISH
        if language not in (ENGLISH, FRENCH):
            language = ENGLISH

        owner_email = (data_product_owner or {}).get("email", "")
        if not owner_email:
            raise ValueError("Data product owner has no email address")

        subject = {
            ENGLISH: f"New access request for {data_product.name}",
            FRENCH: f"Nouvelle demande d'accès pour {data_product.name}",
        }[language]

        requester_profile = requester_profile or {}
        requester_name = (
            f"{requester_profile.get('firstName', '')} {requester_profile.get('lastName', '')}".strip()
            or requester_profile.get("username", "")
        )

        org_name, team_name = _resolve_group_org_and_team(data_product.team_id)

        frontend_url = os.getenv("KEYCLOAK_REDIRECT_URI", "")
        review_link = f"{frontend_url}/data-products/{data_product.id}?tab={GOVERNANCE_TAB_QUERY_VALUE}"

        brand = email_brand()
        template_file = os.path.join(_EMAIL_TEMPLATES_DIR, f"access_request_new_{language}.jinja.html")
        with open(template_file) as f:
            # autoescape: the purpose and the requester's profile fields are user supplied.
            body = Template(f.read(), autoescape=True).render(
                data_product_name=data_product.name,
                requester_name=requester_name,
                requester_email=requester_profile.get("email", ""),
                requester_team_name=requester_team_name,
                purpose=purpose,
                owner_email=owner_email,
                org_name=org_name,
                team_name=team_name,
                review_link=review_link,
                brand=brand.context(),
                # Team-owned data products get the darker brand shade, as in the invitation email.
                accent_color=brand.colors["primary_900"] if team_name else brand.colors["primary"],
                current_year=datetime.now().year,
            )

        _branded_email(subject, body, owner_email, brand).send(fail_silently=False)

    def save_access_request(self, data_product, purpose, selected_team, selected_team_name, current_user, access_scope):
        access_request = AccessRequest.objects.create(
            requester=str(current_user["id"]),
            resource=data_product.id,
            resource_team=str(data_product.team_id) if data_product.team_id else "",
            resource_type="DATA_PRODUCT",
            status="PENDING",
            resource_name=data_product.name,
            purpose=purpose,
            response_notes="",
            requester_team=selected_team or "",
            requester_team_name=selected_team_name or "",
            access_scope=access_scope,
        )
        return access_request


class UserAccessRequests(APIView):
    keycloak_scopes = {
        "GET": "data-product:read",
    }

    @swagger_auto_schema(
        operation_summary="List my access requests",
        tags=["Access Requests"],
        operation_description="Returns access requests submitted by the current user or their teams (if the user is a team admin).",
        responses={200: openapi.Response("List of access requests")},
    )
    def get(self, request, **kwargs):
        current_user = get_current_user(request)
        if current_user is None:
            return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)
        user_id = current_user["id"]
        result = []

        try:
            # Get requests where user is the direct requester
            user_requests = AccessRequest.objects.filter(requester=user_id).order_by("-created_at")
            # Get requests where user is a team admin requesting for their team
            team_requests = []
            if "team_admin" in current_user["roles"]:
                user_teams = current_user.get("teams", [])
                if user_teams:
                    team_requests = AccessRequest.objects.filter(requester_team__in=user_teams).order_by("-created_at")

            all_requests = list(user_requests) + list(team_requests)
            unique_requests = {req.id: req for req in all_requests}.values()
            data_products = DataProduct.objects.in_bulk({req.resource for req in unique_requests if req.resource})

            keycloak_admin = get_keycloak_admin()
            user_cache = {}

            for req in unique_requests:
                try:
                    if not req.resource:
                        continue

                    data_product = data_products.get(req.resource)
                    if data_product is None:
                        continue

                    requester_info = {"type": "user", "name": "Unknown", "username": "unknown"}

                    if req.access_scope == "SINGLE_USER":
                        try:
                            user = _get_cached_keycloak_value(
                                user_cache,
                                req.requester,
                                keycloak_admin.get_user,
                            )
                            requester_info = {
                                "type": "user",
                                "name": f"{user.get('firstName', '')} {user.get('lastName', '')}".strip()
                                or "Unknown User",
                                "username": user.get("username", "unknown"),
                            }
                        except Exception as e:
                            logger.error("Keycloak error while resolving a requester error_type=%s", type(e).__name__)
                    else:
                        requester_info = {
                            "type": "team",
                            "name": req.requester_team_name or "Unknown Team",
                            "id": req.requester_team,
                        }

                    owner_name = ""
                    try:
                        owner_user = _get_cached_keycloak_value(
                            user_cache,
                            data_product.owner_id,
                            keycloak_admin.get_user,
                        )
                        owner_name = f"{owner_user.get('firstName', '')} {owner_user.get('lastName', '')}".strip()
                    except Exception:
                        pass

                    result.append(
                        {
                            "id": str(req.id),
                            "resource": {
                                "id": str(req.resource),
                                "name": getattr(data_product, "name", "Unknown Resource"),
                                "type": req.resource_type,
                            },
                            "requester": requester_info,
                            "created_at": req.created_at.strftime("%Y-%m-%d") if req.created_at else None,
                            "status": req.status,
                            "purpose": req.purpose or "No purpose provided",
                            "access_scope": req.access_scope,
                            "can_cancel": req.status == "PENDING"
                            and (
                                str(req.requester) == str(user_id)
                                or (
                                    "team_admin" in current_user["roles"]
                                    and str(req.requester_team) in [str(team) for team in current_user["teams"]]
                                )
                            ),
                            "owner_name": owner_name,
                            "response_notes": req.response_notes or "",
                            "updated_at": req.updated_at.strftime("%Y-%m-%d")
                            if req.updated_at and req.status != "PENDING"
                            else None,
                        }
                    )

                except Exception as e:
                    logger.error("Error processing request %s error_type=%s", req.id, type(e).__name__)
                    continue

            return JsonResponse({"requests": result}, status=200)

        except Exception as e:
            logger.error("Error in get_my_requests error_type=%s", type(e).__name__)
            return JsonResponse(
                {"error": str(e), "message": "An error occurred while fetching your requests"}, status=500
            )


class AccessRequestsDataProducts(APIView):
    keycloak_scopes = {
        "GET": "data-product:read",
    }

    @swagger_auto_schema(
        operation_summary="List access requests for a data product",
        tags=["Access Requests"],
        operation_description=(
            "Returns all pending access requests for a given data product, "
            "if the current user is the owner of the data product."
        ),
        manual_parameters=[
            openapi.Parameter(
                name="dp_id",
                in_=openapi.IN_QUERY,
                type=openapi.TYPE_STRING,
                required=True,
                description="ID of the data product",
            )
        ],
        responses={
            200: openapi.Response(description="List of access requests"),
            400: openapi.Response(description="Missing or invalid data product ID"),
            401: openapi.Response(description="User is not the owner of the data product"),
        },
    )
    def get(self, request):
        current_user = get_current_user(request)
        if current_user is None:
            return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)
        current_user["id"]

        keycloak_admin = get_keycloak_admin()

        dp_id = request.query_params.get("dp_id")

        if not dp_id:
            return Response({"message": "Missing param: dp_id"}, status=status.HTTP_400_BAD_REQUEST)
        if not user_has_dp_permission(request, dp_id, DataProductScope.OWN):
            return Response(
                {"status": "Forbidden", "message": "You are not the owner of this data product."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if not DataProduct.objects.filter(id=dp_id).exists():
            return Response(
                {"status": "Fail", "message": "There is no Data Product with this id"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Only return requests with PENDING status
        access_requests = AccessRequest.objects.filter(resource=dp_id, status="PENDING").all()

        result = []
        for access_request in access_requests:
            try:
                user = keycloak_admin.get_user(access_request.requester)

                # Get user's team from Keycloak groups
                if access_request.access_scope == "SINGLE_USER":
                    user_groups = keycloak_admin.get_user_groups(user["id"])
                    user_team = user_groups[0]["name"] if user_groups else ""
                else:
                    user_team = access_request.requester_team_name or ""

                request_details = {
                    "id": str(access_request.id),
                    "user": {
                        "username": user.get("username"),
                        "first_name": user.get("firstName", ""),
                        "last_name": user.get("lastName", ""),
                        "team": user_team,
                    },
                    "purpose": access_request.purpose,
                    "visibility": access_request.access_scope,
                    "scope": access_request.access_scope,
                    "created_at": access_request.created_at.strftime("%Y-%m-%d") if access_request.created_at else None,
                }
                result.append(request_details)
            except KeycloakError:
                continue
        return JsonResponse({"access_requests": result}, safe=False)


class AccessRequestHistory(APIView):
    keycloak_scopes = {
        "GET": "data-product:read",
    }

    def __init__(self, **kwargs):
        super().__init__(**kwargs)

    @swagger_auto_schema(
        operation_summary="Get access request history for a data product",
        tags=["Access Requests"],
        operation_description=(
            "Returns all historical (non-pending) access requests related to the given data product, "
            "including approved, denied, and revoked ones. Only accessible by data product owners."
        ),
        responses={
            200: openapi.Response("List of historical access requests"),
            401: openapi.Response("Unauthorized access to this data product"),
        },
    )
    def get(self, request, dp_id):
        """Get all access requests history for a data product"""
        get_current_user(request)
        if not user_has_dp_permission(request, dp_id, DataProductScope.OWN):
            return JsonResponse({"message": "Unauthorized"}, status=403)

        # Only get non-pending requests
        access_requests = AccessRequest.objects.filter(
            resource=dp_id, status__in=["APPROVED", "DENIED", "REVOKED"]
        ).order_by("-created_at")

        keycloak_admin = get_keycloak_admin()
        result = []
        for access_request in access_requests:
            try:
                user = keycloak_admin.get_user(access_request.requester)
                request_details = {
                    "id": str(access_request.id),
                    "requester_name": f"{user.get('firstName', '')} {user.get('lastName', '')}"
                    if access_request.access_scope == "SINGLE_USER"
                    else access_request.requester_team_name,
                    "requester_type": "User" if access_request.access_scope == "SINGLE_USER" else "Team",
                    "purpose": access_request.purpose,
                    "status": access_request.status,
                    "created_at": access_request.created_at.strftime("%Y-%m-%d") if access_request.created_at else None,
                    "access_scope": access_request.access_scope,
                }
                result.append(request_details)
            except KeycloakError:
                continue

        return JsonResponse({"history": result}, safe=False)


class CancelAccessRequest(APIView):
    """DELETE only — cancel a pending access request"""

    keycloak_scopes = {
        "DELETE": "data-product:read",
    }

    @swagger_auto_schema(
        operation_summary="Cancel an access request",
        tags=["Access Requests"],
        manual_parameters=[openapi.Parameter("request_id", openapi.IN_PATH, type=openapi.TYPE_STRING, required=True)],
        responses={200: "Canceled", 403: "Forbidden", 404: "Not found"},
    )
    def delete(self, request, request_id):
        current_user = get_current_user(request)
        if current_user is None:
            return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)
        user_id = current_user["id"]

        try:
            request_uuid = UUID(str(request_id))
        except ValueError:
            return JsonResponse({"message": "Invalid request ID format"}, status=400)

        try:
            access_request = AccessRequest.objects.get(id=request_uuid)
        except AccessRequest.DoesNotExist:
            return JsonResponse({"message": "Request not found"}, status=404)

        can_cancel = access_request.status == "PENDING" and (
            str(access_request.requester) == str(user_id)
            or (
                "team_admin" in current_user.get("roles", [])
                and str(access_request.requester_team) in [str(team) for team in current_user.get("teams", [])]
            )
        )

        if not can_cancel:
            return JsonResponse({"message": "You cannot cancel this request"}, status=403)

        access_request.delete()
        return JsonResponse({"message": "Request canceled successfully"}, status=200)


class RevokeAccess(APIView):
    """PATCH only — revoke an approved access request"""

    keycloak_scopes = {
        "PATCH": "data-product:read",
    }

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.notification_service = NotificationService()

    @swagger_auto_schema(
        operation_summary="Revoke access for a data product",
        tags=["Access Requests"],
        responses={200: "Revoked", 400: "Not approved", 403: "Unauthorized", 404: "Not found"},
    )
    def patch(self, request, dp_id, request_id):
        """Revoke access for a data product"""
        if not user_has_dp_permission(request, dp_id, DataProductScope.OWN):
            return JsonResponse({"message": "Unauthorized"}, status=403)

        access_request = AccessRequest.objects.filter(id=request_id, resource=dp_id).first()
        if not access_request:
            logger.warning(f"Access request not found with ID: {request_id}")
            return JsonResponse({"message": "Request not found"}, status=404)

        if access_request.status != "APPROVED":
            logger.warning(f"Attempt to revoke non-approved request {request_id}")
            return JsonResponse({"message": "Only approved requests can be revoked"}, status=400)

        if access_request.access_scope == "SINGLE_USER":
            result = revoke_consume_permission_from_user(access_request.requester, dp_id)
        else:
            result = revoke_consume_permission_from_team(access_request.requester_team, dp_id)

        if result is not True:
            logger.error(
                "Failed to revoke the role for request %s scope=%s",
                request_id,
                access_request.access_scope,
            )
            return JsonResponse({"message": "Failed to revoke access"}, status=500)

        access_request.status = "REVOKED"
        access_request.save()
        logger.info(f"Successfully revoked access for request {request_id}")
        _refresh_superset_roles_for(access_request)

        log_access_request_revoked(
            access_request_id=access_request.id,
            request=request,
            metadata=access_request_event_metadata(access_request, access_request.resource_name),
        )

        language = request.data.get("user_language", "EN")
        resource_name = access_request.resource_name

        try:
            if language.upper() == ENGLISH:
                notification_title = "Access revoked"
                notification_message = f"Your access to {resource_name} has been revoked"
            elif language.upper() == FRENCH:
                notification_title = "Accès révoqué"
                notification_message = f"Votre accès à {resource_name} a été révoqué"

            email_sent = False
            try:
                if language.upper() == ENGLISH:
                    email_subject = "Access revoked notification"
                    resource_status = "revoked"
                elif language.upper() == FRENCH:
                    email_subject = "Notification d'accès révoqué"
                    resource_status = "révoqué"

                keycloak_admin = get_keycloak_admin()
                user = keycloak_admin.get_user(access_request.requester)
                requester_email = user.get("email", "")
                requester_name = user.get("firstName", "")
                if not requester_email:
                    raise ValueError("Requester has no email address")

                brand = email_brand()

                template_file_name = f"access_revoked_{language.upper()}.jinja.html"
                with open("email_templates/" + template_file_name) as f:
                    # autoescape: the resource name is user supplied.
                    body = Template(f.read(), autoescape=True).render(
                        requester_name=requester_name,
                        resource_name=resource_name,
                        resource_status=resource_status,
                        access_scope=_access_scope_label(access_request, language),
                        revoked_date=access_request.updated_at.strftime("%Y-%m-%d"),
                        org_name=_resolve_resource_org_name(keycloak_admin, access_request.resource_team),
                        frontend_url=os.getenv("KEYCLOAK_REDIRECT_URI", ""),
                        brand=brand.context(),
                        # Revocation swaps the invitation email's brand accent for the danger one.
                        accent_color=brand.colors["danger"],
                    )

                msg = _branded_email(email_subject, body, requester_email, brand)

                # SPEED-985: queued, not sent here, as on the decision path.
                trigger_decision_email(partial(msg.send, fail_silently=False), "revocation email", request_id)
                email_sent = True
            except Exception as error:
                logger.error(
                    "Failed to send the revocation email for request %s error_type=%s",
                    request_id,
                    type(error).__name__,
                    extra={"request_id": request_id},
                )

            try:
                self.notification_service.notify_user_sync(
                    user_id=access_request.requester,
                    message=notification_message,
                    title=notification_title,
                    notification_type="WARNING",
                    metadata=notification_i18n(
                        "notifications.accessRequest.revokedTitle",
                        "notifications.accessRequest.revoked",
                        metadata=build_access_request_list_notification_metadata(access_request),
                        product=resource_name,
                    ),
                )
                logger.info(f"Successfully sent in-app revocation notification for request {request_id}")
            except Exception as error:
                logger.error(
                    "Failed to send the in-app revocation notification for request %s error_type=%s",
                    request_id,
                    type(error).__name__,
                    extra={"request_id": request_id},
                )

            if not email_sent:
                logger.warning(f"Revocation email could not be prepared for request {request_id}")

        except Exception as e:
            # Same catch-all shape as the decision path above: swallowed, so the
            # frames are the only thing left to diagnose it with.
            frames = safe_exception_frames(e)
            logger.error(
                "Error preparing the revocation notifications for request %s error_type=%s frames=%s",
                request_id,
                type(e).__name__,
                frames,
                extra={"request_id": request_id},
            )

        return JsonResponse({"message": "Access revoked successfully"})

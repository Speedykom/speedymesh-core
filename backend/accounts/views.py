import logging
import os
import re
import smtplib
from datetime import datetime, timezone
from email.mime.image import MIMEImage
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

from django.conf import settings
from django.core.cache import cache
from django.http import (
    HttpResponse,
    HttpResponseBadRequest,
    HttpResponseNotFound,
    HttpResponseServerError,
    StreamingHttpResponse,
)
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from jinja2 import Template
from rest_framework import status
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from core.request_id import safe_exception_frames
from utils.audit_logger import audit_logger
from utils.clamav import ClamAVScanError, scan_file_for_viruses, virus_scan_unavailable_response
from utils.decorators import object_access_required
from utils.generators import get_random_secret
from utils.keycloak_auth import (
    get_current_user,
    get_current_user_id,
    get_keycloak_admin,
    is_user_active_admin,
)
from utils.minio import client
from utils.upload_limits import file_too_large_response, uploaded_file_is_too_large

from .models import *
from .serializers import *

logger = logging.getLogger(__name__)


def _log_safe(value):
    """Caller-influenced values are logged only in the log-safe alphabet, capped."""
    return re.sub(r"[^A-Za-z0-9._-]", "_", str(value))[:64]


def homepage():
    return HttpResponse('<h2 style="text-align:center">Welcome to SpeedyMesh API Page</h2>')


def has_admin_role(request):
    """
    Check if the current user has admin rights
    """
    try:
        keycloak_admin = get_keycloak_admin()
        user_id = get_current_user_id(request)
        client_id = keycloak_admin.get_client_id(settings.KEYCLOAK_CONFIG["KEYCLOAK_CLIENT_ID"])
        client_roles = keycloak_admin.get_client_roles_of_user(user_id=user_id, client_id=client_id)
        realm_roles = keycloak_admin.get_realm_roles_of_user(user_id=user_id)
        all_roles = client_roles + realm_roles
        admin_roles = ["Administrator"]
        has_role = any(role["name"] in admin_roles for role in all_roles)
        return has_role
    except Exception:
        return False


# The administrative roles this realm actually defines. Deliberately not
# has_admin_role(): that helper looks for a client role named "Administrator",
# which does not exist in the realm at all, so it can only ever return False.
# Using it here would have denied every administrator.
ACCOUNT_ADMIN_ROLES = frozenset({"super_admin", "organization_admin", "team_admin"})


def may_read_account(request, **kwargs):
    """Reading an account is self service, unless the caller administers.

    The declared ``user:read`` scope is a self-service scope: it says the
    caller may look at an account, not at *which* account. Without this check
    the route id decides, so any authenticated user could read any other
    user's profile and role assignments.

    Administrators keep access, because member management legitimately needs
    it. Restricting the administrative case to the actor's own tenant is the
    subject of SPEED-814 and is not settled here, so this deliberately does
    not narrow it further and only closes the "any user reads any user" hole.
    """
    target_id = kwargs.get("id")
    if not target_id:
        return False
    if get_current_user_id(request) == target_id:
        return True

    current_user = get_current_user(request) or {}
    return bool(ACCOUNT_ADMIN_ROLES.intersection(current_user.get("roles") or []))


def _organization_scopes(user_id):
    """The organizations a user belongs to, taken from their group paths.

    Both the direct case (/Organisation) and the nested-only case
    (/Organisation/Team) count. Provisioning adds people straight to a team
    without necessarily adding the parent organization, so keying on top-level
    membership alone would lock out real administrators. The first path
    segment identifies the organization either way, and anything that is not a
    string path is ignored rather than trusted.
    """
    groups = get_keycloak_admin().get_user_groups(user_id) or []
    scopes = set()
    for group in groups:
        path = group.get("path") if isinstance(group, dict) else None
        if not isinstance(path, str):
            continue
        segments = [segment for segment in path.split("/") if segment]
        if segments:
            scopes.add(segments[0])
    return scopes


def _shares_an_organization(caller_id, target_id):
    """SPEED-814: an administrator may only act inside their own organization.

    Both sides are resolved through the same helper, deliberately. Reading the
    caller's organizations off the request user does not work: CurrentUserMiddleware
    publishes organization_names and nothing else, so any "organizations" field is
    absent on every real request. Depending on it denied every delegated
    administrator in production.

    Fails closed. An unresolvable scope on either side, or a directory failure,
    denies rather than falling back to the role check alone, because that check
    only asks what the target is, never whose user they are.
    """
    try:
        caller_scopes = _organization_scopes(caller_id)
        target_scopes = _organization_scopes(target_id)
    except Exception as error:
        # The denial is silent to the caller, so this line is the only record.
        # Frames give the code path; the exception text and locals stay out.
        frames = safe_exception_frames(error)
        logger.error(
            "may_change_account_state: could not resolve organizations for caller %s or target %s; "
            "denying error_type=%s frames=%s",
            caller_id,
            target_id,
            type(error).__name__,
            frames,
        )
        return False

    if not caller_scopes or not target_scopes:
        logger.warning(
            "may_change_account_state: unresolved organization scope (caller=%s, target=%s); denying",
            bool(caller_scopes),
            bool(target_scopes),
        )
        return False

    return bool(caller_scopes & target_scopes)


def may_change_account_state(request, **kwargs):
    """Changing an account's own data, enabled state, or existence is self
    service; changing another account additionally requires the caller to
    outrank the target.

    An earlier version of this check mirrored may_read_account (self, or any
    of ACCOUNT_ADMIN_ROLES). That is safe for *reading*, but every one of
    PUT's enabled branch, and DELETE's disable/soft-delete/permanent-delete
    (all four route through UserDetailView, dispatched by HTTP method, not
    URL) actually *changes* the account - and team_admin/organization_admin
    are themselves members of ACCOUNT_ADMIN_ROLES, so that check let any
    admin act on any other admin, including super_admin. Confirmed live: a
    team_admin token both disabled super_admin via PUT {"enabled": false}
    and via DELETE .../disable, with zero relationship between the two.

    super_admin may act on anyone. organization_admin/team_admin may act on
    non-admin accounts only - never on another admin - and, since SPEED-814,
    only on a target inside one of the caller's own organizations. Without
    that second half an organization_admin in one tenant could still disable
    or delete a plain user in another, because the admin check only asks what
    the target is, never whose user they are.
    """
    target_id = kwargs.get("id")
    if not target_id:
        return False
    if get_current_user_id(request) == target_id:
        return True

    current_user = get_current_user(request) or {}
    caller_roles = set(current_user.get("roles") or [])
    if "super_admin" in caller_roles:
        return True
    if not ACCOUNT_ADMIN_ROLES.intersection(caller_roles):
        return False

    try:
        keycloak_admin = get_keycloak_admin()
        target_roles = {role["name"] for role in (keycloak_admin.get_realm_roles_of_user(target_id) or [])}
    except Exception as error:
        frames = safe_exception_frames(error)
        logger.error(
            "may_change_account_state: could not resolve target roles for %s; denying error_type=%s frames=%s",
            target_id,
            type(error).__name__,
            frames,
        )
        return False
    if ACCOUNT_ADMIN_ROLES.intersection(target_roles):
        return False

    return _shares_an_organization(get_current_user_id(request), target_id)


def may_write_own_avatar(request, **kwargs):
    """Only the account holder may replace their own avatar.

    The upload overwrites ``avatars/{id}/avatar`` with the route supplied id,
    so without this the route decides whose picture is replaced. This mirrors
    the self-only rule the profile update path already applies, and there is
    no flow where somebody else uploads a picture for a user.
    """
    target_id = kwargs.get("id")
    if not target_id:
        return False
    return get_current_user_id(request) == target_id


class UserListView(APIView):
    """
    View class for listing all, and creating a new user
    """

    keycloak_scopes = {"GET": "user:read", "POST": "users:add"}

    @swagger_auto_schema(
        operation_summary="List all users",
        operation_description="Returns all users from Keycloak. Requires admin role.",
        tags=["Users"],
        responses={
            200: openapi.Response(description="List of users"),
            403: "Forbidden — admin role required",
        },
    )
    def get(self, request, *args, **kwargs):
        """
        Endpoint for listing all users
        """
        if not has_admin_role(request):
            return Response(
                {"errorMessage": "You do not have permission to view this resource."}, status=status.HTTP_403_FORBIDDEN
            )

        try:
            keycloak_admin = get_keycloak_admin()
            users = keycloak_admin.get_users({})
            return Response(users, status=status.HTTP_200_OK)
        except Exception:
            return Response({"errorMessage": "Unable to retrieve users."}, status=status.HTTP_400_BAD_REQUEST)

    def send_welcome_email(self, user, current_language):
        try:
            subject = {
                "EN": "Action Required - New account in Speedymesh",
                "FR": "Action requise - Nouveau compte dans Speedymesh",
            }.get(current_language.upper(), "Action Required - New account in Speedymesh")

            template_file_name = f"new_account_{current_language.upper()}.jinja.html"
            frontend_url = os.getenv("KEYCLOAK_REDIRECT_URI")

            # The logo is sent as an inline CID attachment (see below) rather than a
            # base64 data URI, because Gmail and most webmail clients refuse to render
            # data: image URIs in email.
            logo_bytes = b""
            logo_cid = "speedymesh_logo"
            logo_path = "email_templates/logo.png"
            if os.path.exists(logo_path):
                with open(logo_path, "rb") as lf:
                    logo_bytes = lf.read()

            with open("email_templates/" + template_file_name) as f:
                body = Template(f.read()).render(
                    name=user["firstName"],
                    username=user["username"],
                    password=user["password"],
                    email=user["email"],
                    frontend_url=frontend_url,
                    logo_src=f"cid:{logo_cid}" if logo_bytes else "",
                    accent_color="#3a7a72",
                )

            sender = os.getenv("MAIL_USER")
            recipients = [user["email"]]
            password = os.getenv("MAIL_PASSWORD")

            if logo_bytes:
                # Embed the logo as a related inline part so `cid:` resolves in the client.
                msg = MIMEMultipart("related")
                msg.attach(MIMEText(body, "html"))
                img = MIMEImage(logo_bytes, "png")
                img.add_header("Content-ID", f"<{logo_cid}>")
                img.add_header("Content-Disposition", "inline", filename="logo.png")
                msg.attach(img)
            else:
                msg = MIMEText(body, "html")

            msg["Subject"] = subject
            msg["From"] = sender
            msg["To"] = ", ".join(recipients)

            with smtplib.SMTP_SSL("smtp.gmail.com", 465) as smtp_server:
                smtp_server.login(sender, password)
                smtp_server.sendmail(sender, recipients, msg.as_string())
            return True
        except Exception as error:
            logger.error("Failed to send welcome email error_type=%s", type(error).__name__)
            return False

    @swagger_auto_schema(
        operation_summary="Create a new user",
        operation_description="Creates a new user account in Keycloak.",
        tags=["Users"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            properties={
                "firstName": openapi.Schema(type=openapi.TYPE_STRING),
                "lastName": openapi.Schema(type=openapi.TYPE_STRING),
                "username": openapi.Schema(type=openapi.TYPE_STRING),
                "email": openapi.Schema(type=openapi.TYPE_STRING),
                "enabled": openapi.Schema(type=openapi.TYPE_BOOLEAN),
                "emailVerified": openapi.Schema(type=openapi.TYPE_BOOLEAN),
                "currentLanguage": openapi.Schema(type=openapi.TYPE_STRING),
                "code": openapi.Schema(type=openapi.TYPE_STRING),
                "phone": openapi.Schema(type=openapi.TYPE_STRING),
                "gender": openapi.Schema(type=openapi.TYPE_STRING),
                "country": openapi.Schema(type=openapi.TYPE_STRING),
                "role": openapi.Schema(
                    type=openapi.TYPE_OBJECT,
                    properties={
                        "id": openapi.Schema(type=openapi.TYPE_STRING),
                        "name": openapi.Schema(type=openapi.TYPE_STRING),
                    },
                ),
            },
        ),
        responses={201: "User created", 400: "Missing required fields"},
    )
    def post(self, request, *args, **kwargs):
        """
        Endpoint for creating a new user
        """
        try:
            generate_password = get_random_secret(10)
            current_language = request.data.get("currentLanguage", "EN")
            required_fields = ["firstName", "lastName", "username", "email"]
            for field in required_fields:
                if not request.data["body"].get(field):
                    return Response({"error": f"missing required field: {field}"}, status=status.HTTP_400_BAD_REQUEST)

            form_data = {
                "firstName": request.data["body"].get("firstName"),
                "lastName": request.data["body"].get("lastName"),
                "username": request.data["body"].get("username"),
                "email": request.data["body"].get("email"),
                "enabled": request.data["body"].get("enabled", True),
                "emailVerified": request.data["body"].get("emailVerified", False),
                "attributes": {
                    "code": request.data["body"].get("code", ""),
                    "phone": request.data["body"].get("phone"),
                    "gender": request.data["body"].get("gender", ""),
                    "country": request.data["body"].get("country"),
                },
                "credentials": [{"type": "password", "value": generate_password, "temporary": True}],
            }

            keycloak_admin = get_keycloak_admin()

            try:
                keycloak_admin.create_user(form_data)
            except Exception as e:
                error_msg = str(e).lower()
                if "username already exists" in error_msg:
                    return Response({"error": "username duplicate ..."}, status=status.HTTP_409_CONFLICT)
                if "email already exists" in error_msg:
                    return Response({"error": "email duplicate .."}, status=status.HTTP_409_CONFLICT)
                raise

            user_id = keycloak_admin.get_user_id(form_data["username"])
            role = request.data.get("role")

            if role:
                try:
                    keycloak_admin.assign_realm_roles(user_id=user_id, roles=[role])
                except Exception as error:
                    logger.error("Failed to assign role user_id=%s error_type=%s", user_id, type(error).__name__)

            user = {
                "id": user_id,
                "firstName": form_data["firstName"],
                "lastName": form_data["lastName"],
                "username": form_data["username"],
                "email": form_data["email"],
                "enabled": form_data["enabled"],
                "emailVerified": form_data["emailVerified"],
                "role": role,
                "password": generate_password,
            }

            audit_logger.log_event(
                event_type="USER_INVITED",
                resource_type="user",
                resource_id=user_id,
                request=request,
                metadata={"email": form_data["email"], "username": form_data["username"]},
            )

            email_sent = self.send_welcome_email(user, current_language)

            response_message = "user created successfully"
            if not email_sent:
                response_message += "but welcome email could not be sent"

            return Response({"message": response_message, "user": user}, status=status.HTTP_201_CREATED)

        except Exception as e:
            logger.error("Failed to create user error_type=%s", type(e).__name__)
            return Response(
                {"error": "user creation failure", "details": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class UserDetailView(APIView):
    """
    View class for listing, updating and deleting a single user
    """

    keycloak_scopes = {"GET": "user:read", "PUT": "user:update", "DELETE": "users:delete"}

    @swagger_auto_schema(
        operation_summary="Get a user",
        operation_description="Returns details and roles for a specific Keycloak user by ID.",
        tags=["Users"],
        responses={
            200: openapi.Response(description="User details"),
            500: "Unable to retrieve user",
        },
    )
    @object_access_required(may_read_account)
    def get(self, request, **kwargs):
        """
        Endpoint for getting information about a user
        """
        try:
            keycloak_admin = get_keycloak_admin()
            user = keycloak_admin.get_user(kwargs["id"])
            client_id = keycloak_admin.get_client_id(settings.KEYCLOAK_CONFIG["KEYCLOAK_CLIENT_ID"])
            roles = keycloak_admin.get_client_roles_of_user(user_id=kwargs["id"], client_id=client_id)
            user["roles"] = roles
            return Response(user, status=status.HTTP_200_OK)
        except Exception:
            return Response(
                {"errorMessage": "Unable to retrieve the user"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @swagger_auto_schema(
        operation_summary="Update a user",
        operation_description="Updates user details or enables a user. If `enabled` is provided, only the enabled state is toggled.",
        tags=["Users"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            properties={
                "firstName": openapi.Schema(type=openapi.TYPE_STRING),
                "lastName": openapi.Schema(type=openapi.TYPE_STRING),
                "email": openapi.Schema(type=openapi.TYPE_STRING),
                "enabled": openapi.Schema(type=openapi.TYPE_BOOLEAN),
                "code": openapi.Schema(type=openapi.TYPE_STRING),
                "phone": openapi.Schema(type=openapi.TYPE_STRING),
                "gender": openapi.Schema(type=openapi.TYPE_STRING),
                "country": openapi.Schema(type=openapi.TYPE_STRING),
            },
        ),
        responses={200: "User updated", 403: "Permission denied"},
    )
    @object_access_required(may_change_account_state)
    def put(self, request, *args, **kwargs):
        """
        Endpoint for updating a user
        """
        user_data = request.data
        current_user_id = get_current_user_id(request)
        user_id = kwargs["id"]

        try:
            keycloak_admin = get_keycloak_admin()

            # Admin specific actions
            # Check if 'enabled' is in request data to determine enabling user
            if "enabled" in user_data:
                user = keycloak_admin.get_user(user_id)
                user["enabled"] = user_data["enabled"]
                keycloak_admin.update_user(user_id, user)
                return Response({"message": "User enabled successfully"}, status=status.HTTP_200_OK)

            # Normal user actions, update user details
            if current_user_id == user_id:
                keycloak_admin.update_user(user_id, user_data)
                return Response({"message": "User updated successfully"}, status=status.HTTP_200_OK)
            else:
                return Response(
                    {"errorMessage": "You do not have permission to update this user."},
                    status=status.HTTP_403_FORBIDDEN,
                )
        except Exception as err:
            return Response(
                {"errorMessage": "Unable to update the user. Error: {}".format(str(err))},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @swagger_auto_schema(
        operation_summary="Archive, disable, or permanently delete a user",
        operation_description="Routes to soft-delete (archive), disable, or permanent delete based on the URL suffix (`/delete-permanently` or `/disable`).",
        tags=["Users"],
        responses={
            200: "Operation successful",
            400: "User is an active admin and cannot be deleted",
            500: "Internal server error",
        },
    )
    @object_access_required(may_change_account_state)
    def delete(self, request, **kwargs):
        """
        Handle both soft delete and permanent delete based on URL
        """
        if request.path.endswith("/delete-permanently"):
            return self.delete_permanently(request, **kwargs)
        elif request.path.endswith("/disable"):
            return self.disable_user(request, **kwargs)
        elif request.path.endswith("/enable"):
            return self.enable_user(request, **kwargs)
        else:
            return self.soft_delete(request, **kwargs)

    def soft_delete(self, request, **kwargs):
        """
        Endpoint for archiving a user (soft delete)
        """
        try:
            user_id = kwargs["id"]

            # Check if user is currently an active admin
            if is_user_active_admin(user_id):
                return Response(
                    {
                        "errorMessage": "This user cannot be deleted because they are currently assigned as a Team or Organization Admin. Please unassign and replace them before proceeding."
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            keycloak_admin = get_keycloak_admin()
            user_data = {"attributes": {"status": "Archived"}, "enabled": False}
            keycloak_admin.update_user(user_id, user_data)
            audit_logger.log_user_deleted(
                target_user_id=user_id,
                request=request,
                metadata={"target_user_id": user_id, "action": "soft_delete"},
            )
            return Response({"message": "User archived successfully"}, status=status.HTTP_200_OK)
        except Exception:
            return Response(
                {"errorMessage": "Unable to archive the user"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    def disable_user(self, request, **kwargs):
        """
        Endpoint for disabling a user
        """
        try:
            user_id = kwargs["id"]

            # Check if user is currently an active admin
            if is_user_active_admin(user_id):
                return Response(
                    {
                        "errorMessage": "This user cannot be disabled because they are currently assigned as a Team or Organization Admin. Please unassign and replace them before proceeding."
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            keycloak_admin = get_keycloak_admin()
            keycloak_admin.update_user(user_id, {"enabled": False})
            audit_logger.log_event(
                event_type="USER_DEACTIVATED",
                resource_type="user",
                resource_id=user_id,
                request=request,
                metadata={"target_user_id": str(user_id)},
            )
            return Response({"message": "User disabled successfully"}, status=status.HTTP_200_OK)
        except Exception as err:
            return Response(
                {"errorMessage": "Unable to disable the user. Error: {}".format(str(err))},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @swagger_auto_schema(
        operation_summary="Enable a user",
        operation_description="Re-enables a previously disabled Keycloak user.",
        tags=["Users"],
        responses={
            200: "User enabled successfully",
            500: "Unable to enable user",
        },
    )
    def enable_user(self, request, **kwargs):
        try:
            user_id = kwargs["id"]
            keycloak_admin = get_keycloak_admin()
            keycloak_admin.update_user(user_id, {"enabled": True})
            audit_logger.log_event(
                event_type="USER_REACTIVATED",
                resource_type="user",
                resource_id=user_id,
                request=request,
                metadata={"target_user_id": str(user_id)},
            )
            return Response({"message": "User enabled successfully"}, status=status.HTTP_200_OK)
        except Exception as err:
            return Response(
                {"errorMessage": "Unable to enable the user. Error: {}".format(str(err))},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    def delete_permanently(self, request, **kwargs):
        """
        Endpoint for permanently deleting a user
        """
        try:
            user_id = kwargs["id"]

            # Check if user is currently an active admin
            if is_user_active_admin(user_id):
                return Response(
                    {
                        "errorMessage": "This user cannot be deleted because they are currently assigned as a Team or Organization Admin. Please unassign and replace them before proceeding."
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            keycloak_admin = get_keycloak_admin()

            keycloak_admin.delete_user(user_id)
            audit_logger.log_user_deleted(
                target_user_id=user_id,
                request=request,
                metadata={"target_user_id": user_id, "action": "permanent_delete"},
            )
            return Response({"message": "User permanently deleted successfully"}, status=status.HTTP_200_OK)
        except Exception as err:
            return Response(
                {"errorMessage": "Unable to permanently delete the user. Error: {}".format(str(err))},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class UserRolesView(APIView):
    """
    API view to assign roles to users
    """

    keycloak_scopes = {"GET": "user:read", "PUT": "user:update"}

    roleObject = {"id": str, "name": str}

    @swagger_auto_schema(
        operation_summary="Update user client roles",
        operation_description="Assigns Keycloak client roles to a specific user.",
        tags=["Users"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            properties={"roles": openapi.Schema(type=openapi.TYPE_ARRAY, items=openapi.Items(openapi.TYPE_OBJECT))},
        ),
        responses={200: "Roles assigned", 500: "Assignment failed"},
    )
    def put(self, request, **kwargs):
        """
        Endpoint for updating the role of a user.

        SPEED-645 (CWE-862): this previously required only the self-service
        `user:update` scope and forwarded caller-supplied role representations
        straight to the privileged Keycloak admin client, so any user could
        grant themselves privileged roles. It now:
          - requires admin authority (server-side, not just the scope),
          - refuses self-assignment,
          - resolves every requested role canonically by name from Keycloak
            (caller-supplied ids/representations are never trusted),
          - audit-logs actor, target, roles and the decision outcome.
        """
        target_id = kwargs["id"]
        actor_id = get_current_user_id(request)

        if not has_admin_role(request):
            logger.warning("role-assign DENIED: actor=%s target=%s reason=not_admin", actor_id, target_id)
            return Response(
                {"errorMessage": "Admin privileges are required to assign roles"}, status=status.HTTP_403_FORBIDDEN
            )

        if actor_id and actor_id == target_id:
            logger.warning("role-assign DENIED: actor=%s reason=self_target", actor_id)
            return Response({"errorMessage": "You cannot change your own roles"}, status=status.HTTP_403_FORBIDDEN)

        requested = request.data.get("roles", [])
        if not isinstance(requested, list) or not requested:
            return Response({"errorMessage": "roles must be a non-empty list"}, status=status.HTTP_400_BAD_REQUEST)

        try:
            keycloak_admin = get_keycloak_admin()
            client_id = keycloak_admin.get_client_id(settings.KEYCLOAK_CONFIG["KEYCLOAK_CLIENT_ID"])

            # Resolve each requested role canonically by name; reject anything
            # that is not a real client role. Never trust caller ids/reps.
            canonical = []
            for r in requested:
                name = r.get("name") if isinstance(r, dict) else None
                if not name:
                    return Response({"errorMessage": "each role must have a name"}, status=status.HTTP_400_BAD_REQUEST)
                try:
                    canonical.append(keycloak_admin.get_client_role(client_id=client_id, role_name=name))
                except Exception:
                    safe_role = _log_safe(name)
                    logger.warning(
                        "role-assign DENIED: actor=%s target=%s reason=unknown_role role=%s",
                        actor_id,
                        target_id,
                        safe_role,
                    )
                    return Response({"errorMessage": f"Unknown role: {name}"}, status=status.HTTP_400_BAD_REQUEST)

            keycloak_admin.assign_client_role(client_id=client_id, user_id=target_id, roles=canonical)
            logger.info(
                "role-assign GRANTED: actor=%s target=%s roles=%s",
                actor_id,
                target_id,
                [r.get("name") for r in canonical],
            )
            return Response({"message": "Roles has been assigned successfully"}, status=status.HTTP_200_OK)
        except Exception as error:
            logger.error(
                "role-assign FAILED: actor=%s target=%s error_type=%s",
                actor_id,
                target_id,
                type(error).__name__,
            )
            return Response(
                {"errorMessage": "Unable to assign roles to the user"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @swagger_auto_schema(
        operation_summary="Get user roles",
        operation_description="Returns the Keycloak client roles assigned to a specific user.",
        tags=["Users"],
        responses={
            200: openapi.Response(description="List of roles"),
            500: "Unable to retrieve roles",
        },
    )
    def get(self, request, **kwargs):
        """
        Endpoint for listing the roles of a user
        """
        try:
            keycloak_admin = get_keycloak_admin()
            client_id = keycloak_admin.get_client_id(settings.KEYCLOAK_CONFIG["KEYCLOAK_CLIENT_ID"])
            roles = keycloak_admin.get_client_roles_of_user(user_id=kwargs["id"], client_id=client_id)
            return Response(roles, status=status.HTTP_200_OK)
        except Exception:
            return Response(
                {"errorMessage": "Unable to retrieve the user roles"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class UserAvatarView(APIView):
    """
    API view to read/upload Keycloak user avatar to the backend.
    """

    keycloak_scopes = {"GET": "user:read", "POST": "user:update"}
    parser_classes = (MultiPartParser,)

    @swagger_auto_schema(
        operation_summary="Get user avatar",
        operation_description="Returns the avatar image for a specific user from MinIO.",
        tags=["Users"],
        responses={
            200: openapi.Response(description="Avatar image (binary)"),
            404: "Avatar not found",
            500: "Internal server error",
        },
    )
    def get(self, request, *args, **kwargs):
        """
        Endpoint for getting user avatar
        """
        try:
            user_id = kwargs["id"]
            if not user_id:
                return HttpResponseBadRequest("User ID is missing.")

            bucket_name = "avatars"
            prefix = f"{user_id}/"
            objects = client.list_objects(bucket_name, prefix=prefix)

            first_object = next(objects, None)
            if not first_object:
                return HttpResponseNotFound("Avatar not found.")

            object_name = first_object.object_name
            file_data = client.get_object(bucket_name, object_name)

            # Set correct content type
            if first_object.content_type:
                content_type = first_object.content_type
            else:
                # Default to a common type if undefined
                content_type = "image/jpeg"

            response = StreamingHttpResponse(file_data, content_type=content_type)
            response["Content-Disposition"] = f'inline; filename="{object_name}"'
            return response
        except Exception as err:
            logger.error("Failed to retrieve avatar user_id=%s error_type=%s", _log_safe(user_id), type(err).__name__)
            return HttpResponseServerError(f"Error: {err}")

    @swagger_auto_schema(
        operation_summary="Upload user avatar",
        operation_description="Uploads a new avatar image for a specific user to MinIO. Always runs a virus scan before storing.",
        tags=["Users"],
        responses={
            200: "Avatar uploaded successfully",
            400: "Bad request or malicious file detected",
            413: "Uploaded file exceeds the configured size limit",
            503: "Virus scanner unavailable",
            500: "Upload failed",
        },
    )
    @object_access_required(may_write_own_avatar)
    def post(self, request, **kwargs):
        """
        Endpoint for uploading a user avatar
        """
        user_id = kwargs["id"]
        if not user_id:
            return HttpResponseBadRequest("Bad request: User ID parameter is missing.")

        uploaded_file = request.FILES.get("uploadedFile")
        if not uploaded_file:
            return HttpResponseBadRequest("No file uploaded.")
        if uploaded_file_is_too_large(uploaded_file):
            return file_too_large_response()

        try:
            scan_result = scan_file_for_viruses(uploaded_file)
        except ClamAVScanError:
            return virus_scan_unavailable_response()
        if scan_result is not None:
            logger.error("Malicious file upload rejected in avatar user_id=%s", _log_safe(user_id))
            return Response(
                {"errorMessage": f"Malicious File Upload: {scan_result}"}, status=status.HTTP_400_BAD_REQUEST
            )
        # seeking to 0 in the uploaded_file because scan_stream does not release the pointer
        uploaded_file.seek(0)

        try:
            bucket_name = "avatars"
            prefix = f"{user_id}/"
            object_name = f"{prefix}avatar"  # Always use the same object name

            # Delete the old avatar if it exists

            client.remove_object(bucket_name, object_name)

            # Upload new avatar

            client.put_object(
                bucket_name=bucket_name,
                object_name=object_name,
                data=uploaded_file,
                length=uploaded_file.size,
                content_type=uploaded_file.content_type,
                metadata={"uploaded": f"{datetime.now(timezone.utc)}"},
            )

            cache_key = f"user_avatar_{user_id}"
            cache.delete(cache_key)

            return Response({"message": "Avatar uploaded successfully"}, status=status.HTTP_200_OK)
        except Exception as err:
            logger.error(
                "Failed to update user avatar user_id=%s error_type=%s", _log_safe(user_id), type(err).__name__
            )
            return Response(
                {"errorMessage": f"Unable to update the user avatar: {str(err)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

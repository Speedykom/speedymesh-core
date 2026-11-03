import logging
import os

from django.conf import settings as django_settings
from django.core.mail import EmailMessage
from django.db import transaction
from django.db.models import QuerySet
from jinja2 import Template
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from mailer.brand import email_brand
from utils.audit_logger import audit_logger
from utils.keycloak_auth import get_current_user_id, get_keycloak_admin
from utils.keycloak_directory_sync import SyncAlreadyRunning, mirror_team, upsert_user
from utils.usernames import is_reserved_username, is_uuid_shaped_username

from .models import (
    INVITATION_EXPIRY_DAYS,
    INVITATION_LANGUAGES,
    INVITATION_MESSAGE_MAX_LENGTH,
    UserInvitation,
)
from .serializers import UserInvitationSerializer
from .smtp import is_smtp_configured

logger = logging.getLogger(__name__)


def _mirror_user(keycloak_admin, user_id):
    """Copy a just-created Keycloak account into the local User table.

    Best-effort: the account already exists in Keycloak, so a local failure is
    logged and never fails the request. The row is then repaired by the next
    ``manage.py sync_keycloak_directory`` run. Only the exception type is logged,
    like the rest of this module, because the message of a database error can
    carry the user's email.
    """
    if not user_id:
        return
    try:
        upsert_user(keycloak_admin.get_user(user_id))
    except Exception as error:
        logger.error("Failed to mirror user %s locally error_type=%s", user_id, type(error).__name__)


# Invitations for these roles target a team group. An organization_admin invitation
# targets the organization group itself, which has no team membership to mirror.
TEAM_INVITE_ROLES = ("team_admin", "standard_user")


def _mirror_team_membership(keycloak_admin, invitation, user_id):
    """Copy the new account's team membership, with its role on that team, into
    the local TeamMembership table, by re-reading the invited team from Keycloak.

    Best-effort, like ``_mirror_user``, and logged by exception type only.
    """
    if not user_id or not invitation.target_id or invitation.invited_role not in TEAM_INVITE_ROLES:
        return
    # Read into a local first. Never log invitation fields
    # such as target_id or invited_email.
    team_id = str(invitation.target_id)
    try:
        mirror_team(keycloak_admin, team_id)
    except SyncAlreadyRunning:
        logger.warning("Team %s mirror deferred while directory sync holds the lock", team_id)
    except Exception as error:
        logger.error("Failed to mirror team %s locally error_type=%s", team_id, type(error).__name__)


ROLE_INVITE_PERMISSIONS = {
    "super_admin": ["organization_admin"],
    "organization_admin": ["team_admin"],
    "team_admin": ["standard_user"],
}

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

ROLE_LABELS = {
    "EN": {
        "super_admin": "Super Admin",
        "organization_admin": "Organization Admin",
        "team_admin": "Team Admin",
        "standard_user": "Standard User",
    },
    "FR": {
        "super_admin": "Super Administrateur",
        "organization_admin": "Administrateur d'organisation",
        "team_admin": "Administrateur d'équipe",
        "standard_user": "Utilisateur standard",
    },
}

ROLE_PRIORITY = ["super_admin", "organization_admin", "team_admin", "standard_user"]

# Per-role display label + description used in the invitation email. Keyed by
# language, then by the invited role.
ROLE_EMAIL_CONTENT = {
    "EN": {
        "organization_admin": {
            "label": "Organisation Administrator",
            "description": (
                "Manage your organisation's teams, members, and settings. "
                "Appoint Team Admins and oversee all data operations within your organisation."
            ),
        },
        "team_admin": {
            "label": "Team Administrator",
            "description": (
                "Manage your team members, data pipelines, data products, and contracts. "
                "Review and approve access requests for your team's data assets."
            ),
        },
        "standard_user": {
            "label": "Standard User",
            "description": (
                "Create personal data products and pipelines, explore the Data Hub, "
                "request access to shared data products, and build personal visualisations."
            ),
        },
    },
    "FR": {
        "organization_admin": {
            "label": "Administrateur d'organisation",
            "description": (
                "Gérez les équipes, les membres et les paramètres de votre organisation. "
                "Nommez des administrateurs d'équipe et supervisez toutes les opérations de "
                "données au sein de votre organisation."
            ),
        },
        "team_admin": {
            "label": "Administrateur d'équipe",
            "description": (
                "Gérez les membres de votre équipe, les pipelines de données, les produits de "
                "données et les contrats. Examinez et approuvez les demandes d'accès aux "
                "ressources de données de votre équipe."
            ),
        },
        "standard_user": {
            "label": "Utilisateur standard",
            "description": (
                "Créez des produits et des pipelines de données personnels, explorez le Data Hub, "
                "demandez l'accès aux produits de données partagés et créez des visualisations "
                "personnelles."
            ),
        },
    },
}


def get_primary_role(realm_roles: list) -> str:
    role_names = [r["name"] for r in realm_roles]
    for role in ROLE_PRIORITY:
        if role in role_names:
            return role
    return ""


def get_viewable_invitations(user_id: str, user_role: str, keycloak_admin) -> "QuerySet":
    """
    Returns a QuerySet of invitations visible to the user based on their role.
    Implements role-based scoping: users can only see invitations for roles one level below theirs.
    """
    if user_role == "super_admin":
        return UserInvitation.objects.filter(invited_role="organization_admin")

    elif user_role == "organization_admin":
        user_groups = keycloak_admin.get_user_groups(user_id)
        if not user_groups:
            return UserInvitation.objects.none()
        org_groups = [g for g in user_groups if g.get("path", "").count("/") == 1]
        if not org_groups:
            return UserInvitation.objects.none()
        org_id = org_groups[0].get("id")
        if not org_id:
            return UserInvitation.objects.none()
        org_detail = keycloak_admin.get_group(org_id)
        if not org_detail:
            return UserInvitation.objects.none()
        team_ids = [sg.get("id") for sg in org_detail.get("subGroups", []) if sg.get("id")]
        target_ids = [org_id] + team_ids
        return UserInvitation.objects.filter(
            target_id__in=target_ids,
            invited_role="team_admin",
        )

    elif user_role == "team_admin":
        user_groups = keycloak_admin.get_user_groups(user_id)
        if not user_groups:
            return UserInvitation.objects.none()
        team_groups = [g for g in user_groups if g.get("path", "").count("/") > 1]
        if not team_groups:
            return UserInvitation.objects.none()
        team_ids = [g.get("id") for g in team_groups if g.get("id")]
        return UserInvitation.objects.filter(
            target_id__in=team_ids,
            invited_role="standard_user",
        )

    else:
        return UserInvitation.objects.none()


def _resolve_invite_context(invitation, keycloak_admin) -> dict:
    """Look up the inviter name and org/team names for an invitation from Keycloak."""
    inviter_name = ""
    try:
        inviter = keycloak_admin.get_user(invitation.inviter_id)
        inviter_name = f"{inviter.get('firstName', '')} {inviter.get('lastName', '')}".strip() or inviter.get(
            "username", ""
        )
    except Exception:
        logger.warning("Could not resolve inviter for invitation email")

    org_name, team_name = "", ""
    if invitation.target_id:
        try:
            group = keycloak_admin.get_group(str(invitation.target_id))
            parts = [p for p in group.get("path", "").split("/") if p]
            if len(parts) == 1:
                org_name = parts[0]
            elif len(parts) >= 2:
                org_name, team_name = parts[0], parts[-1]
        except Exception:
            logger.warning("Could not resolve target group for invitation email")

    return {"inviter_name": inviter_name, "org_name": org_name, "team_name": team_name}


INVITATION_EMAIL_FAILED_ERROR = "The invitation email could not be sent. Please try again later."


def send_invitation_email(invitation, lang: str | None = None) -> bool:
    """Send the invitation email, in ``lang`` or else the language stored on the invitation.

    Returns False when the email could not be sent; callers must report that to the inviter.
    """
    try:
        lang = (lang or invitation.language or "EN").upper()
        if lang not in INVITATION_LANGUAGES:
            lang = "EN"

        invited_email = invitation.invited_email
        invited_role = invitation.invited_role

        subject_template = {
            "EN": "You have been invited to join {app_name}",
            "FR": "Vous avez été invité à rejoindre {app_name}",
        }[lang]

        template_file = os.path.join(_BACKEND_DIR, "email_templates", f"invitation_{lang}.jinja.html")
        frontend_url = os.getenv("KEYCLOAK_REDIRECT_URI", "")
        invite_link = f"{frontend_url}/register?token={invitation.token}"

        brand = email_brand()

        keycloak_admin = get_keycloak_admin()
        ctx = _resolve_invite_context(invitation, keycloak_admin)

        role_content = ROLE_EMAIL_CONTENT.get(lang, ROLE_EMAIL_CONTENT["EN"])
        rc = role_content.get(
            invited_role,
            {
                "label": invited_role.replace("_", " ").title(),
                "description": "",
            },
        )
        role_label = rc["label"]
        role_description = rc["description"]

        role_labels = ROLE_LABELS.get(lang, ROLE_LABELS["EN"])
        inviter_role_label = role_labels.get(
            invitation.inviter_role,
            invitation.inviter_role.replace("_", " ").title(),
        )

        # English indefinite article for the intro sentence ("as a/an <role>").
        role_article = "an" if role_label[:1].lower() in "aeiou" else "a"

        expires_date = invitation.expires_at.strftime("%Y-%m-%d") if invitation.expires_at else ""

        # Team-scoped invitations get the darker brand shade on the header rule.
        team_name = ctx["team_name"]
        accent_color = brand.colors["primary_900"] if team_name else brand.colors["primary"]

        # Autoescape: the personal message, org and team names are typed by users.
        with open(template_file) as f:
            body = Template(f.read(), autoescape=True).render(
                message=invitation.message or "",
                role_label=role_label,
                role_description=role_description,
                role_article=role_article,
                inviter_name=ctx["inviter_name"],
                inviter_role_label=inviter_role_label,
                org_name=ctx["org_name"],
                team_name=team_name,
                invited_email=invited_email,
                invite_link=invite_link,
                brand=brand.context(),
                accent_color=accent_color,
                expires_days=INVITATION_EXPIRY_DAYS,
                expires_date=expires_date,
            )

        msg = EmailMessage(
            subject=subject_template.format(app_name=brand.app_name),
            body=body,
            from_email=django_settings.DEFAULT_FROM_EMAIL,
            to=[invited_email],
        )
        msg.content_subtype = "html"
        msg.mixed_subtype = "related"
        msg.attach(brand.logo_part())

        msg.send(fail_silently=False)
        return True
    except Exception as error:
        logger.error(
            "Failed to send invitation email invitation_id=%s error_type=%s",
            invitation.id,
            type(error).__name__,
        )
        return False


def send_account_created_email(invitation, username: str, first_name: str, lang: str = "EN") -> bool:
    """Confirm a freshly registered account. The password was chosen during registration, so it is
    never echoed back — the email only restates the username and email the account was created with."""
    try:
        lang = lang.upper()
        if lang not in ("EN", "FR"):
            lang = "EN"

        subject_template = {
            "EN": "Your {app_name} account has been created",
            "FR": "Votre compte {app_name} a été créé",
        }[lang]

        keycloak_admin = get_keycloak_admin()
        ctx = _resolve_invite_context(invitation, keycloak_admin)
        role_labels = ROLE_LABELS.get(lang, ROLE_LABELS["EN"])

        brand = email_brand()

        template_file = os.path.join(_BACKEND_DIR, "email_templates", f"new_account_{lang}.jinja.html")
        with open(template_file) as f:
            body = Template(f.read()).render(
                name=first_name,
                username=username,
                email=invitation.invited_email,
                frontend_url=os.getenv("KEYCLOAK_REDIRECT_URI", ""),
                brand=brand.context(),
                accent_color=brand.colors["primary"],
                org_name=ctx["org_name"],
                team_name=ctx["team_name"],
                role_label=role_labels.get(
                    invitation.invited_role,
                    invitation.invited_role.replace("_", " ").title(),
                ),
            )

        msg = EmailMessage(
            subject=subject_template.format(app_name=brand.app_name),
            body=body,
            from_email=django_settings.DEFAULT_FROM_EMAIL,
            to=[invitation.invited_email],
        )
        msg.content_subtype = "html"
        msg.mixed_subtype = "related"
        msg.attach(brand.logo_part())

        msg.send(fail_silently=False)
        return True
    except Exception as error:
        logger.error(
            "Failed to send account confirmation email invitation_id=%s error_type=%s",
            invitation.id,
            type(error).__name__,
        )
        return False


class InvitationListView(APIView):
    keycloak_scopes = {
        "GET": "user:read",
        "POST": "user:add",
    }

    def get(self, request):
        user_id = get_current_user_id(request)
        if not user_id:
            return Response({"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)

        keycloak_admin = get_keycloak_admin()
        realm_roles = keycloak_admin.get_realm_roles_of_user(user_id)
        inviter_role = get_primary_role(realm_roles)

        invitations = get_viewable_invitations(user_id, inviter_role, keycloak_admin)

        to_expire = [i for i in invitations if i.status == UserInvitation.STATUS_PENDING and i.is_expired()]
        if to_expire:
            ids = [i.pk for i in to_expire]
            UserInvitation.objects.filter(pk__in=ids).update(status=UserInvitation.STATUS_EXPIRED)
            for i in to_expire:
                i.status = UserInvitation.STATUS_EXPIRED

        serializer = UserInvitationSerializer(invitations, many=True)
        return Response({"invitations": serializer.data}, status=status.HTTP_200_OK)

    def post(self, request):
        user_id = get_current_user_id(request)
        if not user_id:
            return Response({"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)

        invited_email = request.data.get("email", "").strip().lower()
        invited_role = request.data.get("role", "").strip()
        target_id = request.data.get("target_id", "").strip() or None
        lang = request.data.get("lang", "EN").strip().upper()
        if lang not in INVITATION_LANGUAGES:
            lang = "EN"
        message = (request.data.get("message") or "").strip() or None

        if not invited_email or not invited_role:
            return Response(
                {"error": "email and role are required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if message and len(message) > INVITATION_MESSAGE_MAX_LENGTH:
            return Response(
                {"error": f"The invitation message can be at most {INVITATION_MESSAGE_MAX_LENGTH} characters"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Every invitable role is scoped to an org or team.
        if not target_id:
            return Response(
                {"error": "target_id is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        keycloak_admin = get_keycloak_admin()
        realm_roles = keycloak_admin.get_realm_roles_of_user(user_id)
        inviter_role = get_primary_role(realm_roles)

        allowed = ROLE_INVITE_PERMISSIONS.get(inviter_role, [])
        if invited_role not in allowed:
            return Response(
                {"error": f'You are not allowed to invite a user with role "{invited_role}"'},
                status=status.HTTP_403_FORBIDDEN,
            )

        # ensure the target group belongs to the inviter's own org/team subtree
        if target_id and inviter_role != "super_admin":
            user_groups = keycloak_admin.get_user_groups(user_id)
            allowed_target_ids = set()
            for g in user_groups:
                if inviter_role == "organization_admin" and g["path"].count("/") == 1:
                    # organization_admin only invites team_admin, which is
                    # team-scoped — the org root itself is never a valid target.
                    org_detail = keycloak_admin.get_group(g["id"])
                    allowed_target_ids.update(sg["id"] for sg in org_detail.get("subGroups", []))
                elif inviter_role == "team_admin" and g["path"].count("/") > 1:
                    allowed_target_ids.add(g["id"])

            if target_id not in allowed_target_ids:
                return Response(
                    {"error": "You are not allowed to invite users to this group"},
                    status=status.HTTP_403_FORBIDDEN,
                )

        existing = keycloak_admin.get_users({"email": invited_email})
        if existing:
            return Response(
                {"error": "A user with this email already exists"},
                status=status.HTTP_409_CONFLICT,
            )

        if UserInvitation.objects.filter(
            invited_email=invited_email,
            status=UserInvitation.STATUS_PENDING,
        ).exists():
            return Response(
                {"error": "A pending invitation already exists for this email"},
                status=status.HTTP_409_CONFLICT,
            )

        invitation = UserInvitation.objects.create(
            invited_email=invited_email,
            inviter_id=user_id,
            inviter_role=inviter_role,
            invited_role=invited_role,
            target_id=target_id,
            message=message,
            language=lang,
        )

        # An invitation whose email never left would show as sent and block a
        # retry with "pending invitation already exists", so drop it instead.
        if not send_invitation_email(invitation):
            # The inviter must still hear that the email failed, so a failed
            # delete is logged and the 502 below goes out regardless.
            try:
                invitation.delete()
            except Exception as error:
                logger.error(
                    "Failed to remove invitation_id=%s after its email failed error_type=%s",
                    invitation.id,
                    type(error).__name__,
                )
            return Response(
                {"error": INVITATION_EMAIL_FAILED_ERROR},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        audit_logger.log_event(
            event_type="TEAM_ADMIN_INVITED" if invited_role == "team_admin" else "USER_INVITED",
            resource_type="user",
            resource_id=invitation.id,
            request=request,
            metadata={
                "email": invited_email,
                "invited_role": invited_role,
                "target_id": str(target_id) if target_id else None,
            },
        )

        serializer = UserInvitationSerializer(invitation)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class InvitationCheckEmailView(APIView):
    keycloak_scopes = {
        "GET": "user:read",
    }

    def get(self, request):
        email = request.query_params.get("email", "").strip().lower()
        if not email:
            return Response({"error": "email is required"}, status=status.HTTP_400_BAD_REQUEST)

        keycloak_admin = get_keycloak_admin()
        existing = keycloak_admin.get_users({"email": email, "exact": True})
        if existing:
            return Response({"exists": True}, status=status.HTTP_200_OK)

        pending = UserInvitation.objects.filter(
            invited_email=email,
            status=UserInvitation.STATUS_PENDING,
        ).exists()
        return Response({"exists": pending}, status=status.HTTP_200_OK)


class InvitationDetailView(APIView):
    keycloak_scopes = {
        "DELETE": "users:delete",
    }

    def delete(self, request, pk):
        user_id = get_current_user_id(request)
        if not user_id:
            return Response({"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)

        try:
            invitation = UserInvitation.objects.get(pk=pk)
        except UserInvitation.DoesNotExist:
            return Response({"error": "Invitation not found"}, status=status.HTTP_404_NOT_FOUND)

        keycloak_admin = get_keycloak_admin()
        realm_roles = keycloak_admin.get_realm_roles_of_user(user_id)
        inviter_role = get_primary_role(realm_roles)

        # Check if user can SEE this invitation (scoping)
        viewable = get_viewable_invitations(user_id, inviter_role, keycloak_admin)
        if not viewable.filter(pk=pk).exists():
            return Response({"error": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

        # Check if user can MODIFY it (must be inviter)
        if invitation.inviter_id != user_id and inviter_role != "super_admin":
            return Response({"error": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

        invitation.status = UserInvitation.STATUS_CANCELLED
        invitation.save(update_fields=["status"])

        audit_logger.log_event(
            event_type="INVITATION_CANCELLED",
            resource_type="user",
            resource_id=invitation.id,
            request=request,
            metadata={
                "invitation_id": str(invitation.id),
                "invited_email": invitation.invited_email,
                "invited_role": invitation.invited_role,
            },
        )

        return Response(status=status.HTTP_200_OK)


class InvitationResendView(APIView):
    keycloak_scopes = {
        "POST": "user:update",
    }

    def post(self, request, pk):
        user_id = get_current_user_id(request)
        if not user_id:
            return Response({"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)

        try:
            invitation = UserInvitation.objects.get(pk=pk)
        except UserInvitation.DoesNotExist:
            return Response({"error": "Invitation not found"}, status=status.HTTP_404_NOT_FOUND)

        keycloak_admin = get_keycloak_admin()
        realm_roles = keycloak_admin.get_realm_roles_of_user(user_id)
        inviter_role = get_primary_role(realm_roles)

        # Check if user can SEE this invitation (scoping)
        viewable = get_viewable_invitations(user_id, inviter_role, keycloak_admin)
        if not viewable.filter(pk=pk).exists():
            return Response({"error": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

        # Check if user can MODIFY it (must be inviter)
        if invitation.inviter_id != user_id:
            return Response({"error": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

        if invitation.status != UserInvitation.STATUS_PENDING:
            return Response(
                {"error": "Only pending invitations can be resent"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not send_invitation_email(invitation):
            return Response(
                {"error": INVITATION_EMAIL_FAILED_ERROR},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        audit_logger.log_event(
            event_type="INVITATION_RESENT",
            resource_type="user",
            resource_id=invitation.id,
            request=request,
            metadata={
                "invitation_id": str(invitation.id),
                "invited_email": invitation.invited_email,
                "invited_role": invitation.invited_role,
            },
        )

        return Response(status=status.HTTP_200_OK)


class InvitationValidateView(APIView):
    """GET /invitations/validate/<token>/ — public endpoint, no auth required."""

    def get(self, request, token):
        try:
            invitation = UserInvitation.objects.get(token=token)
        except UserInvitation.DoesNotExist:
            return Response({"error": "Invalid invitation link."}, status=status.HTTP_404_NOT_FOUND)

        if invitation.status == UserInvitation.STATUS_PENDING and invitation.is_expired():
            invitation.status = UserInvitation.STATUS_EXPIRED
            invitation.save(update_fields=["status"])

        if invitation.status != UserInvitation.STATUS_PENDING:
            return Response(
                {"error": f"This invitation is {invitation.status}."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        target_name = None
        organization_name = None
        team_name = None
        if invitation.target_id:
            try:
                keycloak_admin = get_keycloak_admin()
                group = keycloak_admin.get_group(invitation.target_id)
                target_name = group.get("name")
                # Group path is like "/OrgName" (org group) or
                # "/OrgName/TeamName" (team group). Derive both from it.
                parts = [p for p in group.get("path", "").split("/") if p]
                if len(parts) >= 2:
                    organization_name = parts[0]
                    team_name = parts[-1]
                elif len(parts) == 1:
                    organization_name = parts[0]
            except Exception as error:
                logger.error(
                    "Failed to fetch Keycloak group for invitation invitation_id=%s error_type=%s",
                    invitation.id,
                    type(error).__name__,
                )

        return Response(
            {
                "invited_email": invitation.invited_email,
                "invited_role": invitation.invited_role,
                "target_id": invitation.target_id,
                "target_name": target_name,
                "organization_name": organization_name,
                "team_name": team_name,
                "expires_at": invitation.expires_at,
            },
            status=status.HTTP_200_OK,
        )


class InvitationAcceptView(APIView):
    """POST /invitations/accept/<token>/ — public endpoint, no auth required."""

    def post(self, request, token):
        try:
            invitation = UserInvitation.objects.get(token=token)
        except UserInvitation.DoesNotExist:
            return Response({"error": "Invalid invitation link."}, status=status.HTTP_404_NOT_FOUND)

        username = request.data.get("username", "").strip()
        first_name = request.data.get("firstName", "").strip()
        last_name = request.data.get("lastName", "").strip()
        password = request.data.get("password", "")
        language = request.data.get("language", "EN")

        if not all([username, first_name, last_name, password]):
            return Response({"error": "All fields are required."}, status=status.HTTP_400_BAD_REQUEST)

        if is_reserved_username(username):
            return Response(
                {"error": "This username is reserved and cannot be used."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if is_uuid_shaped_username(username):
            return Response(
                {"error": "This username cannot be used: it must not look like a user ID."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if len(password) < 8:
            return Response(
                {"error": "Password must be at least 8 characters."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        keycloak_admin = get_keycloak_admin()

        if keycloak_admin.get_users({"username": username}):
            return Response({"error": "Username is already taken."}, status=status.HTTP_409_CONFLICT)

        # atomically claim the invitation
        with transaction.atomic():
            invitation = UserInvitation.objects.select_for_update().get(pk=invitation.pk)

            if invitation.status == UserInvitation.STATUS_PENDING and invitation.is_expired():
                invitation.status = UserInvitation.STATUS_EXPIRED
                invitation.save(update_fields=["status"])

            if invitation.status != UserInvitation.STATUS_PENDING:
                return Response(
                    {"error": f"This invitation is {invitation.status}."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if not invitation.target_id:
                return Response(
                    {"error": "This invitation is missing a target group and cannot be completed."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Claim it while the row is still locked. The write used to sit
            # after the block, so the lock was already gone: two requests
            # arriving together both read pending, both left the block, and
            # both provisioned an account from one invitation.
            invitation.status = UserInvitation.STATUS_ACCEPTED
            invitation.save(update_fields=["status"])

        # Without SMTP, Keycloak can never send the verification mail SPEED-608
        # now requires, stranding the invitee. Bypass it — dev only (SPEED-735).
        # The verification mail goes out through Keycloak's own realm SMTP, not
        # Django's mailer, so that realm config is what the check has to read —
        # Django's EMAIL_HOST_USER/PASSWORD say nothing about it either way.
        try:
            realm = keycloak_admin.get_realm(django_settings.KEYCLOAK_CONFIG["KEYCLOAK_REALM"])
            smtp_configured = is_smtp_configured(realm.get("smtpServer"))
        except Exception as error:
            logger.error(
                "Could not read realm SMTP config, treating as unconfigured error_type=%s",
                type(error).__name__,
            )
            smtp_configured = False
        if not smtp_configured and not django_settings.DEBUG:
            UserInvitation.objects.filter(pk=invitation.pk).update(status=UserInvitation.STATUS_PENDING)
            logger.error(
                "Refusing to provision invitation_id=%s: SMTP is not configured, "
                "so Keycloak cannot deliver the verification email in this environment.",
                invitation.id,
            )
            return Response(
                {"error": "Email delivery is not configured on this server. Contact an administrator."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        # provision in Keycloak
        user_id = None
        try:
            keycloak_admin.create_user(
                {
                    "username": username,
                    "firstName": first_name,
                    "lastName": last_name,
                    "email": invitation.invited_email,
                    "enabled": True,
                    "emailVerified": not smtp_configured,
                    "credentials": [{"type": "password", "value": password, "temporary": False}],
                }
            )

            user_id = keycloak_admin.get_user_id(username)

            realm_roles = keycloak_admin.get_realm_roles()
            role_obj = next((r for r in realm_roles if r["name"] == invitation.invited_role), None)
            if role_obj and user_id:
                keycloak_admin.assign_realm_roles(user_id, roles=[role_obj])

            if invitation.target_id and user_id:
                keycloak_admin.group_user_add(user_id=user_id, group_id=invitation.target_id)
                if invitation.invited_role == "team_admin":
                    group_details = keycloak_admin.get_group(str(invitation.target_id))
                    if "attributes" not in group_details:
                        group_details["attributes"] = {}
                    group_details["attributes"]["team_admin"] = [
                        f"{first_name} {last_name}",
                        username,
                        invitation.invited_email,
                        user_id,
                    ]
                    keycloak_admin.update_group(group_id=str(invitation.target_id), payload=group_details)

                elif invitation.invited_role == "organization_admin":
                    group_details = keycloak_admin.get_group(str(invitation.target_id))
                    if "attributes" not in group_details:
                        group_details["attributes"] = {}
                    group_details["attributes"]["organization_admin"] = [
                        f"{first_name} {last_name}",
                        username,
                        invitation.invited_email,
                        user_id,
                    ]
                    keycloak_admin.update_group(group_id=str(invitation.target_id), payload=group_details)
        except Exception as error:
            logger.error(
                "Failed to provision user invitation_id=%s error_type=%s",
                invitation.id,
                type(error).__name__,
            )
            # Cleanup is best effort, releasing the claim is not. This lookup used
            # to sit unguarded, so a Keycloak that was still down threw a second
            # time and the release below never ran, stranding the invitation as
            # accepted with no account behind it and no way to retry.
            try:
                cleanup_id = user_id or keycloak_admin.get_user_id(username)
            except Exception as lookup_error:
                logger.error(
                    "Could not look up a partially created user error_type=%s",
                    type(lookup_error).__name__,
                )
                cleanup_id = None
            if cleanup_id:
                try:
                    keycloak_admin.delete_user(cleanup_id)
                except Exception as error:
                    logger.error("Failed to clean up partially created user error_type=%s", type(error).__name__)
            UserInvitation.objects.filter(pk=invitation.pk).update(status=UserInvitation.STATUS_PENDING)
            return Response(
                {"error": "Failed to create account. Please try again."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        # The account exists now. Mirror it here, after the handler above and not
        # inside the try: that handler deletes the Keycloak user and releases the
        # invitation, so a local database error must never reach it.
        _mirror_user(keycloak_admin, user_id)
        _mirror_team_membership(keycloak_admin, invitation, user_id)

        if invitation.invited_role == "team_admin" and user_id:
            audit_logger.log_event(
                event_type="TEAM_ADMIN_ACCOUNT_ACTIVATED",
                resource_type="user",
                resource_id=user_id,
                user_id=user_id,
                metadata={
                    "email": invitation.invited_email,
                    "target_id": str(invitation.target_id) if invitation.target_id else None,
                },
            )
        audit_logger.log_invitation_accepted(
            invitation_id=invitation.id,
            user_id=user_id,
            metadata={
                "invited_email": invitation.invited_email,
                "invited_role": invitation.invited_role,
                "username": username,
            },
        )

        send_account_created_email(invitation, username, first_name, lang=language)

        return Response({"message": "Account created successfully."}, status=status.HTTP_201_CREATED)

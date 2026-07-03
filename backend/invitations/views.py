import os
import base64
import logging
from jinja2 import Template

from django.core.mail import EmailMessage
from django.conf import settings as django_settings

from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from django.utils.timezone import now

from django.db import transaction
from django.db.models import Q
from utils.keycloak_auth import get_keycloak_admin, get_current_user_id
from utils.audit_logger import audit_logger
from .models import UserInvitation, INVITATION_EXPIRY_DAYS
from .serializers import UserInvitationSerializer

logger = logging.getLogger(__name__)

ROLE_INVITE_PERMISSIONS = {
    'super_admin':['organization_admin', 'team_admin', 'standard_user'],
    'organization_admin':['team_admin', 'standard_user'],
    'team_admin': ['standard_user'],
}

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

ROLE_LABELS = {
    'EN': {
        'super_admin': 'Super Admin',
        'organization_admin': 'Organization Admin',
        'team_admin': 'Team Admin',
        'standard_user': 'Standard User',
    },
    'FR': {
        'super_admin': 'Super Administrateur',
        'organization_admin': "Administrateur d'organisation",
        'team_admin': "Administrateur d'équipe",
        'standard_user': 'Utilisateur standard',
    },
}

ROLE_PRIORITY =['super_admin', 'organization_admin', 'team_admin', 'standard_user']


def get_primary_role(realm_roles: list) -> str:
    role_names = [r['name'] for r in realm_roles]
    for role in ROLE_PRIORITY:
        if role in role_names:
            return role
    return ''


def get_viewable_invitations(user_id: str, user_role: str, keycloak_admin) -> 'QuerySet':
    """
    Returns a QuerySet of invitations visible to the user based on their role.
    Implements role-based scoping: users can only see invitations for roles one level below theirs.
    """
    if user_role == 'super_admin':
        return UserInvitation.objects.filter(invited_role='organization_admin')

    elif user_role == 'organization_admin':
        user_groups = keycloak_admin.get_user_groups(user_id)
        if not user_groups:
            return UserInvitation.objects.none()
        org_groups = [g for g in user_groups if g.get('path', '').count('/') == 1]
        if not org_groups:
            return UserInvitation.objects.none()
        org_id = org_groups[0].get('id')
        if not org_id:
            return UserInvitation.objects.none()
        org_detail = keycloak_admin.get_group(org_id)
        if not org_detail:
            return UserInvitation.objects.none()
        team_ids = [sg.get('id') for sg in org_detail.get('subGroups', []) if sg.get('id')]
        target_ids = [org_id] + team_ids
        return UserInvitation.objects.filter(
            target_id__in=target_ids,
            invited_role='team_admin',
        )

    elif user_role == 'team_admin':
        user_groups = keycloak_admin.get_user_groups(user_id)
        if not user_groups:
            return UserInvitation.objects.none()
        team_groups = [g for g in user_groups if g.get('path', '').count('/') > 1]
        if not team_groups:
            return UserInvitation.objects.none()
        team_ids = [g.get('id') for g in team_groups if g.get('id')]
        return UserInvitation.objects.filter(
            target_id__in=team_ids,
            invited_role='standard_user',
        )

    else:
        return UserInvitation.objects.none()


def send_invitation_email(invited_email: str, invited_role: str, token: str, lang: str = 'EN') -> bool:
    try:
        lang = lang.upper()
        subject = {
            'EN': 'You have been invited to join SpeedyMesh',
            'FR': 'Vous avez été invité à rejoindre SpeedyMesh',
        }.get(lang, 'You have been invited to join SpeedyMesh')

        template_file = os.path.join(_BACKEND_DIR, 'email_templates', f'invitation_{lang}.jinja.html')
        frontend_url = os.getenv('KEYCLOAK_REDIRECT_URI', '')
        invite_link = f'{frontend_url}/register?token={token}'

        logo_b64 = ''
        logo_path = os.path.join(_BACKEND_DIR, 'email_templates', 'logo.png')
        if os.path.exists(logo_path):
            with open(logo_path, 'rb') as lf:
                logo_b64 = base64.b64encode(lf.read()).decode('utf-8')

        role_labels = ROLE_LABELS.get(lang, ROLE_LABELS['EN'])
        role_label = role_labels.get(invited_role, invited_role.replace('_', ' ').title())

        with open(template_file) as f:
            body = Template(f.read()).render(
                role_label=role_label,
                invite_link=invite_link,
                logo_b64=logo_b64,
                expires_days=INVITATION_EXPIRY_DAYS,
            )

        msg = EmailMessage(
            subject=subject,
            body=body,
            from_email=django_settings.DEFAULT_FROM_EMAIL,
            to=[invited_email],
        )
        msg.content_subtype = 'html'
        msg.send(fail_silently=False)
        return True
    except Exception:
        logger.exception('Failed to send invitation email to %s', invited_email)
        return False


class InvitationListView(APIView):

    keycloak_scopes = {
        'GET': 'user:read',
        'POST': 'user:read',
    }

    def get(self, request):
        user_id = get_current_user_id(request)
        if not user_id:
            return Response({'error': 'Unauthorized'}, status=status.HTTP_401_UNAUTHORIZED)

        keycloak_admin = get_keycloak_admin()
        realm_roles = keycloak_admin.get_realm_roles_of_user(user_id)
        inviter_role = get_primary_role(realm_roles)

        invitations = get_viewable_invitations(user_id, inviter_role, keycloak_admin)

        to_expire =[i for i in invitations if i.status == UserInvitation.STATUS_PENDING and i.is_expired()]
        if to_expire:
            ids = [i.pk for i in to_expire]
            UserInvitation.objects.filter(pk__in=ids).update(status=UserInvitation.STATUS_EXPIRED)
            for i in to_expire:
                i.status = UserInvitation.STATUS_EXPIRED

        serializer = UserInvitationSerializer(invitations, many=True)
        return Response({'invitations': serializer.data}, status=status.HTTP_200_OK)

    def post(self, request):
        user_id = get_current_user_id(request)
        if not user_id:
            return Response({'error': 'Unauthorized'}, status=status.HTTP_401_UNAUTHORIZED)

        invited_email = request.data.get('email', '').strip().lower()
        invited_role = request.data.get('role', '').strip()
        target_id = request.data.get('target_id', '').strip() or None
        lang = request.data.get('lang', 'EN').strip().upper()
        if lang not in ('EN', 'FR'):
            lang = 'EN'

        if not invited_email or not invited_role:
            return Response(
                {'error': 'email and role are required'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        keycloak_admin = get_keycloak_admin()
        realm_roles = keycloak_admin.get_realm_roles_of_user(user_id)
        inviter_role = get_primary_role(realm_roles)

        allowed = ROLE_INVITE_PERMISSIONS.get(inviter_role,[])
        if invited_role not in allowed:
            return Response(
                {'error': f'You are not allowed to invite a user with role "{invited_role}"'},
                status=status.HTTP_403_FORBIDDEN,
            )

        # ensure the target group belongs to the inviter's own org/team subtree
        if target_id and inviter_role != 'super_admin':
            user_groups = keycloak_admin.get_user_groups(user_id)
            allowed_target_ids = set()
            for g in user_groups:
                if inviter_role == 'organization_admin' and g['path'].count('/') == 1:
                    allowed_target_ids.add(g['id'])
                    org_detail = keycloak_admin.get_group(g['id'])
                    allowed_target_ids.update(sg['id'] for sg in org_detail.get('subGroups', []))
                elif inviter_role == 'team_admin' and g['path'].count('/') > 1:
                    allowed_target_ids.add(g['id'])

            if target_id not in allowed_target_ids:
                return Response(
                    {'error': 'You are not allowed to invite users to this group'},
                    status=status.HTTP_403_FORBIDDEN,
                )

        existing = keycloak_admin.get_users({'email': invited_email})
        if existing:
            return Response(
                {'error': 'A user with this email already exists'},
                status=status.HTTP_409_CONFLICT,
            )

        if UserInvitation.objects.filter(
            invited_email=invited_email,
            status=UserInvitation.STATUS_PENDING,
        ).exists():
            return Response(
                {'error': 'A pending invitation already exists for this email'},
                status=status.HTTP_409_CONFLICT,
            )

        invitation = UserInvitation.objects.create(
            invited_email=invited_email,
            inviter_id=user_id,
            inviter_role=inviter_role,
            invited_role=invited_role,
            target_id=target_id,
        )

        audit_logger.log_event(
            event_type='TEAM_ADMIN_INVITED' if invited_role == 'team_admin' else 'USER_INVITED',
            resource_type='user',
            resource_id=invitation.id,
            request=request,
            metadata={
                'email': invited_email,
                'invited_role': invited_role,
                'target_id': str(target_id) if target_id else None,
            },
        )

        send_invitation_email(invited_email, invited_role, invitation.token, lang=lang)

        serializer = UserInvitationSerializer(invitation)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class InvitationDetailView(APIView):

    keycloak_scopes = {
        'DELETE': 'user:read',
    }

    def delete(self, request, pk):
        user_id = get_current_user_id(request)
        if not user_id:
            return Response({'error': 'Unauthorized'}, status=status.HTTP_401_UNAUTHORIZED)

        try:
            invitation = UserInvitation.objects.get(pk=pk)
        except UserInvitation.DoesNotExist:
            return Response({'error': 'Invitation not found'}, status=status.HTTP_404_NOT_FOUND)

        keycloak_admin = get_keycloak_admin()
        realm_roles = keycloak_admin.get_realm_roles_of_user(user_id)
        inviter_role = get_primary_role(realm_roles)

        # Check if user can SEE this invitation (scoping)
        viewable = get_viewable_invitations(user_id, inviter_role, keycloak_admin)
        if not viewable.filter(pk=pk).exists():
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        # Check if user can MODIFY it (must be inviter)
        if invitation.inviter_id != user_id and inviter_role != 'super_admin':
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        invitation.status = UserInvitation.STATUS_CANCELLED
        invitation.save(update_fields=['status'])

        return Response(status=status.HTTP_200_OK)


class InvitationResendView(APIView):

    keycloak_scopes = {
        'POST': 'user:read',
    }

    def post(self, request, pk):
        user_id = get_current_user_id(request)
        if not user_id:
            return Response({'error': 'Unauthorized'}, status=status.HTTP_401_UNAUTHORIZED)

        try:
            invitation = UserInvitation.objects.get(pk=pk)
        except UserInvitation.DoesNotExist:
            return Response({'error': 'Invitation not found'}, status=status.HTTP_404_NOT_FOUND)

        keycloak_admin = get_keycloak_admin()
        realm_roles = keycloak_admin.get_realm_roles_of_user(user_id)
        inviter_role = get_primary_role(realm_roles)

        # Check if user can SEE this invitation (scoping)
        viewable = get_viewable_invitations(user_id, inviter_role, keycloak_admin)
        if not viewable.filter(pk=pk).exists():
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        # Check if user can MODIFY it (must be inviter)
        if invitation.inviter_id != user_id:
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        if invitation.status != UserInvitation.STATUS_PENDING:
            return Response(
                {'error': 'Only pending invitations can be resent'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        send_invitation_email(invitation.invited_email, invitation.invited_role, invitation.token)

        return Response(status=status.HTTP_200_OK)


class InvitationValidateView(APIView):
    """GET /invitations/validate/<token>/ — public endpoint, no auth required."""

    def get(self, request, token):
        try:
            invitation = UserInvitation.objects.get(token=token)
        except UserInvitation.DoesNotExist:
            return Response({'error': 'Invalid invitation link.'}, status=status.HTTP_404_NOT_FOUND)

        if invitation.status == UserInvitation.STATUS_PENDING and invitation.is_expired():
            invitation.status = UserInvitation.STATUS_EXPIRED
            invitation.save(update_fields=['status'])

        if invitation.status != UserInvitation.STATUS_PENDING:
            return Response(
                {'error': f'This invitation is {invitation.status}.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        target_name = None
        if invitation.target_id:
            try:
                keycloak_admin = get_keycloak_admin()
                group = keycloak_admin.get_group(invitation.target_id)
                target_name = group.get('name')
            except Exception:
                pass

        return Response({
            'invited_email': invitation.invited_email,
            'invited_role': invitation.invited_role,
            'target_id': invitation.target_id,
            'target_name': target_name,
            'expires_at': invitation.expires_at,
        }, status=status.HTTP_200_OK)


class InvitationAcceptView(APIView):
    """POST /invitations/accept/<token>/ — public endpoint, no auth required."""

    def post(self, request, token):
        try:
            invitation = UserInvitation.objects.get(token=token)
        except UserInvitation.DoesNotExist:
            return Response({'error': 'Invalid invitation link.'}, status=status.HTTP_404_NOT_FOUND)

        username = request.data.get('username', '').strip()
        first_name = request.data.get('firstName', '').strip()
        last_name = request.data.get('lastName', '').strip()
        password = request.data.get('password', '')

        if not all([username, first_name, last_name, password]):
            return Response({'error': 'All fields are required.'}, status=status.HTTP_400_BAD_REQUEST)

        if len(password) < 8:
            return Response(
                {'error': 'Password must be at least 8 characters.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        keycloak_admin = get_keycloak_admin()

        if keycloak_admin.get_users({'username': username}):
            return Response({'error': 'Username is already taken.'}, status=status.HTTP_409_CONFLICT)

        # atomically claim the invitation
        with transaction.atomic():
            invitation = UserInvitation.objects.select_for_update().get(pk=invitation.pk)

            if invitation.status == UserInvitation.STATUS_PENDING and invitation.is_expired():
                invitation.status = UserInvitation.STATUS_EXPIRED
                invitation.save(update_fields=['status'])

            if invitation.status != UserInvitation.STATUS_PENDING:
                return Response(
                    {'error': f'This invitation is {invitation.status}.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            invitation.status = UserInvitation.STATUS_ACCEPTED
            invitation.save(update_fields=['status'])

        # provision in Keycloak
        user_id = None
        try:
            keycloak_admin.create_user({
                'username': username,
                'firstName': first_name,
                'lastName': last_name,
                'email': invitation.invited_email,
                'enabled': True,
                'emailVerified': True,
                'credentials':[{'type': 'password', 'value': password, 'temporary': False}],
            })

            user_id = keycloak_admin.get_user_id(username)

            realm_roles = keycloak_admin.get_realm_roles()
            role_obj = next((r for r in realm_roles if r['name'] == invitation.invited_role), None)
            if role_obj and user_id:
                keycloak_admin.assign_realm_roles(user_id, roles=[role_obj])

            if invitation.target_id and user_id:
                keycloak_admin.group_user_add(user_id=user_id, group_id=invitation.target_id)
                if invitation.invited_role == 'team_admin':
                    group_details = keycloak_admin.get_group(str(invitation.target_id))
                    if 'attributes' not in group_details:
                        group_details['attributes'] = {}
                    group_details['attributes']['team_admin'] = [
                        f"{first_name} {last_name}",
                        username,
                        invitation.invited_email,
                        user_id,
                    ]
                    keycloak_admin.update_group(group_id=str(invitation.target_id), payload=group_details)
        except Exception:
            logger.exception('Failed to provision user for invitation %s', invitation.id)
            cleanup_id = user_id or keycloak_admin.get_user_id(username)
            if cleanup_id:
                try:
                    keycloak_admin.delete_user(cleanup_id)
                except Exception:
                    logger.exception('Failed to clean up partially created user %s', cleanup_id)
            UserInvitation.objects.filter(pk=invitation.pk).update(status=UserInvitation.STATUS_PENDING)
            return Response(
                {'error': 'Failed to create account. Please try again.'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        if invitation.invited_role == 'team_admin' and user_id:
            audit_logger.log_event(
                event_type='TEAM_ADMIN_ACCOUNT_ACTIVATED',
                resource_type='user',
                resource_id=user_id,
                user_id=user_id,
                metadata={
                    'email': invitation.invited_email,
                    'target_id': str(invitation.target_id) if invitation.target_id else None,
                },
            )
        audit_logger.log_invitation_accepted(
            invitation_id=invitation.id,
            user_id=user_id,
            metadata={
                'invited_email': invitation.invited_email,
                'invited_role': invitation.invited_role,
                'username': username,
            },
        )

        return Response({'message': 'Account created successfully.'}, status=status.HTTP_201_CREATED)

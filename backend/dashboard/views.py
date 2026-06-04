import logging
from datetime import date, timedelta
from calendar import monthrange

from django.db.models import Q
from django.utils import timezone
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import permissions, status

from access_request.models import AccessRequest
from audit_log.models import AuditLog
from invitations.models import UserInvitation
from utils.keycloak_auth import get_keycloak_admin, get_current_user, retrieve_current_user_id
from .models import MonthlyPlatformSnapshot, MonthlyOrgSnapshot

logger = logging.getLogger(__name__)


class IsSuperAdmin(permissions.BasePermission):
    def has_permission(self, request, view):
        try:
            user = get_current_user(request)
            return 'super_admin' in user.get('roles', [])
        except Exception:
            return False


class DashboardStatsView(APIView):
    permission_classes = [IsSuperAdmin]

    def get(self, request):
        try:
            keycloak_admin = get_keycloak_admin()

            all_groups = keycloak_admin.get_groups()
            org_count = sum(1 for g in all_groups if g.get('path', '').count('/') == 1)

            all_users = keycloak_admin.get_users({})
            user_count = sum(1 for u in all_users if u.get('enabled', False))

            try:
                org_admin_role = keycloak_admin.get_realm_role('organization_admin')
                org_admins = keycloak_admin.get_realm_role_members('organization_admin')
                admin_count = len(org_admins)
            except Exception:
                admin_count = 0

            pending_count = AccessRequest.objects.filter(status='PENDING').count()

            return Response({
                'org_count': org_count,
                'user_count': user_count,
                'admin_count': admin_count,
                'pending_count': pending_count,
            })
        except Exception as e:
            logger.error(f"DashboardStatsView error: {e}")
            return Response({'error': 'Failed to fetch dashboard stats'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class DashboardMonthlyStatsView(APIView):
    permission_classes = [IsSuperAdmin]

    def get(self, request):
        try:
            months_count = min(int(request.query_params.get('months', 12)), 24)
        except (ValueError, TypeError):
            months_count = 12

        today = date.today()

        month_keys = []
        y, m = today.year, today.month
        for _ in range(months_count):
            month_keys.append((y, m))
            m -= 1
            if m == 0:
                m = 12
                y -= 1
        month_keys.reverse()

        try:
            keycloak_admin = get_keycloak_admin()
            all_groups = keycloak_admin.get_groups()
            live_org_count = sum(1 for g in all_groups if g.get('path', '').count('/') == 1)
            all_users = keycloak_admin.get_users({})
            live_user_count = sum(1 for u in all_users if u.get('enabled', False))

            MonthlyPlatformSnapshot.objects.update_or_create(
                year=today.year,
                month=today.month,
                defaults={'org_count': live_org_count, 'user_count': live_user_count},
            )
        except Exception as e:
            logger.warning(f"Could not refresh current-month snapshot: {e}")

        existing = {
            (s.year, s.month): s
            for s in MonthlyPlatformSnapshot.objects.filter(
                year__gte=month_keys[0][0],
                month__gte=1,
            )
        }

        org_values = []
        user_values = []
        product_values = []
        month_labels = []

        for (yr, mo) in month_keys:
            month_labels.append(f"{yr}-{mo:02d}")

            snap = existing.get((yr, mo))
            org_values.append(snap.org_count if snap else 0)
            user_values.append(snap.user_count if snap else 0)

            # Cumulative products: created minus deleted up to end of this month
            end_of_month = date(yr, mo, monthrange(yr, mo)[1])
            end_dt = timezone.make_aware(
                timezone.datetime(end_of_month.year, end_of_month.month, end_of_month.day, 23, 59, 59)
            )
            created = AuditLog.objects.filter(
                event_type='DATA_PRODUCT_CREATED',
                timestamp__lte=end_dt,
            ).count()
            deleted = AuditLog.objects.filter(
                event_type='DATA_PRODUCT_DELETED',
                timestamp__lte=end_dt,
            ).count()
            product_values.append(max(0, created - deleted))

        return Response({
            'months': month_labels,
            'series': {
                'organisations': org_values,
                'users': user_values,
                'products': product_values,
            },
        })


SUPER_ADMIN_RELEVANT_TYPES = [
    'ORGANIZATION_CREATED',
    'USER_INVITED',
    'INVITATION_ACCEPTED',
    'USER_DISABLED',
    'USER_ENABLED',
    'USER_DELETED',
]


class DashboardRecentActivityView(APIView):
    permission_classes = [IsSuperAdmin]

    def get(self, request):
        try:
            limit = min(int(request.query_params.get('limit', 8)), 50)
        except (ValueError, TypeError):
            limit = 8

        logs = list(
            AuditLog.objects
            .filter(event_type__in=SUPER_ADMIN_RELEVANT_TYPES)
            .order_by('-timestamp')[:limit]
        )

        user_profiles = {}
        unique_ids = {str(log.user_id) for log in logs}
        if unique_ids:
            try:
                keycloak_admin = get_keycloak_admin()
                for uid in unique_ids:
                    try:
                        profile = keycloak_admin.get_user(uid)
                        first = profile.get('firstName', '')
                        last = profile.get('lastName', '')
                        user_profiles[uid] = {
                            'name': f"{first} {last}".strip() or profile.get('username', uid),
                            'email': profile.get('email', ''),
                        }
                    except Exception:
                        user_profiles[uid] = {'name': uid, 'email': ''}
            except Exception as e:
                logger.warning(f"Keycloak user batch resolve failed: {e}")

        activities = []
        for log in logs:
            uid = str(log.user_id)
            profile = user_profiles.get(uid, {'name': uid, 'email': ''})

            meta = log.metadata or {}
            resource_name = (
                meta.get('organization_name')
                or meta.get('invited_email')
                or meta.get('target_user_email')
                or meta.get('data_product_name')
                or meta.get('pipeline_name')
                or meta.get('resource_name')
                or meta.get('email')
                or ''
            )

            activities.append({
                'id': str(log.id),
                'event_type': log.event_type,
                'user_name': profile['name'],
                'user_email': profile['email'],
                'resource_type': log.resource_type,
                'resource_name': resource_name,
                'timestamp': log.timestamp.isoformat(),
                'metadata': meta,
            })

        return Response({'activities': activities})


class IsOrgAdmin(permissions.BasePermission):
    def has_permission(self, request, view):
        try:
            user = get_current_user(request)
            return 'organization_admin' in user.get('roles', [])
        except Exception:
            return False


def _resolve_org_context(keycloak_admin, user_id):
    """
    Returns (org_id, teams, member_ids) for the user's organisation.
    teams: list of full team group dicts (includes attributes for team_admin check).
    member_ids: set of str user IDs for everyone in the org (org-level members +
                all team members), used to scope the recent-activity feed.
    Returns (None, [], set()) when the user has no org group.
    """
    user_groups = keycloak_admin.get_user_groups(user_id)
    org_stub = next(
        (g for g in user_groups if g.get('path', '').count('/') == 1),
        None,
    )
    if not org_stub:
        return None, [], set()

    org_id = org_stub['id']
    # get_group() returns the group with subGroups (direct children)
    full_org = keycloak_admin.get_group(org_id)
    team_stubs = full_org.get('subGroups', [])

    # Include org-level members (org admin and any direct org group members)
    member_ids = {str(m['id']) for m in keycloak_admin.get_group_members(org_id)}

    teams = []
    for stub in team_stubs:
        # Fetch each team individually to get full data (attributes, etc.)
        full_team = keycloak_admin.get_group(stub['id'])
        teams.append(full_team)
        for m in keycloak_admin.get_group_members(stub['id']):
            member_ids.add(str(m['id']))

    return org_id, teams, member_ids


class OrgDashboardStatsView(APIView):
    permission_classes = [IsOrgAdmin]

    def get(self, request):
        try:
            user_id = retrieve_current_user_id(request)
            if not user_id:
                return Response({'error': 'Unauthorized'}, status=status.HTTP_401_UNAUTHORIZED)

            keycloak_admin = get_keycloak_admin()
            org_id, teams, member_ids = _resolve_org_context(keycloak_admin, user_id)

            if not org_id:
                return Response({'error': 'No organisation found for this user'}, status=status.HTTP_404_NOT_FOUND)

            team_count = len(teams)
            member_count = len(member_ids)
            team_admin_count = sum(
                1 for t in teams if t.get('attributes', {}).get('team_admin')
            )

            team_ids = [t['id'] for t in teams]
            target_ids = [org_id] + team_ids
            pending_count = UserInvitation.objects.filter(
                target_id__in=target_ids,
                status=UserInvitation.STATUS_PENDING,
            ).count()

            return Response({
                'team_count': team_count,
                'member_count': member_count,
                'pending_count': pending_count,
                'team_admin_count': team_admin_count,
            })
        except Exception as e:
            logger.error(f"OrgDashboardStatsView error: {e}")
            return Response({'error': 'Failed to fetch organisation stats'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class OrgDashboardMonthlyStatsView(APIView):
    permission_classes = [IsOrgAdmin]

    def get(self, request):
        try:
            months_count = min(int(request.query_params.get('months', 12)), 24)
        except (ValueError, TypeError):
            months_count = 12

        user_id = retrieve_current_user_id(request)
        if not user_id:
            return Response({'error': 'Unauthorized'}, status=status.HTTP_401_UNAUTHORIZED)

        today = date.today()
        month_keys = []
        y, m = today.year, today.month
        for _ in range(months_count):
            month_keys.append((y, m))
            m -= 1
            if m == 0:
                m = 12
                y -= 1
        month_keys.reverse()

        org_id = None
        target_ids = []
        try:
            keycloak_admin = get_keycloak_admin()
            org_id, teams, member_ids = _resolve_org_context(keycloak_admin, user_id)

            if not org_id:
                return Response({'error': 'No organisation found for this user'}, status=status.HTTP_404_NOT_FOUND)

            live_team_count = len(teams)
            live_member_count = len(member_ids)

            team_ids = [t['id'] for t in teams]
            target_ids = [org_id] + team_ids
            live_invitation_count = UserInvitation.objects.filter(
                target_id__in=target_ids,
                created_at__year=today.year,
                created_at__month=today.month,
            ).count()

            MonthlyOrgSnapshot.objects.update_or_create(
                org_id=org_id,
                year=today.year,
                month=today.month,
                defaults={
                    'team_count': live_team_count,
                    'member_count': live_member_count,
                    'invitation_count': live_invitation_count,
                },
            )
        except Exception as e:
            logger.warning(f"Could not refresh current-month org snapshot: {e}")

        existing = {}
        if org_id:
            existing = {
                (s.year, s.month): s
                for s in MonthlyOrgSnapshot.objects.filter(
                    org_id=org_id,
                    year__gte=month_keys[0][0],
                )
            }

        team_values = []
        member_values = []
        invitation_values = []
        month_labels = []

        for (yr, mo) in month_keys:
            month_labels.append(f"{yr}-{mo:02d}")
            snap = existing.get((yr, mo))
            team_values.append(snap.team_count if snap else 0)
            member_values.append(snap.member_count if snap else 0)
            if snap:
                invitation_values.append(snap.invitation_count)
            else:
                try:
                    count = UserInvitation.objects.filter(
                        target_id__in=target_ids,
                        created_at__year=yr,
                        created_at__month=mo,
                    ).count() if target_ids else 0
                except Exception:
                    count = 0
                invitation_values.append(count)

        return Response({
            'months': month_labels,
            'series': {
                'teams': team_values,
                'members': member_values,
                'invitations': invitation_values,
            },
        })


class OrgDashboardRecentActivityView(APIView):
    permission_classes = [IsOrgAdmin]

    def get(self, request):
        try:
            limit = min(int(request.query_params.get('limit', 8)), 50)
        except (ValueError, TypeError):
            limit = 8

        try:
            user_id = retrieve_current_user_id(request)
            if not user_id:
                return Response({'error': 'Unauthorized'}, status=status.HTTP_401_UNAUTHORIZED)

            keycloak_admin = get_keycloak_admin()
            org_id, teams, member_ids = _resolve_org_context(keycloak_admin, user_id)

            if not org_id:
                return Response({'activities': []})
        except Exception as e:
            logger.error(f"OrgDashboardRecentActivityView setup error: {e}")
            return Response({'error': 'Failed to fetch recent activity'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        team_ids_list = [t['id'] for t in teams]

        logs = list(
            AuditLog.objects.filter(
                Q(user_id__in=member_ids)
                | Q(
                    event_type='TEAM_CREATED',
                    metadata__organization_id=str(org_id),
                )
                | Q(
                    event_type__in=['TEAM_ADMIN_INVITED', 'TEAM_ADMIN_ACCOUNT_ACTIVATED'],
                    metadata__target_id__in=team_ids_list,
                )
            )
            .distinct()
            .order_by('-timestamp')[:limit]
        )

        user_profiles = {}
        unique_ids = {str(log.user_id) for log in logs}
        if unique_ids:
            try:
                for uid in unique_ids:
                    try:
                        profile = keycloak_admin.get_user(uid)
                        first = profile.get('firstName', '')
                        last = profile.get('lastName', '')
                        user_profiles[uid] = {
                            'name': f"{first} {last}".strip() or profile.get('username', uid),
                            'email': profile.get('email', ''),
                        }
                    except Exception:
                        user_profiles[uid] = {'name': uid, 'email': ''}
            except Exception as e:
                logger.warning(f"Keycloak user batch resolve failed: {e}")

        activities = []
        for log in logs:
            uid = str(log.user_id)
            profile = user_profiles.get(uid, {'name': uid, 'email': ''})
            meta = log.metadata or {}
            resource_name = (
                meta.get('team_name')
                or meta.get('data_product_name')
                or meta.get('organization_name')
                or meta.get('pipeline_name')
                or meta.get('resource_name')
                or meta.get('email')
                or ''
            )
            activities.append({
                'id': str(log.id),
                'event_type': log.event_type,
                'user_name': profile['name'],
                'user_email': profile['email'],
                'resource_type': log.resource_type,
                'resource_name': resource_name,
                'timestamp': log.timestamp.isoformat(),
                'metadata': meta,
            })

        return Response({'activities': activities})

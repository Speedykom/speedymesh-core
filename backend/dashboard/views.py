import logging
from datetime import date, timedelta
from calendar import monthrange

from django.utils import timezone
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import permissions, status

from access_request.models import AccessRequest
from audit_log.models import AuditLog
from utils.keycloak_auth import get_keycloak_admin, get_current_user
from .models import MonthlyPlatformSnapshot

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

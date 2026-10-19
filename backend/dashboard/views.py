import logging
from calendar import monthrange
from datetime import date, timedelta
from uuid import UUID

from django.db.models import Q
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from access_request.models import AccessRequest
from audit_log.models import AuditLog
from data_product.models import DataProduct, ValidationResult
from invitations.models import UserInvitation
from pipeline.models import Pipeline
from utils.keycloak_auth import get_current_user, get_keycloak_admin, retrieve_current_user_id

from .models import MonthlyOrgSnapshot

logger = logging.getLogger(__name__)

# Event types surfaced in the super-admin activity feed (governance/account events).
SUPER_ADMIN_EVENT_TYPES = [
    "ORGANIZATION_CREATED",
    "USER_INVITED",
    "INVITATION_ACCEPTED",
    "USER_DEACTIVATED",
    "USER_REACTIVATED",
    "USER_DELETED",
    "ORGANIZATION_DELETED",
    "TEAM_DELETED",
    "PIPELINE_CREATED",
    "PIPELINE_DELETED",
    "DATA_PRODUCT_CREATED",
    "DATA_PRODUCT_DELETED",
]

# Data-scope event types excluded from the org-admin activity feed.
DATA_SCOPE_EVENT_TYPES = [
    "DATA_PRODUCT_CREATED",
    "DATA_PRODUCT_DELETED",
    "DATA_PRODUCT_DOWNLOADED",
    "PIPELINE_CREATED",
    "PIPELINE_DELETED",
    "DATA_CONTRACT_CREATED",
    "DATA_CONTRACT_DELETED",
]

# Default page size when a client omits ?limit=, and the hard server-side cap.
DEFAULT_ACTIVITY_LIMIT = 8
MAX_ACTIVITY_LIMIT = 50


def _parse_pagination(request):
    """Parse ?limit= and ?offset= for the activity feeds.

    limit is capped at MAX_ACTIVITY_LIMIT; offset is floored at 0. Both fall
    back to safe defaults on malformed input.
    """
    try:
        limit = min(int(request.query_params.get("limit", DEFAULT_ACTIVITY_LIMIT)), MAX_ACTIVITY_LIMIT)
    except (ValueError, TypeError):
        limit = DEFAULT_ACTIVITY_LIMIT
    try:
        offset = max(int(request.query_params.get("offset", 0)), 0)
    except (ValueError, TypeError):
        offset = 0
    return limit, offset


class IsSuperAdmin(permissions.BasePermission):
    def has_permission(self, request, view):
        try:
            user = get_current_user(request)
            return "super_admin" in user.get("roles", [])
        except Exception:
            return False


class DashboardStatsView(APIView):
    keycloak_scopes = {"GET": "dashboard:read"}
    permission_classes = [IsSuperAdmin]

    def get(self, request):
        try:
            keycloak_admin = get_keycloak_admin()

            all_groups = keycloak_admin.get_groups()
            org_count = sum(1 for g in all_groups if g.get("path", "").count("/") == 1)

            # Realm-wide headcount across all roles — intentionally broader than the
            # Accounts page, which lists org admins only for a super_admin viewer.
            all_users = keycloak_admin.get_users({})
            user_count = sum(1 for u in all_users if u.get("enabled", False))

            try:
                keycloak_admin.get_realm_role("organization_admin")
                org_admins = keycloak_admin.get_realm_role_members("organization_admin")
                admin_count = len(org_admins)
            except Exception:
                admin_count = 0

            pending_count = UserInvitation.objects.filter(
                invited_role="organization_admin",
                status=UserInvitation.STATUS_PENDING,
            ).count()

            return Response(
                {
                    "org_count": org_count,
                    "user_count": user_count,
                    "admin_count": admin_count,
                    "pending_count": pending_count,
                }
            )
        except Exception as e:
            logger.error(f"DashboardStatsView error: {e}")
            return Response({"error": "Failed to fetch dashboard stats"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class DashboardMonthlyStatsView(APIView):
    keycloak_scopes = {"GET": "dashboard:read"}
    permission_classes = [IsSuperAdmin]

    def get(self, request):
        try:
            months_count = min(int(request.query_params.get("months", 12)), 24)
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

        org_values = []
        user_values = []
        product_values = []
        month_labels = []

        for yr, mo in month_keys:
            month_labels.append(f"{yr}-{mo:02d}")

            end_of_month = date(yr, mo, monthrange(yr, mo)[1])
            end_dt = timezone.make_aware(
                timezone.datetime(end_of_month.year, end_of_month.month, end_of_month.day, 23, 59, 59)
            )

            # Cumulative organisations created up to end of this month
            org_values.append(
                AuditLog.objects.filter(
                    event_type="ORGANIZATION_CREATED",
                    timestamp__lte=end_dt,
                ).count()
            )

            # Cumulative users: accepted invitations minus deletions up to end of this month
            users_joined = AuditLog.objects.filter(
                event_type="INVITATION_ACCEPTED",
                timestamp__lte=end_dt,
            ).count()
            users_deleted = AuditLog.objects.filter(
                event_type="USER_DELETED",
                timestamp__lte=end_dt,
            ).count()
            user_values.append(max(0, users_joined - users_deleted))

            # Cumulative products: created minus deleted up to end of this month
            created = AuditLog.objects.filter(
                event_type="DATA_PRODUCT_CREATED",
                timestamp__lte=end_dt,
            ).count()
            deleted = AuditLog.objects.filter(
                event_type="DATA_PRODUCT_DELETED",
                timestamp__lte=end_dt,
            ).count()
            product_values.append(max(0, created - deleted))

        return Response(
            {
                "months": month_labels,
                "series": {
                    "organisations": org_values,
                    "users": user_values,
                    "products": product_values,
                },
            }
        )


class DashboardRecentActivityView(APIView):
    keycloak_scopes = {"GET": "dashboard:read"}
    permission_classes = [IsSuperAdmin]

    def get(self, request):
        limit, offset = _parse_pagination(request)

        base_qs = AuditLog.objects.filter(event_type__in=SUPER_ADMIN_EVENT_TYPES).order_by("-timestamp")
        total_count = base_qs.count()
        logs = list(base_qs[offset : offset + limit])

        user_profiles = {}
        unique_ids = {str(log.user_id) for log in logs}
        if unique_ids:
            try:
                keycloak_admin = get_keycloak_admin()
                for uid in unique_ids:
                    try:
                        profile = keycloak_admin.get_user(uid)
                        first = profile.get("firstName", "")
                        last = profile.get("lastName", "")
                        user_profiles[uid] = {
                            "name": f"{first} {last}".strip() or profile.get("username", uid),
                            "email": profile.get("email", ""),
                        }
                    except Exception:
                        user_profiles[uid] = {"name": uid, "email": ""}
            except Exception as e:
                logger.warning(f"Keycloak user batch resolve failed: {e}")

        activities = []
        for log in logs:
            uid = str(log.user_id)
            profile = user_profiles.get(uid, {"name": uid, "email": ""})

            meta = log.metadata or {}
            resource_name = (
                meta.get("data_product_name")
                or meta.get("organization_name")
                or meta.get("team_name")
                or meta.get("pipeline_name")
                or meta.get("resource_name")
                or meta.get("email")
                or ""
            )

            activities.append(
                {
                    "id": str(log.id),
                    "event_type": log.event_type,
                    "user_name": profile["name"],
                    "user_email": profile["email"],
                    "resource_type": log.resource_type,
                    "resource_name": resource_name,
                    "timestamp": log.timestamp.isoformat(),
                    "metadata": meta,
                }
            )

        return Response({"activities": activities, "total_count": total_count})


class IsOrgAdmin(permissions.BasePermission):
    def has_permission(self, request, view):
        try:
            user = get_current_user(request)
            return "organization_admin" in user.get("roles", [])
        except Exception:
            return False


def _resolve_org_context(keycloak_admin, user_id):
    """
    Returns (org_id, teams, member_ids, active_member_ids) for the user's organisation.
    teams: list of full team group dicts (includes attributes for team_admin check).
    member_ids: set of str user IDs for everyone in the org (org-level members +
                all team members), used to scope the recent-activity feed.
    active_member_ids: subset of member_ids for enabled users only, used for the
                "Total Organisation Members" count so a disabled user drops out of
                it the same way they drop out of the super admin's platform-wide
                user count.
    Returns (None, [], set(), set()) when the user has no org group.
    """
    user_groups = keycloak_admin.get_user_groups(user_id)
    org_stub = next(
        (g for g in user_groups if g.get("path", "").count("/") == 1),
        None,
    )
    if not org_stub:
        return None, [], set(), set()

    org_id = org_stub["id"]
    # get_group() returns the group with subGroups (direct children)
    full_org = keycloak_admin.get_group(org_id)
    team_stubs = full_org.get("subGroups", [])

    member_ids = set()
    active_member_ids = set()

    def _track(m):
        member_id = str(m["id"])
        member_ids.add(member_id)
        if m.get("enabled", False):
            active_member_ids.add(member_id)

    # Include org-level members (org admin and any direct org group members)
    for m in keycloak_admin.get_group_members(org_id):
        _track(m)

    teams = []
    for stub in team_stubs:
        # Fetch each team individually to get full data (attributes, etc.)
        full_team = keycloak_admin.get_group(stub["id"])
        teams.append(full_team)
        for m in keycloak_admin.get_group_members(stub["id"]):
            _track(m)

    return org_id, teams, member_ids, active_member_ids


class OrgDashboardStatsView(APIView):
    keycloak_scopes = {"GET": "dashboard:read"}
    permission_classes = [IsOrgAdmin]

    def get(self, request):
        try:
            user_id = retrieve_current_user_id(request)
            if not user_id:
                return Response({"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)

            keycloak_admin = get_keycloak_admin()
            org_id, teams, member_ids, active_member_ids = _resolve_org_context(keycloak_admin, user_id)

            if not org_id:
                return Response({"error": "No organisation found for this user"}, status=status.HTTP_404_NOT_FOUND)

            team_count = len(teams)
            # Every enabled member of the org group and its teams, across all roles —
            # intentionally broader than the Accounts page, which lists team
            # admins only for an organization_admin viewer. Disabled users are
            # excluded so this matches how the super admin's "Total Platform
            # Users" count treats disabled users.
            member_count = len(active_member_ids)
            team_admin_count = sum(1 for t in teams if t.get("attributes", {}).get("team_admin"))

            team_ids = [t["id"] for t in teams]
            target_ids = [org_id] + team_ids
            pending_count = UserInvitation.objects.filter(
                target_id__in=target_ids,
                invited_role="team_admin",
                status=UserInvitation.STATUS_PENDING,
            ).count()

            return Response(
                {
                    "team_count": team_count,
                    "member_count": member_count,
                    "pending_count": pending_count,
                    "team_admin_count": team_admin_count,
                }
            )
        except Exception as e:
            logger.error(f"OrgDashboardStatsView error: {e}")
            return Response(
                {"error": "Failed to fetch organisation stats"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class OrgDashboardMonthlyStatsView(APIView):
    keycloak_scopes = {"GET": "dashboard:read"}
    permission_classes = [IsOrgAdmin]

    def get(self, request):
        try:
            months_count = min(int(request.query_params.get("months", 12)), 24)
        except (ValueError, TypeError):
            months_count = 12

        user_id = retrieve_current_user_id(request)
        if not user_id:
            return Response({"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)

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
            org_id, teams, member_ids, active_member_ids = _resolve_org_context(keycloak_admin, user_id)

            if not org_id:
                return Response({"error": "No organisation found for this user"}, status=status.HTTP_404_NOT_FOUND)

            live_team_count = len(teams)
            # Enabled-only, to match the "Total Organisation Members" stat card.
            live_member_count = len(active_member_ids)

            team_ids = [t["id"] for t in teams]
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
                    "team_count": live_team_count,
                    "member_count": live_member_count,
                    "invitation_count": live_invitation_count,
                    "counts_disabled_users": False,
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
        member_counts_disabled_users = []
        month_labels = []

        for yr, mo in month_keys:
            month_labels.append(f"{yr}-{mo:02d}")
            snap = existing.get((yr, mo))

            end_of_month = date(yr, mo, monthrange(yr, mo)[1])
            end_dt = timezone.make_aware(
                timezone.datetime(end_of_month.year, end_of_month.month, end_of_month.day, 23, 59, 59)
            )
            team_values.append(
                AuditLog.objects.filter(
                    event_type="TEAM_CREATED",
                    metadata__organization_id=str(org_id),
                    timestamp__lte=end_dt,
                ).count()
                if org_id
                else 0
            )

            # No audit trail exists for org/team membership changes, so this can only
            # reflect the current live count — earlier months fall back to 0.
            member_values.append(snap.member_count if snap else 0)
            # True = this month's count still includes disabled users (old
            # semantics, pre-SPEED-570 or not yet backfilled). Lets the
            # frontend mark exactly where the counting definition changed,
            # instead of presenting the whole series as if it were measured
            # consistently.
            member_counts_disabled_users.append(snap.counts_disabled_users if snap else True)

            if snap:
                invitation_values.append(snap.invitation_count)
            else:
                try:
                    count = (
                        UserInvitation.objects.filter(
                            target_id__in=target_ids,
                            created_at__year=yr,
                            created_at__month=mo,
                        ).count()
                        if target_ids
                        else 0
                    )
                except Exception:
                    count = 0
                invitation_values.append(count)

        return Response(
            {
                "months": month_labels,
                "series": {
                    "teams": team_values,
                    "members": member_values,
                    "invitations": invitation_values,
                },
                "meta": {
                    # Per-month flag: true while member_count still includes
                    # disabled users, false once it doesn't. The frontend can
                    # annotate the month it flips from true to false, instead of
                    # rendering the trend as if it were measured consistently.
                    "member_counts_disabled_users": member_counts_disabled_users,
                },
            }
        )


class OrgDashboardRecentActivityView(APIView):
    keycloak_scopes = {"GET": "dashboard:read"}
    permission_classes = [IsOrgAdmin]

    def get(self, request):
        limit, offset = _parse_pagination(request)

        try:
            user_id = retrieve_current_user_id(request)
            if not user_id:
                return Response({"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)

            keycloak_admin = get_keycloak_admin()
            org_id, teams, member_ids, _ = _resolve_org_context(keycloak_admin, user_id)

            if not org_id:
                return Response({"activities": [], "total_count": 0})
        except Exception as e:
            logger.error(f"OrgDashboardRecentActivityView setup error: {e}")
            return Response({"error": "Failed to fetch recent activity"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        team_ids_list = [t["id"] for t in teams]

        base_qs = (
            AuditLog.objects.filter(
                Q(user_id__in=member_ids)
                | Q(
                    event_type="TEAM_CREATED",
                    metadata__organization_id=str(org_id),
                )
                | Q(
                    event_type__in=["TEAM_ADMIN_INVITED", "TEAM_ADMIN_ACCOUNT_ACTIVATED"],
                    metadata__target_id__in=team_ids_list,
                )
            )
            .exclude(event_type__in=DATA_SCOPE_EVENT_TYPES)
            .distinct()
            .order_by("-timestamp")
        )
        total_count = base_qs.count()
        logs = list(base_qs[offset : offset + limit])

        user_profiles = {}
        unique_ids = {str(log.user_id) for log in logs}
        if unique_ids:
            try:
                for uid in unique_ids:
                    try:
                        profile = keycloak_admin.get_user(uid)
                        first = profile.get("firstName", "")
                        last = profile.get("lastName", "")
                        user_profiles[uid] = {
                            "name": f"{first} {last}".strip() or profile.get("username", uid),
                            "email": profile.get("email", ""),
                        }
                    except Exception:
                        user_profiles[uid] = {"name": uid, "email": ""}
            except Exception as e:
                logger.warning(f"Keycloak user batch resolve failed: {e}")

        activities = []
        for log in logs:
            uid = str(log.user_id)
            profile = user_profiles.get(uid, {"name": uid, "email": ""})
            meta = log.metadata or {}
            resource_name = (
                meta.get("team_name")
                or meta.get("data_product_name")
                or meta.get("organization_name")
                or meta.get("pipeline_name")
                or meta.get("resource_name")
                or meta.get("email")
                or ""
            )
            activities.append(
                {
                    "id": str(log.id),
                    "event_type": log.event_type,
                    "user_name": profile["name"],
                    "user_email": profile["email"],
                    "resource_type": log.resource_type,
                    "resource_name": resource_name,
                    "timestamp": log.timestamp.isoformat(),
                    "metadata": meta,
                }
            )

        return Response({"activities": activities, "total_count": total_count})


class IsTeamAdmin(permissions.BasePermission):
    def has_permission(self, request, view):
        try:
            user = get_current_user(request)
            return "team_admin" in user.get("roles", [])
        except Exception:
            return False


def _resolve_team_context(keycloak_admin, user_id):
    """
    Returns (team_id, member_ids, active_member_ids) for the team admin's team.
    active_member_ids: subset of member_ids for enabled users only, used for the
    "Total Team Members" count so a disabled user drops out of it the same way
    they drop out of the super admin's platform-wide user count.
    """
    user_groups = keycloak_admin.get_user_groups(user_id)
    team_stub = next((g for g in user_groups if g.get("path", "").count("/") > 1), None)
    if not team_stub:
        return None, set(), set()
    team_id = team_stub["id"]
    member_ids = set()
    active_member_ids = set()
    for m in keycloak_admin.get_group_members(team_id):
        member_id = str(m["id"])
        member_ids.add(member_id)
        if m.get("enabled", False):
            active_member_ids.add(member_id)
    member_ids.add(str(user_id))
    active_member_ids.add(str(user_id))
    return team_id, member_ids, active_member_ids


class TeamDashboardStatsView(APIView):
    keycloak_scopes = {"GET": "dashboard:read"}
    permission_classes = [IsTeamAdmin]

    def get(self, request):
        try:
            user_id = retrieve_current_user_id(request)
            if not user_id:
                return Response({"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)

            keycloak_admin = get_keycloak_admin()
            team_id, member_ids, active_member_ids = _resolve_team_context(keycloak_admin, user_id)

            if not team_id:
                return Response({"error": "No team found for this user"}, status=status.HTTP_404_NOT_FOUND)

            try:
                member_uuids = [UUID(m) for m in member_ids]
            except Exception:
                member_uuids = []

            pipeline_count = Pipeline.objects.filter(owner_id__in=member_uuids).count()
            data_product_count = DataProduct.objects.filter(team__contains={"id": team_id}).count()

            try:
                created_dc_ids = set(
                    AuditLog.objects.filter(
                        event_type="DATA_CONTRACT_CREATED",
                        user_id__in=member_uuids,
                    ).values_list("resource_id", flat=True)
                )
                deleted_dc_ids = set(
                    AuditLog.objects.filter(
                        event_type="DATA_CONTRACT_DELETED",
                        user_id__in=member_uuids,
                    ).values_list("resource_id", flat=True)
                )
                data_contract_count = len(created_dc_ids - deleted_dc_ids)
            except Exception:
                data_contract_count = 0

            pending_access_requests = AccessRequest.objects.filter(resource_team=team_id, status="PENDING").count()

            pending_invitations = UserInvitation.objects.filter(
                target_id=team_id,
                invited_role="standard_user",
                status=UserInvitation.STATUS_PENDING,
            ).count()

            try:
                seven_days_ago = timezone.now() - timedelta(days=7)
                pipeline_failures = Pipeline.objects.filter(
                    owner_id__in=member_uuids,
                    updated_at__gte=seven_days_ago,
                    check_status="failed",
                ).count()
            except Exception:
                pipeline_failures = 0

            try:
                team_dp_ids = list(
                    DataProduct.objects.filter(team__contains={"id": team_id}).values_list("id", flat=True)
                )
                products_with_errors = (
                    ValidationResult.objects.filter(
                        data_product_id__in=team_dp_ids,
                        result="failed",
                    )
                    .values("data_product_id")
                    .distinct()
                    .count()
                )
            except Exception:
                products_with_errors = 0

            inbound_requests = AccessRequest.objects.filter(resource_team=team_id).count()
            outbound_requests = AccessRequest.objects.filter(requester_team=team_id).count()
            # Every enabled member of the team group, across all roles —
            # intentionally broader than the Accounts page, which lists standard
            # users only for a team_admin viewer. Disabled users are excluded so
            # this matches how the super admin's "Total Platform Users" count
            # treats disabled users.
            team_member_count = len(active_member_ids)

            return Response(
                {
                    "pipeline_count": pipeline_count,
                    "data_product_count": data_product_count,
                    "data_contract_count": data_contract_count,
                    "pending_access_requests": pending_access_requests,
                    "pending_invitations": pending_invitations,
                    "pipeline_failures": pipeline_failures,
                    "products_with_errors": products_with_errors,
                    "inbound_requests": inbound_requests,
                    "outbound_requests": outbound_requests,
                    "team_member_count": team_member_count,
                }
            )
        except Exception as e:
            logger.error(f"TeamDashboardStatsView error: {e}")
            return Response(
                {"error": "Failed to fetch team dashboard stats"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class TeamDashboardMonthlyStatsView(APIView):
    keycloak_scopes = {"GET": "dashboard:read"}
    permission_classes = [IsTeamAdmin]

    def get(self, request):
        try:
            months_count = min(int(request.query_params.get("months", 12)), 24)
        except (ValueError, TypeError):
            months_count = 12

        user_id = retrieve_current_user_id(request)
        if not user_id:
            return Response({"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)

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
            team_id, member_ids, _ = _resolve_team_context(keycloak_admin, user_id)
            if not team_id:
                return Response({"error": "No team found for this user"}, status=status.HTTP_404_NOT_FOUND)
            try:
                member_uuids = [UUID(mid) for mid in member_ids]
            except Exception:
                member_uuids = []
        except Exception as e:
            logger.error(f"TeamDashboardMonthlyStatsView setup error: {e}")
            return Response(
                {"error": "Failed to fetch team monthly stats"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

        pipeline_values = []
        product_values = []
        contract_values = []
        month_labels = []

        for yr, mo in month_keys:
            month_labels.append(f"{yr}-{mo:02d}")
            end_of_month = date(yr, mo, monthrange(yr, mo)[1])
            end_dt = timezone.make_aware(
                timezone.datetime(end_of_month.year, end_of_month.month, end_of_month.day, 23, 59, 59)
            )

            pipeline_count = Pipeline.objects.filter(
                owner_id__in=member_uuids,
                created__lte=end_dt,
            ).count()
            pipeline_values.append(pipeline_count)

            dp_created = AuditLog.objects.filter(
                event_type="DATA_PRODUCT_CREATED",
                user_id__in=member_uuids,
                timestamp__lte=end_dt,
            ).count()
            dp_deleted = AuditLog.objects.filter(
                event_type="DATA_PRODUCT_DELETED",
                user_id__in=member_uuids,
                timestamp__lte=end_dt,
            ).count()
            product_values.append(max(0, dp_created - dp_deleted))

            dc_created = AuditLog.objects.filter(
                event_type="DATA_CONTRACT_CREATED",
                user_id__in=member_uuids,
                timestamp__lte=end_dt,
            ).count()
            dc_deleted = AuditLog.objects.filter(
                event_type="DATA_CONTRACT_DELETED",
                user_id__in=member_uuids,
                timestamp__lte=end_dt,
            ).count()
            contract_values.append(max(0, dc_created - dc_deleted))

        return Response(
            {
                "months": month_labels,
                "series": {
                    "pipeline_runs": pipeline_values,
                    "products": product_values,
                    "contracts": contract_values,
                },
            }
        )


class TeamDashboardRecentActivityView(APIView):
    keycloak_scopes = {"GET": "dashboard:read"}
    permission_classes = [IsTeamAdmin]

    def get(self, request):
        limit, offset = _parse_pagination(request)

        try:
            user_id = retrieve_current_user_id(request)
            if not user_id:
                return Response({"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)

            keycloak_admin = get_keycloak_admin()
            team_id, member_ids, _ = _resolve_team_context(keycloak_admin, user_id)

            if not team_id:
                return Response({"activities": [], "total_count": 0})
        except Exception as e:
            logger.error(f"TeamDashboardRecentActivityView setup error: {e}")
            return Response({"error": "Failed to fetch recent activity"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        base_qs = AuditLog.objects.filter(user_id__in=member_ids).order_by("-timestamp")
        total_count = base_qs.count()
        logs = list(base_qs[offset : offset + limit])

        team_user_profiles = {}
        team_unique_ids = {str(log.user_id) for log in logs}
        if team_unique_ids:
            try:
                for uid in team_unique_ids:
                    try:
                        profile = keycloak_admin.get_user(uid)
                        first = profile.get("firstName", "")
                        last = profile.get("lastName", "")
                        team_user_profiles[uid] = {
                            "name": f"{first} {last}".strip() or profile.get("username", uid),
                            "email": profile.get("email", ""),
                        }
                    except Exception:
                        team_user_profiles[uid] = {"name": uid, "email": ""}
            except Exception as e:
                logger.warning(f"Keycloak user batch resolve failed: {e}")

        team_activities = []
        for log in logs:
            uid = str(log.user_id)
            profile = team_user_profiles.get(uid, {"name": uid, "email": ""})
            meta = log.metadata or {}
            resource_name = (
                meta.get("data_product_name")
                or meta.get("organization_name")
                or meta.get("pipeline_name")
                or meta.get("resource_name")
                or meta.get("email")
                or ""
            )
            team_activities.append(
                {
                    "id": str(log.id),
                    "event_type": log.event_type,
                    "user_name": profile["name"],
                    "user_email": profile["email"],
                    "resource_type": log.resource_type,
                    "resource_name": resource_name,
                    "timestamp": log.timestamp.isoformat(),
                    "metadata": meta,
                }
            )

        return Response({"activities": team_activities, "total_count": total_count})


class TeamInboundAccessRequestsView(APIView):
    keycloak_scopes = {"GET": "dashboard:read"}
    permission_classes = [IsTeamAdmin]

    def get(self, request):
        try:
            user_id = retrieve_current_user_id(request)
            if not user_id:
                return Response({"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)

            keycloak_admin = get_keycloak_admin()
            team_id, _, _ = _resolve_team_context(keycloak_admin, user_id)

            if not team_id:
                return Response({"requests": []})

            qs = list(AccessRequest.objects.filter(resource_team=team_id).order_by("-created_at")[:20])

            requester_profiles = {}
            for req in qs:
                uid = req.requester
                if uid and uid not in requester_profiles:
                    try:
                        profile = keycloak_admin.get_user(uid)
                        first = profile.get("firstName", "")
                        last = profile.get("lastName", "")
                        requester_profiles[uid] = {
                            "name": f"{first} {last}".strip() or profile.get("username", uid),
                            "email": profile.get("email", uid),
                        }
                    except Exception:
                        requester_profiles[uid] = {"name": uid, "email": uid}

            result = []
            for req in qs:
                profile = requester_profiles.get(req.requester, {"name": req.requester, "email": req.requester})
                result.append(
                    {
                        "id": str(req.id),
                        "requester": profile["email"],
                        "requester_name": profile["name"],
                        "resource_name": req.resource_name,
                        "requester_team_name": req.requester_team_name or "",
                        "status": req.status,
                        "created_at": req.created_at.isoformat(),
                    }
                )

            return Response({"requests": result})
        except Exception as e:
            logger.error(f"TeamInboundAccessRequestsView error: {e}")
            return Response(
                {"error": "Failed to fetch inbound access requests"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class IsAuthenticatedUser(permissions.BasePermission):
    def has_permission(self, request, view):
        try:
            user = get_current_user(request)
            return bool(user)
        except Exception:
            return False


class UserDashboardStatsView(APIView):
    keycloak_scopes = {"GET": "dashboard:read"}
    permission_classes = [IsAuthenticatedUser]

    def get(self, request):
        try:
            user_id = retrieve_current_user_id(request)
            if not user_id:
                return Response({"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)

            user_uuid = UUID(user_id)
            user_id_str = str(user_id)

            my_data_products = DataProduct.objects.filter(
                team__members__contains=[{"role": "owner", "id": user_id_str}]
            ).count()

            active_pipelines = Pipeline.objects.filter(owner_id=user_uuid).count()
            pending_requests = AccessRequest.objects.filter(requester=user_id_str, status="PENDING").count()
            access_granted = AccessRequest.objects.filter(requester=user_id_str, status="APPROVED").count()
            requests_declined = AccessRequest.objects.filter(requester=user_id_str, status="DENIED").count()
            products_in_hub = DataProduct.objects.count()

            return Response(
                {
                    "my_data_products": my_data_products,
                    "products_can_access": access_granted,
                    "pending_access_requests": pending_requests,
                    "active_pipelines": active_pipelines,
                    "access_granted": access_granted,
                    "requests_declined": requests_declined,
                    "products_in_hub": products_in_hub,
                }
            )
        except Exception as e:
            logger.error(f"UserDashboardStatsView error: {e}")
            return Response(
                {"error": "Failed to fetch user dashboard stats"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class UserDashboardMonthlyStatsView(APIView):
    keycloak_scopes = {"GET": "dashboard:read"}
    permission_classes = [IsAuthenticatedUser]

    def get(self, request):
        try:
            months_count = min(int(request.query_params.get("months", 12)), 24)
        except (ValueError, TypeError):
            months_count = 12

        user_id = retrieve_current_user_id(request)
        if not user_id:
            return Response({"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)

        try:
            user_uuid = UUID(user_id)
            user_id_str = str(user_id)
        except Exception as e:
            logger.error(f"UserDashboardMonthlyStatsView UUID error: {e}")
            return Response({"error": "Invalid user ID"}, status=status.HTTP_400_BAD_REQUEST)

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

        product_values = []
        pipeline_values = []
        request_values = []
        month_labels = []

        for yr, mo in month_keys:
            month_labels.append(f"{yr}-{mo:02d}")
            end_of_month = date(yr, mo, monthrange(yr, mo)[1])
            end_dt = timezone.make_aware(
                timezone.datetime(end_of_month.year, end_of_month.month, end_of_month.day, 23, 59, 59)
            )

            dp_created = AuditLog.objects.filter(
                event_type="DATA_PRODUCT_CREATED",
                user_id=user_uuid,
                timestamp__lte=end_dt,
            ).count()
            dp_deleted = AuditLog.objects.filter(
                event_type="DATA_PRODUCT_DELETED",
                user_id=user_uuid,
                timestamp__lte=end_dt,
            ).count()
            product_values.append(max(0, dp_created - dp_deleted))

            pipeline_count = Pipeline.objects.filter(
                owner_id=user_uuid,
                created__lte=end_dt,
            ).count()
            pipeline_values.append(pipeline_count)

            requests_count = AccessRequest.objects.filter(
                requester=user_id_str,
                created_at__lte=end_dt,
            ).count()
            request_values.append(requests_count)

        return Response(
            {
                "months": month_labels,
                "series": {
                    "my_products": product_values,
                    "pipeline_runs": pipeline_values,
                    "requests_sent": request_values,
                },
            }
        )


class UserDashboardRecentActivityView(APIView):
    keycloak_scopes = {"GET": "dashboard:read"}
    permission_classes = [IsAuthenticatedUser]

    def get(self, request):
        limit, offset = _parse_pagination(request)

        user_id = retrieve_current_user_id(request)
        if not user_id:
            return Response({"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)

        try:
            user_uuid = UUID(user_id)
        except Exception as e:
            logger.error(f"UserDashboardRecentActivityView UUID error: {e}")
            return Response({"error": "Invalid user ID"}, status=status.HTTP_400_BAD_REQUEST)

        base_qs = AuditLog.objects.filter(user_id=user_uuid).order_by("-timestamp")
        total_count = base_qs.count()
        logs = list(base_qs[offset : offset + limit])

        user_profile = {"name": str(user_id), "email": ""}
        if logs:
            try:
                keycloak_admin = get_keycloak_admin()
                profile = keycloak_admin.get_user(str(user_id))
                first = profile.get("firstName", "")
                last = profile.get("lastName", "")
                user_profile = {
                    "name": f"{first} {last}".strip() or profile.get("username", str(user_id)),
                    "email": profile.get("email", ""),
                }
            except Exception:
                pass

        activities = []
        for log in logs:
            meta = log.metadata or {}
            resource_name = (
                meta.get("data_product_name")
                or meta.get("organization_name")
                or meta.get("pipeline_name")
                or meta.get("resource_name")
                or meta.get("email")
                or ""
            )
            activities.append(
                {
                    "id": str(log.id),
                    "event_type": log.event_type,
                    "user_name": user_profile["name"],
                    "user_email": user_profile["email"],
                    "resource_type": log.resource_type,
                    "resource_name": resource_name,
                    "timestamp": log.timestamp.isoformat(),
                    "metadata": meta,
                }
            )

        return Response({"activities": activities, "total_count": total_count})

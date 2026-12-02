import csv
import json
import logging
from datetime import datetime, timedelta
from datetime import timezone as dt_timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.db.models import Count
from django.db.models.functions import TruncDate
from django.http import HttpResponse
from django.utils import timezone
from django_filters import rest_framework as filters
from django_filters.rest_framework import DjangoFilterBackend
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework import status
from rest_framework.filters import OrderingFilter
from rest_framework.generics import ListAPIView
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from audit_log.classification import (
    CATEGORY_EVENT_TYPES,
    CATEGORY_LABELS,
    SEVERITIES,
    category_of,
    event_types_in_categories,
    event_types_with_severities,
    severity_of,
)
from audit_log.membership_cache import cached_team_context
from audit_log.people import actor_profile, display_names
from audit_log.permissions import IsAuditLogReader
from audit_log.scoping import _caller_tier, scope_queryset_for_user
from audit_log.search import search_from_request
from utils.keycloak_auth import get_current_user, get_keycloak_admin

from .models import AuditLog
from .serializers import (
    AuditLogDetailPageSerializer,
    AuditLogExportSerializer,
    AuditLogListSerializer,
    message_person_ids,
)

logger = logging.getLogger(__name__)


class AuditLogPagination(PageNumberPagination):
    """Custom pagination for audit logs"""

    page_size = 50
    page_size_query_param = "page_size"
    max_page_size = 500


class AuditLogFilter(filters.FilterSet):
    """Advanced filtering for audit logs"""

    # Date range filters
    start_date = filters.DateTimeFilter(field_name="timestamp", lookup_expr="gte")
    end_date = filters.DateTimeFilter(field_name="timestamp", lookup_expr="lte")
    date_range = filters.DateFromToRangeFilter(field_name="timestamp")

    # Text search in metadata
    metadata_search = filters.CharFilter(method="filter_metadata_search")

    # Multiple choice filters
    event_types = filters.MultipleChoiceFilter(field_name="event_type", choices=AuditLog.EVENT_TYPES)
    resource_types = filters.MultipleChoiceFilter(field_name="resource_type", choices=AuditLog.RESOURCE_TYPES)

    # What the page's filters popover offers (see classification.py)
    category = filters.MultipleChoiceFilter(choices=list(CATEGORY_LABELS.items()), method="filter_category")
    severity = filters.MultipleChoiceFilter(choices=[(value, value) for value in SEVERITIES], method="filter_severity")

    class Meta:
        model = AuditLog
        fields = {
            "user_id": ["exact", "in"],
            "resource_id": ["exact", "in"],
            "event_type": ["exact", "in"],
            "resource_type": ["exact", "in"],
            "timestamp": ["exact", "gte", "lte", "range"],
        }

    def filter_category(self, queryset, name, value):
        return queryset.filter(event_type__in=event_types_in_categories(value))

    def filter_severity(self, queryset, name, value):
        return queryset.filter(event_type__in=event_types_with_severities(value))

    def filter_metadata_search(self, queryset, name, value):
        """Search within JSON metadata field"""
        if not value:
            return queryset

        # Search for the value in JSON metadata
        return queryset.extra(where=["metadata::text ILIKE %s"], params=[f"%{value}%"])


class AuditLogListView(ListAPIView):
    """
    List audit logs with comprehensive filtering, sorting, and pagination
    """

    keycloak_scopes = {"GET": "audit-log:read"}
    queryset = AuditLog.objects.all()
    serializer_class = AuditLogListSerializer
    pagination_class = AuditLogPagination
    permission_classes = [IsAuditLogReader]
    filter_backends = [DjangoFilterBackend, OrderingFilter]
    filterset_class = AuditLogFilter
    ordering_fields = ["timestamp", "event_type", "user_id", "resource_type"]
    ordering = ["-timestamp"]  # Default ordering by newest first

    def get_queryset(self):
        user = get_current_user(self.request)
        keycloak_admin = get_keycloak_admin()
        scoped = scope_queryset_for_user(super().get_queryset(), user, keycloak_admin)
        return search_from_request(scoped, self.request.query_params, keycloak_admin)

    def paginate_queryset(self, queryset):
        # Look up the names the page's messages show: once per person, not per row.
        page = super().paginate_queryset(queryset)
        if page is not None:
            person_ids = {person_id for event in page for person_id in message_person_ids(event)}
            self._names = display_names(person_ids, get_keycloak_admin())
        return page

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["names"] = getattr(self, "_names", {})
        return context

    @swagger_auto_schema(
        operation_summary="List audit logs",
        operation_description=(
            "Retrieve a paginated list of audit logs with comprehensive filtering options. "
            "Only accessible by admin users with appropriate permissions."
        ),
        manual_parameters=[
            openapi.Parameter("page", openapi.IN_QUERY, description="Page number", type=openapi.TYPE_INTEGER),
            openapi.Parameter(
                "page_size",
                openapi.IN_QUERY,
                description="Number of results per page (max 500)",
                type=openapi.TYPE_INTEGER,
            ),
            openapi.Parameter(
                "ordering",
                openapi.IN_QUERY,
                description="Order by field. Prefix with '-' for descending. Options: timestamp, event_type, user_id, resource_type",
                type=openapi.TYPE_STRING,
            ),
            openapi.Parameter(
                "search",
                openapi.IN_QUERY,
                description="Search by event, actor name, resource name or organization name",
                type=openapi.TYPE_STRING,
            ),
            openapi.Parameter(
                "search_event_type",
                openapi.IN_QUERY,
                description=(
                    "Repeatable. Event types whose title, as the page shows it, contains the search text; "
                    "their events match the search too. Unknown types are ignored."
                ),
                type=openapi.TYPE_ARRAY,
                items=openapi.Items(type=openapi.TYPE_STRING),
                collection_format="multi",
            ),
            openapi.Parameter(
                "search_category",
                openapi.IN_QUERY,
                description=(
                    "Repeatable. Categories whose name, as the page shows it, contains the search text; "
                    "their events match the search too."
                ),
                type=openapi.TYPE_ARRAY,
                items=openapi.Items(type=openapi.TYPE_STRING),
                collection_format="multi",
            ),
            openapi.Parameter("user_id", openapi.IN_QUERY, description="Filter by user ID", type=openapi.TYPE_STRING),
            openapi.Parameter(
                "resource_id", openapi.IN_QUERY, description="Filter by resource ID", type=openapi.TYPE_STRING
            ),
            openapi.Parameter(
                "event_type", openapi.IN_QUERY, description="Filter by event type", type=openapi.TYPE_STRING
            ),
            openapi.Parameter(
                "resource_type", openapi.IN_QUERY, description="Filter by resource type", type=openapi.TYPE_STRING
            ),
            openapi.Parameter(
                "start_date",
                openapi.IN_QUERY,
                description="Start date for filtering (ISO format)",
                type=openapi.TYPE_STRING,
                format="date-time",
            ),
            openapi.Parameter(
                "end_date",
                openapi.IN_QUERY,
                description="End date for filtering (ISO format)",
                type=openapi.TYPE_STRING,
                format="date-time",
            ),
            openapi.Parameter(
                "metadata_search",
                openapi.IN_QUERY,
                description="Search within metadata JSON field",
                type=openapi.TYPE_STRING,
            ),
        ],
        responses={200: AuditLogListSerializer(many=True), 403: "Forbidden - Admin access required"},
        tags=["Audit Logs"],
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


class AuditLogDetailView(APIView):
    """
    Retrieve a specific audit log entry with full details
    """

    keycloak_scopes = {"GET": "audit-log:read"}
    permission_classes = [IsAuditLogReader]

    @swagger_auto_schema(
        operation_summary="Get audit log details",
        operation_description=(
            "One audit event as the audit trail's detail view shows it: the list's fields, who did it "
            "(name and role), the organization and its readable details. The rest of the metadata is not sent."
        ),
        responses={
            200: AuditLogDetailPageSerializer(),
            403: "Forbidden - Admin access required",
            404: "Audit log not found",
        },
        tags=["Audit Logs"],
    )
    def get(self, request, log_id):
        try:
            user = get_current_user(request)
            scoped = scope_queryset_for_user(AuditLog.objects.all(), user, get_keycloak_admin())
            audit_log = scoped.get(id=log_id)
            keycloak_admin = get_keycloak_admin()
            serializer = AuditLogDetailPageSerializer(
                audit_log,
                context={
                    "names": display_names(message_person_ids(audit_log), keycloak_admin),
                    "actor_profile": actor_profile(audit_log.user_id, keycloak_admin),
                },
            )
            return Response(serializer.data)
        except AuditLog.DoesNotExist:
            return Response({"error": "Audit log not found"}, status=status.HTTP_404_NOT_FOUND)
        except Exception as e:
            logger.error(f"Error retrieving audit log {log_id}: {e}")
            return Response({"error": "Internal server error"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


CSV_COLUMNS = [
    "timestamp",
    "event",
    "event_type",
    "category",
    "severity",
    "actor_name",
    "actor_id",
    "resource_type",
    "resource_id",
]

CSV_MAX_NAME_LOOKUPS = 200

# How many events one export holds unless the caller asks for fewer or more, and
# the most it will ever hold. An export that matched more is cut, and says so in
# the headers below, which the page shows the user.
EXPORT_DEFAULT_LIMIT = 10000
EXPORT_MAX_LIMIT = 50000

# A spreadsheet runs a cell that starts with one of these as a formula, and
# actor names and emails come from users, so such a cell is made plain text.
_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def _csv_cell(value):
    text = "" if value is None else str(value)
    # Leading spaces do not stop a spreadsheet from running the formula behind them.
    runs_as_formula = text.startswith(_FORMULA_PREFIXES) or text.lstrip().startswith(_FORMULA_PREFIXES)
    return f"'{text}" if runs_as_formula else text


class AuditLogExportView(APIView):
    """
    Export audit logs as CSV (default) or JSON
    """

    keycloak_scopes = {"GET": "audit-log:read"}
    permission_classes = [IsAuditLogReader]

    @swagger_auto_schema(
        operation_summary="Export audit logs",
        operation_description=(
            "Export the audit logs the caller may see, as a CSV file of what the page shows "
            "(time, event, actor, resource). Supports the same search and filters as the list view. "
            "export_format=json returns the full records instead. A file cut at the limit says so in "
            "X-Audit-Export-Limit, X-Audit-Export-Total and X-Audit-Export-Truncated."
        ),
        manual_parameters=[
            openapi.Parameter(
                "export_format",
                openapi.IN_QUERY,
                description="csv (default) or json",
                type=openapi.TYPE_STRING,
            ),
            openapi.Parameter(
                "search",
                openapi.IN_QUERY,
                description="Search by event, actor name, resource name or organization name",
                type=openapi.TYPE_STRING,
            ),
            openapi.Parameter(
                "search_event_type",
                openapi.IN_QUERY,
                description=(
                    "Repeatable. Event types whose title, as the page shows it, contains the search text; "
                    "their events match the search too. Unknown types are ignored."
                ),
                type=openapi.TYPE_ARRAY,
                items=openapi.Items(type=openapi.TYPE_STRING),
                collection_format="multi",
            ),
            openapi.Parameter(
                "search_category",
                openapi.IN_QUERY,
                description=(
                    "Repeatable. Categories whose name, as the page shows it, contains the search text; "
                    "their events match the search too."
                ),
                type=openapi.TYPE_ARRAY,
                items=openapi.Items(type=openapi.TYPE_STRING),
                collection_format="multi",
            ),
            openapi.Parameter("user_id", openapi.IN_QUERY, description="Filter by user ID", type=openapi.TYPE_STRING),
            openapi.Parameter(
                "resource_id", openapi.IN_QUERY, description="Filter by resource ID", type=openapi.TYPE_STRING
            ),
            openapi.Parameter(
                "event_type", openapi.IN_QUERY, description="Filter by event type", type=openapi.TYPE_STRING
            ),
            openapi.Parameter(
                "resource_type", openapi.IN_QUERY, description="Filter by resource type", type=openapi.TYPE_STRING
            ),
            openapi.Parameter(
                "start_date",
                openapi.IN_QUERY,
                description="Start date for filtering (ISO format)",
                type=openapi.TYPE_STRING,
                format="date-time",
            ),
            openapi.Parameter(
                "end_date",
                openapi.IN_QUERY,
                description="End date for filtering (ISO format)",
                type=openapi.TYPE_STRING,
                format="date-time",
            ),
            openapi.Parameter(
                "limit",
                openapi.IN_QUERY,
                description="Maximum number of records to export (default: 10000, at most 50000)",
                type=openapi.TYPE_INTEGER,
            ),
        ],
        responses={
            200: "Export file (CSV or JSON)",
            400: "Invalid parameters",
            403: "Forbidden - Admin access required",
        },
        tags=["Audit Logs"],
    )
    def get(self, request):
        try:
            export_format = request.query_params.get("export_format", "csv").lower()
            if export_format not in ("csv", "json"):
                return Response({"error": "export_format must be csv or json"}, status=status.HTTP_400_BAD_REQUEST)

            # Apply filters using the same filter class, scoped to the caller's tier
            user = get_current_user(request)
            keycloak_admin = get_keycloak_admin()
            scoped_base = scope_queryset_for_user(AuditLog.objects.all(), user, keycloak_admin)
            scoped_base = search_from_request(scoped_base, request.query_params, keycloak_admin)
            filterset = AuditLogFilter(request.query_params, queryset=scoped_base)
            if not filterset.is_valid():
                return Response(
                    {"error": "Invalid filter parameters", "details": filterset.errors},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            queryset = filterset.qs

            # Apply ordering
            ordering = request.query_params.get("ordering", "-timestamp")
            queryset = queryset.order_by(ordering)

            # Apply limit
            limit = min(int(request.query_params.get("limit", EXPORT_DEFAULT_LIMIT)), EXPORT_MAX_LIMIT)
            # Counted inside the caller's scope and the filters, before the cut, so
            # it never tells a caller how much exists beyond what they may see.
            total = queryset.count()
            queryset = queryset[:limit]

            # Generate timestamp for filename
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")

            if export_format == "json":
                response = self._export_json(queryset, timestamp)
            else:
                response = self._export_csv(queryset, timestamp, keycloak_admin)
            return self._mark_cut(response, limit, total)

        except Exception as e:
            logger.error(f"Error exporting audit logs: {e}")
            return Response({"error": "Export failed"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @staticmethod
    def _mark_cut(response, limit, total):
        """Say whether the file holds every matching event. A file cut at the
        limit looks complete, so the page reads these headers to tell the user
        (they are exposed to the browser in CORS_EXPOSE_HEADERS)."""
        response["X-Audit-Export-Limit"] = str(limit)
        response["X-Audit-Export-Total"] = str(total)
        response["X-Audit-Export-Truncated"] = "true" if total > limit else "false"
        return response

    def _export_csv(self, queryset, timestamp, keycloak_admin):
        """What the page shows for each event: when, what, who and on what.
        The event's metadata is not exported, as the list does not send it."""
        events = list(queryset)
        # Each distinct actor costs a Keycloak call, so only the first few are
        # looked up. The rest keep their id and an empty name.
        actors = list(dict.fromkeys(event.user_id for event in events))[:CSV_MAX_NAME_LOOKUPS]
        names = display_names(actors, keycloak_admin)

        response = HttpResponse(content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = f'attachment; filename="audit_logs_{timestamp}.csv"'
        response.write("﻿")  # lets Excel read the accents in names as UTF-8
        writer = csv.writer(response)
        writer.writerow(CSV_COLUMNS)
        for event in events:
            writer.writerow(
                _csv_cell(value)
                for value in (
                    event.timestamp.isoformat(),
                    event.get_event_type_display(),
                    event.event_type,
                    CATEGORY_LABELS.get(category_of(event.event_type), ""),
                    severity_of(event.event_type),
                    names.get(str(event.user_id), ""),
                    event.user_id,
                    event.get_resource_type_display(),
                    event.resource_id,
                )
            )
        return response

    def _export_json(self, queryset, timestamp):
        """Export audit logs as JSON"""
        serializer = AuditLogExportSerializer(queryset, many=True)

        response = HttpResponse(json.dumps(serializer.data, indent=2), content_type="application/json")
        response["Content-Disposition"] = f'attachment; filename="audit_logs_{timestamp}.json"'

        return response


# The chart shows at most this many days, the most recent ones.
DAILY_MAX_DAYS = 90


def viewer_zone(params):
    """The viewer's time zone, from `tz` (an IANA name such as "Africa/Nairobi").
    "Today" and the chart's days are then the viewer's calendar days, the ones
    the page's list groups events by. A missing or unknown name is UTC."""
    name = params.get("tz")
    if name:
        try:
            return ZoneInfo(name)
        except (ZoneInfoNotFoundError, ValueError, OSError):
            pass
    return dt_timezone.utc


class AuditLogStatsView(APIView):
    """
    Get audit log statistics and summary information
    """

    keycloak_scopes = {"GET": "audit-log:read"}
    permission_classes = [IsAuditLogReader]

    @swagger_auto_schema(
        operation_summary="Get audit log statistics",
        operation_description="Retrieve statistics and summary information about audit logs",
        manual_parameters=[
            openapi.Parameter(
                "days",
                openapi.IN_QUERY,
                description="Only count the last N days (default: all time)",
                type=openapi.TYPE_INTEGER,
            ),
            openapi.Parameter(
                "search",
                openapi.IN_QUERY,
                description="Same search as the list. Every list filter is accepted too.",
                type=openapi.TYPE_STRING,
            ),
            openapi.Parameter(
                "search_event_type",
                openapi.IN_QUERY,
                description=(
                    "Repeatable. Event types whose title, as the page shows it, contains the search text; "
                    "their events match the search too. Unknown types are ignored."
                ),
                type=openapi.TYPE_ARRAY,
                items=openapi.Items(type=openapi.TYPE_STRING),
                collection_format="multi",
            ),
            openapi.Parameter(
                "search_category",
                openapi.IN_QUERY,
                description=(
                    "Repeatable. Categories whose name, as the page shows it, contains the search text; "
                    "their events match the search too."
                ),
                type=openapi.TYPE_ARRAY,
                items=openapi.Items(type=openapi.TYPE_STRING),
                collection_format="multi",
            ),
            openapi.Parameter(
                "tz",
                openapi.IN_QUERY,
                description=(
                    "The viewer's IANA time zone, e.g. Africa/Nairobi. `today` and the `daily` dates "
                    "are counted in its calendar days. Default and unknown names: UTC."
                ),
                type=openapi.TYPE_STRING,
            ),
        ],
        responses={
            200: openapi.Response(
                description="Audit log statistics",
                examples={
                    "application/json": {
                        "total_logs": 1500,
                        "logs_by_event_type": {
                            "PIPELINE_CREATED": 250,
                            "DATA_PRODUCT_DOWNLOADED": 800,
                            "ACCESS_REQUEST_SUBMITTED": 450,
                        },
                        "logs_by_resource_type": {"pipeline": 300, "data_product": 900, "access_request": 300},
                        "today": 12,
                        "last_7_days": 140,
                        "top_users": [
                            {"user_id": "user123", "name": "Lukas Weber", "count": 150},
                            {"user_id": "user456", "name": None, "count": 120},
                        ],
                        "most_active": {"user_id": "user123", "name": "Lukas Weber", "count": 150},
                        "daily": [
                            {"date": "2026-10-27", "count": 12, "critical": False, "warning": True},
                            {"date": "2026-10-28", "count": 30, "critical": True, "warning": False},
                        ],
                        "date_range": None,
                    }
                },
            ),
            403: "Forbidden - Admin access required",
        },
        tags=["Audit Logs"],
    )
    def get(self, request):
        try:
            # Same pipeline as the list and export: scope to the caller's tier,
            # then the search text, then the filters.
            user = get_current_user(request)
            keycloak_admin = get_keycloak_admin()
            searched = scope_queryset_for_user(AuditLog.objects.all(), user, keycloak_admin)
            searched = search_from_request(searched, request.query_params, keycloak_admin)
            filterset = AuditLogFilter(request.query_params, queryset=searched)
            if not filterset.is_valid():
                return Response(
                    {"error": "Invalid filter parameters", "details": filterset.errors},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            now = timezone.now()
            start_date = None
            date_range = None
            if "days" in request.query_params:
                try:
                    days = int(request.query_params["days"])
                except ValueError:
                    return Response({"error": "days must be a number"}, status=status.HTTP_400_BAD_REQUEST)
                start_date = now - timedelta(days=days)
                date_range = {"start": start_date.isoformat(), "end": now.isoformat(), "days": days}

            def within_window(rows):
                return rows if start_date is None else rows.filter(timestamp__gte=start_date, timestamp__lte=now)

            queryset = within_window(filterset.qs)

            # The popover shows how many events each category holds under the
            # other filters, so the category filter itself must not narrow it.
            other_filters = request.query_params.copy()
            other_filters.pop("category", None)
            for_category_counts = within_window(AuditLogFilter(other_filters, queryset=searched).qs)
            event_type_counts = {
                row["event_type"]: row["count"]
                for row in for_category_counts.order_by().values("event_type").annotate(count=Count("id"))
            }
            logs_by_category = {
                category: sum(event_type_counts.get(event_type, 0) for event_type in event_types)
                for category, event_types in CATEGORY_EVENT_TYPES.items()
            }

            zone = viewer_zone(request.query_params)
            start_of_today = now.astimezone(zone).replace(hour=0, minute=0, second=0, microsecond=0)

            event_type_stats = {
                row["event_type"]: row["count"]
                for row in queryset.order_by().values("event_type").annotate(count=Count("id"))
            }
            resource_type_stats = {
                row["resource_type"]: row["count"]
                for row in queryset.order_by().values("resource_type").annotate(count=Count("id"))
            }

            top_users = list(
                queryset.order_by().values("user_id").annotate(count=Count("id")).order_by("-count", "user_id")[:10]
            )
            names = display_names([row["user_id"] for row in top_users], keycloak_admin)
            for row in top_users:
                row["name"] = names.get(str(row["user_id"]))

            stats = {
                "total_logs": queryset.count(),
                "today": queryset.filter(timestamp__gte=start_of_today).count(),
                "last_7_days": queryset.filter(timestamp__gte=now - timedelta(days=7)).count(),
                "logs_by_event_type": event_type_stats,
                "logs_by_category": logs_by_category,
                "logs_by_resource_type": resource_type_stats,
                "top_users": top_users,
                "most_active": self._most_active_team_member(queryset, user, keycloak_admin),
                "daily": self._daily_activity(queryset, zone),
                "date_range": date_range,
            }

            return Response(stats)

        except Exception as e:
            logger.error(f"Error generating audit log statistics: {e}")
            return Response({"error": "Failed to generate statistics"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @staticmethod
    def _daily_activity(queryset, zone):
        """One entry per day that has events, oldest first, for the activity chart.
        Days are calendar days in `zone`, the viewer's. A day is marked critical
        or warning when it holds such an event. Days without events are not
        listed: the page draws the range it asked for."""
        rows = queryset.order_by().annotate(day=TruncDate("timestamp", tzinfo=zone)).values("day", "event_type")
        days = {}
        for row in rows.annotate(count=Count("id")):
            entry = days.setdefault(
                row["day"], {"date": row["day"].isoformat(), "count": 0, "critical": False, "warning": False}
            )
            entry["count"] += row["count"]
            severity = severity_of(row["event_type"])
            if severity in ("critical", "warning"):
                entry[severity] = True
        return [days[day] for day in sorted(days)[-DAILY_MAX_DAYS:]]

    @staticmethod
    def _most_active_team_member(queryset, user, keycloak_admin):
        """The member of the caller's team with the most events in `queryset`.
        Only team admins get one; everyone else gets None."""
        if _caller_tier(user) != "team_admin":
            return None
        _, member_ids, _ = cached_team_context(keycloak_admin, user["id"])
        top = (
            queryset.filter(user_id__in=member_ids)
            .order_by()
            .values("user_id")
            .annotate(count=Count("id"))
            .order_by("-count", "user_id")
            .first()
        )
        if top is None:
            return None
        user_id = str(top["user_id"])
        return {
            "user_id": user_id,
            "name": display_names([user_id], keycloak_admin).get(user_id),
            "count": top["count"],
        }

import json
from datetime import datetime
from django.http import HttpResponse, JsonResponse
from django.db.models import Q
from rest_framework import status, permissions
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.pagination import PageNumberPagination
from django_filters import rest_framework as filters
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework.filters import OrderingFilter, SearchFilter
from rest_framework.generics import ListAPIView
from drf_yasg.utils import swagger_auto_schema
from drf_yasg import openapi
from .models import AuditLog
from .serializers import AuditLogSerializer, AuditLogListSerializer, AuditLogExportSerializer
from utils.keycloak_auth import get_current_user
import logging

logger = logging.getLogger(__name__)


class AuditLogPagination(PageNumberPagination):
    """Custom pagination for audit logs"""
    page_size = 50
    page_size_query_param = 'page_size'
    max_page_size = 500


class AuditLogFilter(filters.FilterSet):
    """Advanced filtering for audit logs"""
    
    # Date range filters
    start_date = filters.DateTimeFilter(field_name='timestamp', lookup_expr='gte')
    end_date = filters.DateTimeFilter(field_name='timestamp', lookup_expr='lte')
    date_range = filters.DateFromToRangeFilter(field_name='timestamp')
    
    # Text search in metadata
    metadata_search = filters.CharFilter(method='filter_metadata_search')
    
    # Multiple choice filters
    event_types = filters.MultipleChoiceFilter(
        field_name='event_type',
        choices=AuditLog.EVENT_TYPES
    )
    resource_types = filters.MultipleChoiceFilter(
        field_name='resource_type', 
        choices=AuditLog.RESOURCE_TYPES
    )
    
    class Meta:
        model = AuditLog
        fields = {
            'user_id': ['exact', 'in'],
            'resource_id': ['exact', 'in'],
            'event_type': ['exact', 'in'],
            'resource_type': ['exact', 'in'],
            'timestamp': ['exact', 'gte', 'lte', 'range'],
        }
    
    def filter_metadata_search(self, queryset, name, value):
        """Search within JSON metadata field"""
        if not value:
            return queryset
        
        # Search for the value in JSON metadata
        return queryset.extra(
            where=["metadata::text ILIKE %s"],
            params=[f'%{value}%']
        )


class IsAdminOrReadOnly(permissions.BasePermission):
    """Custom permission to only allow admin users to access audit logs"""
    
    def has_permission(self, request, view):
        try:
            current_user = get_current_user(request)
            # Only allow users with the 'super_admin' role
            user_roles = current_user.get('roles', [])
            return 'super_admin' in user_roles
        except Exception as e:
            logger.error(f"Permission check failed: {e}")
            return False


class AuditLogListView(ListAPIView):
    """
    List audit logs with comprehensive filtering, sorting, and pagination
    """
    queryset = AuditLog.objects.all()
    serializer_class = AuditLogListSerializer
    pagination_class = AuditLogPagination
    permission_classes = [IsAdminOrReadOnly]
    filter_backends = [DjangoFilterBackend, OrderingFilter, SearchFilter]
    filterset_class = AuditLogFilter
    ordering_fields = ['timestamp', 'event_type', 'user_id', 'resource_type']
    ordering = ['-timestamp']  # Default ordering by newest first
    search_fields = ['event_type', 'resource_type', 'user_id']
    
    @swagger_auto_schema(
        operation_summary="List audit logs",
        operation_description=(
            "Retrieve a paginated list of audit logs with comprehensive filtering options. "
            "Only accessible by admin users with appropriate permissions."
        ),
        manual_parameters=[
            openapi.Parameter(
                'page', openapi.IN_QUERY, 
                description="Page number", 
                type=openapi.TYPE_INTEGER
            ),
            openapi.Parameter(
                'page_size', openapi.IN_QUERY,
                description="Number of results per page (max 500)",
                type=openapi.TYPE_INTEGER
            ),
            openapi.Parameter(
                'ordering', openapi.IN_QUERY,
                description="Order by field. Prefix with '-' for descending. Options: timestamp, event_type, user_id, resource_type",
                type=openapi.TYPE_STRING
            ),
            openapi.Parameter(
                'search', openapi.IN_QUERY,
                description="Search in event_type, resource_type, or user_id",
                type=openapi.TYPE_STRING
            ),
            openapi.Parameter(
                'user_id', openapi.IN_QUERY,
                description="Filter by user ID",
                type=openapi.TYPE_STRING
            ),
            openapi.Parameter(
                'resource_id', openapi.IN_QUERY,
                description="Filter by resource ID",
                type=openapi.TYPE_STRING
            ),
            openapi.Parameter(
                'event_type', openapi.IN_QUERY,
                description="Filter by event type",
                type=openapi.TYPE_STRING
            ),
            openapi.Parameter(
                'resource_type', openapi.IN_QUERY,
                description="Filter by resource type",
                type=openapi.TYPE_STRING
            ),
            openapi.Parameter(
                'start_date', openapi.IN_QUERY,
                description="Start date for filtering (ISO format)",
                type=openapi.TYPE_STRING,
                format='date-time'
            ),
            openapi.Parameter(
                'end_date', openapi.IN_QUERY,
                description="End date for filtering (ISO format)",
                type=openapi.TYPE_STRING,
                format='date-time'
            ),
            openapi.Parameter(
                'metadata_search', openapi.IN_QUERY,
                description="Search within metadata JSON field",
                type=openapi.TYPE_STRING
            ),
        ],
        responses={
            200: AuditLogListSerializer(many=True),
            403: "Forbidden - Admin access required"
        },
        tags=["Audit Logs"]
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


class AuditLogDetailView(APIView):
    """
    Retrieve a specific audit log entry with full details
    """
    permission_classes = [IsAdminOrReadOnly]
    
    @swagger_auto_schema(
        operation_summary="Get audit log details",
        operation_description="Retrieve detailed information for a specific audit log entry",
        responses={
            200: AuditLogSerializer(),
            403: "Forbidden - Admin access required",
            404: "Audit log not found"
        },
        tags=["Audit Logs"]
    )
    def get(self, request, log_id):
        try:
            audit_log = AuditLog.objects.get(id=log_id)
            serializer = AuditLogSerializer(audit_log)
            return Response(serializer.data)
        except AuditLog.DoesNotExist:
            return Response(
                {"error": "Audit log not found"},
                status=status.HTTP_404_NOT_FOUND
            )
        except Exception as e:
            logger.error(f"Error retrieving audit log {log_id}: {e}")
            return Response(
                {"error": "Internal server error"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class AuditLogExportView(APIView):
    """
    Export audit logs in JSON format only
    """
    permission_classes = [IsAdminOrReadOnly]
    
    @swagger_auto_schema(
        operation_summary="Export audit logs",
        operation_description=(
            "Export filtered audit logs in JSON format. "
            "Supports the same filtering parameters as the list view."
        ),
        manual_parameters=[
            openapi.Parameter(
                'user_id', openapi.IN_QUERY,
                description="Filter by user ID",
                type=openapi.TYPE_STRING
            ),
            openapi.Parameter(
                'resource_id', openapi.IN_QUERY,
                description="Filter by resource ID", 
                type=openapi.TYPE_STRING
            ),
            openapi.Parameter(
                'event_type', openapi.IN_QUERY,
                description="Filter by event type",
                type=openapi.TYPE_STRING
            ),
            openapi.Parameter(
                'resource_type', openapi.IN_QUERY,
                description="Filter by resource type",
                type=openapi.TYPE_STRING
            ),
            openapi.Parameter(
                'start_date', openapi.IN_QUERY,
                description="Start date for filtering (ISO format)",
                type=openapi.TYPE_STRING,
                format='date-time'
            ),
            openapi.Parameter(
                'end_date', openapi.IN_QUERY,
                description="End date for filtering (ISO format)",
                type=openapi.TYPE_STRING,
                format='date-time'
            ),
            openapi.Parameter(
                'limit', openapi.IN_QUERY,
                description="Maximum number of records to export (default: 10000)",
                type=openapi.TYPE_INTEGER
            ),
        ],
        responses={
            200: "Export file (JSON)",
            400: "Invalid parameters",
            403: "Forbidden - Admin access required"
        },
        tags=["Audit Logs"]
    )
    def get(self, request):
        try:
            # Apply filters using the same filter class
            filterset = AuditLogFilter(request.query_params, queryset=AuditLog.objects.all())
            if not filterset.is_valid():
                return Response(
                    {"error": "Invalid filter parameters", "details": filterset.errors},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            queryset = filterset.qs
            
            # Apply ordering
            ordering = request.query_params.get('ordering', '-timestamp')
            queryset = queryset.order_by(ordering)
            
            # Apply limit
            limit = int(request.query_params.get('limit', 10000))
            if limit > 50000:  # Safety limit
                limit = 50000
            queryset = queryset[:limit]
            
            # Generate timestamp for filename
            timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
            
            # Always export JSON
            return self._export_json(queryset, timestamp)
                
        except Exception as e:
            logger.error(f"Error exporting audit logs: {e}")
            return Response(
                {"error": "Export failed"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
    
    def _export_json(self, queryset, timestamp):
        """Export audit logs as JSON"""
        serializer = AuditLogExportSerializer(queryset, many=True)
        
        response = HttpResponse(
            json.dumps(serializer.data, indent=2),
            content_type='application/json'
        )
        response['Content-Disposition'] = f'attachment; filename="audit_logs_{timestamp}.json"'
        
        return response


class AuditLogStatsView(APIView):
    """
    Get audit log statistics and summary information
    """
    permission_classes = [IsAdminOrReadOnly]
    
    @swagger_auto_schema(
        operation_summary="Get audit log statistics",
        operation_description="Retrieve statistics and summary information about audit logs",
        manual_parameters=[
            openapi.Parameter(
                'days', openapi.IN_QUERY,
                description="Number of days to include in statistics (default: 30)",
                type=openapi.TYPE_INTEGER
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
                            "ACCESS_REQUEST_SUBMITTED": 450
                        },
                        "logs_by_resource_type": {
                            "pipeline": 300,
                            "data_product": 900,
                            "access_request": 300
                        },
                        "top_users": [
                            {"user_id": "user123", "count": 150},
                            {"user_id": "user456", "count": 120}
                        ],
                        "date_range": {
                            "start": "2024-01-01T00:00:00Z",
                            "end": "2024-01-31T23:59:59Z"
                        }
                    }
                }
            ),
            403: "Forbidden - Admin access required"
        },
        tags=["Audit Logs"]
    )
    def get(self, request):
        try:
            days = int(request.query_params.get('days', 30))
            
            # Calculate date range
            from django.utils import timezone
            from datetime import timedelta
            
            end_date = timezone.now()
            start_date = end_date - timedelta(days=days)
            
            # Get base queryset for the time period
            queryset = AuditLog.objects.filter(timestamp__gte=start_date, timestamp__lte=end_date)
            
            # Calculate statistics
            total_logs = queryset.count()
            
            # Logs by event type
            event_type_stats = {}
            for event_type, _ in AuditLog.EVENT_TYPES:
                count = queryset.filter(event_type=event_type).count()
                if count > 0:
                    event_type_stats[event_type] = count
            
            # Logs by resource type
            resource_type_stats = {}
            for resource_type, _ in AuditLog.RESOURCE_TYPES:
                count = queryset.filter(resource_type=resource_type).count()
                if count > 0:
                    resource_type_stats[resource_type] = count
            
            # Top users by activity
            from django.db.models import Count
            top_users = list(
                queryset.values('user_id')
                .annotate(count=Count('id'))
                .order_by('-count')[:10]
            )
            
            stats = {
                'total_logs': total_logs,
                'logs_by_event_type': event_type_stats,
                'logs_by_resource_type': resource_type_stats,
                'top_users': top_users,
                'date_range': {
                    'start': start_date.isoformat(),
                    'end': end_date.isoformat(),
                    'days': days
                }
            }
            
            return Response(stats)
            
        except Exception as e:
            logger.error(f"Error generating audit log statistics: {e}")
            return Response(
                {"error": "Failed to generate statistics"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

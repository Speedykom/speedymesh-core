from django.urls import path
from .views import (
    AuditLogListView,
    AuditLogDetailView,
    AuditLogExportView,
    AuditLogStatsView
)

urlpatterns = [
    path('export/', AuditLogExportView.as_view(), name='audit-log-export'),
    path('stats/', AuditLogStatsView.as_view(), name='audit-log-stats'),
    path('', AuditLogListView.as_view(), name='audit-log-list'),
    path('<uuid:log_id>/', AuditLogDetailView.as_view(), name='audit-log-detail'),
]

from django.contrib import admin

from .models import AuditLog


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    """
    Read-only admin interface for audit logs
    """

    list_display = ["timestamp", "event_type", "user_id", "resource_type", "resource_id"]
    list_filter = ["event_type", "resource_type", "timestamp"]
    search_fields = ["user_id", "resource_id", "event_type"]
    ordering = ["-timestamp"]
    readonly_fields = [
        "id",
        "event_type",
        "user_id",
        "timestamp",
        "resource_type",
        "resource_id",
        "metadata",
        "created_at",
    ]

    def has_add_permission(self, request):
        """Disable manual creation of audit logs"""
        return False

    def has_change_permission(self, request, obj=None):
        """Disable editing of audit logs"""
        return False

    def has_delete_permission(self, request, obj=None):
        """Disable deletion of audit logs"""
        return False

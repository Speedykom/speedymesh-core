from django.contrib import admin

from .models import AccessRequest


@admin.register(AccessRequest)
class AccessRequestAdmin(admin.ModelAdmin):
    list_display = ["id", "requester", "resource_name", "access_scope", "status", "created_at"]
    list_filter = ["status", "access_scope", "resource_type"]
    search_fields = ["requester", "resource_name", "requester_team_name"]
    readonly_fields = ["id", "created_at", "updated_at"]

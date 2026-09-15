from django.contrib import admin

from .models import SovereignTenant


@admin.register(SovereignTenant)
class SovereignTenantAdmin(admin.ModelAdmin):
    list_display = (
        "org_name",
        "provisioning_status",
        "vc_status",
        "did",
        "created_at",
        "suspended_at",
    )
    list_filter = ("provisioning_status", "vc_status")
    search_fields = ("org_name", "did")
    readonly_fields = (
        "id",
        "did",
        "identity_hub_participant_id",
        "identity_hub_issuer_endpoint",
        "credential_service_endpoint",
        "credential_resource_id",
        "created_at",
        "updated_at",
        "provisioned_at",
        "suspended_at",
    )
    exclude = ("metadata",)

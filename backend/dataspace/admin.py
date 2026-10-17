from django.conf import settings
from django.contrib import admin

from .models import DataspaceConnector, DataspacePublication
from .signals import admin_actor, scope_actor


class DataspacePublicationAdmin(admin.ModelAdmin):
    list_display = ["id", "data_product", "dataspace_id", "status", "visibility", "published_by", "published_at"]
    list_filter = ["status", "visibility"]
    search_fields = ["dataspace_id", "data_product__name"]
    readonly_fields = ["id", "published_at", "status"]


class DataspaceConnectorAdmin(admin.ModelAdmin):
    """Host configuration: which tenants each connector serves (SPEED-1288).

    Super admin only, like the allow-list. Every create, delete and tenant
    change is audited by ``dataspace.signals`` whatever writes it.
    """

    list_display = ["client_id", "tenant_names", "created_at", "updated_at"]
    search_fields = ["client_id", "tenants__org_name"]
    filter_horizontal = ["tenants"]
    readonly_fields = ["created_at", "updated_at"]

    @admin.display(description="Tenants served")
    def tenant_names(self, obj):
        # The tenants are shown by org_name (SPEED-1288).
        return ", ".join(obj.tenants.order_by("org_name").values_list("org_name", flat=True))

    # Every write the admin makes names the signed-in admin as the audit actor
    # (dataspace.signals): the row itself, the tenant widget (save_related) and
    # both deletes.

    def save_model(self, request, obj, form, change):
        with scope_actor(admin_actor(request)):
            super().save_model(request, obj, form, change)

    def save_related(self, request, form, formsets, change):
        with scope_actor(admin_actor(request)):
            super().save_related(request, form, formsets, change)

    def delete_model(self, request, obj):
        with scope_actor(admin_actor(request)):
            super().delete_model(request, obj)

    def delete_queryset(self, request, queryset):
        with scope_actor(admin_actor(request)):
            super().delete_queryset(request, queryset)


if "dataspace" in settings.ENABLED_APPS:
    admin.site.register(DataspacePublication, DataspacePublicationAdmin)
    admin.site.register(DataspaceConnector, DataspaceConnectorAdmin)

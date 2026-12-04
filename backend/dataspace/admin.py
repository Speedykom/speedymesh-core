from django import forms
from django.conf import settings
from django.contrib import admin, messages

from .models import DataspaceConnector, DataspacePublication
from .signals import admin_actor, scope_actor


class DataspacePublicationAdmin(admin.ModelAdmin):
    list_display = [
        "id",
        "data_product",
        "dataspace_id",
        "status",
        "visibility",
        "agent_access",
        "published_by",
        "published_at",
    ]
    list_filter = ["status", "visibility", "agent_access"]
    search_fields = ["dataspace_id", "data_product__name"]
    readonly_fields = ["id", "published_at", "status", "policy_version", "policy_history"]

    def get_readonly_fields(self, request, obj=None):
        """A live publication's served policy is immutable: revoke and republish to change it."""
        fields = list(super().get_readonly_fields(request, obj))
        if obj is not None and obj.status == DataspacePublication.Status.APPROVED:
            fields.extend(["agent_access", "policy_content", "rules"])
        return fields


class DataspaceConnectorForm(forms.ModelForm):
    class Meta:
        model = DataspaceConnector
        fields = ["client_id", "tenants", "enabled", "switched_off_reason"]

    def clean(self):
        cleaned = super().clean()
        switching_off = not cleaned.get("enabled", True) and (self.instance.pk is None or self.instance.enabled)
        if switching_off and not (cleaned.get("switched_off_reason") or "").strip():
            self.add_error(
                "switched_off_reason", "Say why the connector is switched off: the tenants it serves read it."
            )
        return cleaned


class DataspaceConnectorAdmin(admin.ModelAdmin):
    """Host configuration: which tenants each connector serves (SPEED-1288).

    Super admin only, like the allow-list. Every create, delete and tenant
    change is audited by ``dataspace.signals`` whatever writes it.

    Switching a connector off (SPEED-1834) is unticking "enabled" with a
    reason; switching it back on is ticking it again, or the list action.
    """

    form = DataspaceConnectorForm
    list_display = ["client_id", "enabled", "tenant_names", "switched_off_at", "updated_at"]
    list_filter = ["enabled"]
    search_fields = ["client_id", "tenants__org_name"]
    filter_horizontal = ["tenants"]
    readonly_fields = ["switched_off_at", "created_at", "updated_at"]
    actions = ["switch_on"]

    @admin.display(description="Tenants served")
    def tenant_names(self, obj):
        # The tenants are shown by org_name (SPEED-1288).
        return ", ".join(obj.tenants.order_by("org_name").values_list("org_name", flat=True))

    # Every write the admin makes names the signed-in admin as the audit actor
    # (dataspace.signals): the row itself, the tenant widget (save_related) and
    # both deletes.

    def save_model(self, request, obj, form, change):
        if "enabled" in form.changed_data or not change:
            if obj.enabled:
                obj.mark_switched_on()
            else:
                obj.mark_switched_off(obj.switched_off_reason)
        with scope_actor(admin_actor(request)):
            super().save_model(request, obj, form, change)

    @admin.action(description="Switch the selected connectors back on")
    def switch_on(self, request, queryset):
        switched = 0
        with scope_actor(admin_actor(request)):
            for connector in queryset.filter(enabled=False):
                connector.mark_switched_on()
                connector.save(update_fields=DataspaceConnector.SWITCH_FIELDS)
                switched += 1
        self.message_user(request, f"{switched} connector(s) switched back on.", messages.SUCCESS)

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

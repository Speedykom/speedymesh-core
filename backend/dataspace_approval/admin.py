from django.contrib import admin

from .models import PublicationApprovalDecision, TenantTeamReviewSetting


@admin.register(PublicationApprovalDecision)
class PublicationApprovalDecisionAdmin(admin.ModelAdmin):
    """Read-only, mirrors audit_log.AuditLogAdmin.

    Decisions are immutable binding records: authority comes from the Keycloak
    ``dataspace_manager`` role plus tenant group membership, never from a Django
    admin session, so nothing here may create, change or delete a decision.
    """

    list_display = [
        "publication",
        "action_type",
        "stage",
        "decision",
        "decided_by_keycloak_user_id",
        "sovereign_tenant_org_name_snapshot",
        "decided_at",
    ]
    list_filter = ["decision", "stage", "action_type"]
    search_fields = ["decided_by_keycloak_user_id", "publication__dataspace_id"]
    readonly_fields = [f.name for f in PublicationApprovalDecision._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(TenantTeamReviewSetting)
class TenantTeamReviewSettingAdmin(admin.ModelAdmin):
    """Read-only. The setting belongs to the tenant's recorded organization
    admin and every change is audited, so it changes only through
    ``/api/dataspace-approvals/team-review-setting/``, never here.
    """

    list_display = ["tenant", "team_review_enabled", "updated_by_keycloak_user_id", "updated_at"]
    list_filter = ["team_review_enabled"]
    search_fields = ["tenant__org_name", "updated_by_keycloak_user_id"]
    readonly_fields = [f.name for f in TenantTeamReviewSetting._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

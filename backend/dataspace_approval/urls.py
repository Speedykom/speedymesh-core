from django.urls import path

from .views import DataspaceRoleGrantsView, DecideApprovalView, PendingApprovalsView

urlpatterns = [
    path("pending-approvals/", PendingApprovalsView.as_view(), name="dataspace-pending-approvals"),
    path(
        "pending-approvals/<int:publication_id>/decide/",
        DecideApprovalView.as_view(),
        name="dataspace-decide-approval",
    ),
    path("dataspace-roles/", DataspaceRoleGrantsView.as_view(), name="dataspace-role-grants"),
]

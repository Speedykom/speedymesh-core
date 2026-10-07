from django.urls import path

from .views import (
    DataspaceRoleGrantsView,
    DecideApprovalView,
    PendingApprovalsView,
    PublicationDraftDetailView,
    PublicationDraftsView,
    PublishableProductsView,
    SubmitPublicationView,
)

urlpatterns = [
    path("pending-approvals/", PendingApprovalsView.as_view(), name="dataspace-pending-approvals"),
    path(
        "pending-approvals/<int:publication_id>/decide/",
        DecideApprovalView.as_view(),
        name="dataspace-decide-approval",
    ),
    path("dataspace-roles/", DataspaceRoleGrantsView.as_view(), name="dataspace-role-grants"),
    path("publications/", PublicationDraftsView.as_view(), name="dataspace-publications"),
    path(
        "publications/<int:publication_id>/",
        PublicationDraftDetailView.as_view(),
        name="dataspace-publication-detail",
    ),
    path(
        "publications/<int:publication_id>/submit/",
        SubmitPublicationView.as_view(),
        name="dataspace-publication-submit",
    ),
    path(
        "publishable-products/",
        PublishableProductsView.as_view(),
        name="dataspace-publishable-products",
    ),
]

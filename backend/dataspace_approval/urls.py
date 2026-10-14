from django.urls import path

from .views import (
    DataspaceRoleGrantsView,
    DecideApprovalView,
    DecideTeamReviewView,
    LivePublicationsView,
    PendingApprovalsView,
    PublicationDraftDetailView,
    PublicationDraftsView,
    PublishableProductsView,
    RevokePublicationView,
    SubmitPublicationView,
    TeamReviewsView,
    WithdrawPublicationView,
)

urlpatterns = [
    path("pending-approvals/", PendingApprovalsView.as_view(), name="dataspace-pending-approvals"),
    path(
        "pending-approvals/<int:publication_id>/decide/",
        DecideApprovalView.as_view(),
        name="dataspace-decide-approval",
    ),
    path("team-reviews/", TeamReviewsView.as_view(), name="dataspace-team-reviews"),
    path(
        "team-reviews/<int:publication_id>/decide/",
        DecideTeamReviewView.as_view(),
        name="dataspace-decide-team-review",
    ),
    path("live-publications/", LivePublicationsView.as_view(), name="dataspace-live-publications"),
    path(
        "live-publications/<int:publication_id>/revoke/",
        RevokePublicationView.as_view(),
        name="dataspace-revoke-publication",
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
        "publications/<int:publication_id>/withdraw/",
        WithdrawPublicationView.as_view(),
        name="dataspace-publication-withdraw",
    ),
    path(
        "publishable-products/",
        PublishableProductsView.as_view(),
        name="dataspace-publishable-products",
    ),
]

from django.urls import path

from .outgoing_views import (
    AcceptAgreementView,
    CancelOutgoingRequestView,
    OutgoingRequestDetailView,
    OutgoingRequestsView,
    RefuseAgreementView,
    SendOutgoingRequestView,
)
from .team_role_views import TeamDataspaceRolesView
from .views import (
    ApprovalHistoryView,
    DataspaceActivityView,
    DataspaceRoleGrantsView,
    DataspacesView,
    DataspaceTransfersView,
    DecideAccessRequestView,
    DecideApprovalView,
    DecideTeamReviewView,
    LivePublicationsView,
    ManualReviewSwitchView,
    PendingApprovalPreviewView,
    PendingApprovalsView,
    PublicationDraftDetailView,
    PublicationDraftsView,
    PublishableProductsView,
    ReceivedRequestDetailView,
    ReceivedRequestsView,
    RevokePublicationView,
    SubmitPublicationView,
    TeamReviewHistoryView,
    TeamReviewPreviewView,
    TeamReviewSettingView,
    TeamReviewsView,
    WithdrawPublicationView,
)

urlpatterns = [
    path("pending-approvals/", PendingApprovalsView.as_view(), name="dataspace-pending-approvals"),
    path("pending-approvals/history/", ApprovalHistoryView.as_view(), name="dataspace-approval-history"),
    path(
        "pending-approvals/<int:publication_id>/decide/",
        DecideApprovalView.as_view(),
        name="dataspace-decide-approval",
    ),
    path(
        "pending-approvals/<int:publication_id>/preview/",
        PendingApprovalPreviewView.as_view(),
        name="dataspace-pending-approval-preview",
    ),
    path("team-reviews/", TeamReviewsView.as_view(), name="dataspace-team-reviews"),
    path("team-reviews/history/", TeamReviewHistoryView.as_view(), name="dataspace-team-review-history"),
    path(
        "team-reviews/<int:publication_id>/decide/",
        DecideTeamReviewView.as_view(),
        name="dataspace-decide-team-review",
    ),
    path(
        "team-reviews/<int:publication_id>/preview/",
        TeamReviewPreviewView.as_view(),
        name="dataspace-team-review-preview",
    ),
    path("live-publications/", LivePublicationsView.as_view(), name="dataspace-live-publications"),
    path(
        "live-publications/<int:publication_id>/revoke/",
        RevokePublicationView.as_view(),
        name="dataspace-revoke-publication",
    ),
    path(
        "live-publications/<int:publication_id>/manual-review/",
        ManualReviewSwitchView.as_view(),
        name="dataspace-manual-review-switch",
    ),
    path("received-requests/", ReceivedRequestsView.as_view(), name="dataspace-received-requests"),
    path(
        "received-requests/<int:request_id>/",
        ReceivedRequestDetailView.as_view(),
        name="dataspace-received-request-detail",
    ),
    path(
        "received-requests/<int:request_id>/decide/",
        DecideAccessRequestView.as_view(),
        name="dataspace-decide-access-request",
    ),
    path("dataspace-roles/", DataspaceRoleGrantsView.as_view(), name="dataspace-role-grants"),
    path("team-dataspace-roles/", TeamDataspaceRolesView.as_view(), name="team-dataspace-roles"),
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
    path("dataspaces/", DataspacesView.as_view(), name="dataspace-dataspaces"),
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
    path("team-review-setting/", TeamReviewSettingView.as_view(), name="dataspace-team-review-setting"),
    path("outgoing-requests/", OutgoingRequestsView.as_view(), name="dataspace-outgoing-requests"),
    path(
        "outgoing-requests/<uuid:request_id>/",
        OutgoingRequestDetailView.as_view(),
        name="dataspace-outgoing-request-detail",
    ),
    path(
        "outgoing-requests/<uuid:request_id>/send/",
        SendOutgoingRequestView.as_view(),
        name="dataspace-outgoing-request-send",
    ),
    path(
        "outgoing-requests/<uuid:request_id>/accept/",
        AcceptAgreementView.as_view(),
        name="dataspace-outgoing-request-accept",
    ),
    path(
        "outgoing-requests/<uuid:request_id>/refuse/",
        RefuseAgreementView.as_view(),
        name="dataspace-outgoing-request-refuse",
    ),
    path(
        "outgoing-requests/<uuid:request_id>/cancel/",
        CancelOutgoingRequestView.as_view(),
        name="dataspace-outgoing-request-cancel",
    ),
    path("dataspace-transfers/", DataspaceTransfersView.as_view(), name="dataspace-transfers"),
    path("dataspace-activity/", DataspaceActivityView.as_view(), name="dataspace-activity"),
]

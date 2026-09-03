from django.urls import include, path

from access_request import views as access_request_view
from accounts import views
from auth import views as auth_view
from core import settings
from data_product.api_views import download_exposed_data_product, exposed_data_product_metadata
from data_product.views import DataProductExposureViewSet, DataProductTokenViewSet
from hop.views import (
    GetSingleHopAPIView,
    HopInstancesCheckout,
    HopProxyAPIView,
    HopWorkspaceMigrationAPIView,
    HopWorkspaceProxyAccessAPIView,
    HopWorkspaceProxySessionAPIView,
    NewHopAPIView,
)
from organization import views as organizations_view
from roles import views as role_view
from supersets import views as superset_view
from team import views as team_view
from users import views as users_view

urlpatterns = [
    path("lineage/", include("data_lineage.urls")),
    path("map/", organizations_view.OrganizationMap.as_view()),
    ## ---------------------- Auth Endpoints -----------------------------------
    path("auth/token", auth_view.KeycloakTokenAPI.as_view()),
    path("auth/login", auth_view.LoginAPI.as_view()),  # app login
    path("auth/key-auth", auth_view.KeyCloakLoginAPI.as_view()),  # Keycloak login and refresh token
    path("auth/password", auth_view.PasswordAPI.as_view()),  # create and change password
    path("auth/request-verify", auth_view.ResetPasswordAPI.as_view()),  # Reset password and verify reset password token
    path("auth/me", auth_view.Authorization.as_view()),  # get my details
    path("auth/logout", auth_view.Logout.as_view()),  # logout
    path("auth/email/send-otp", auth_view.EmailOTPSendAPI.as_view()),  # send email verification OTP
    path("auth/email/verify-otp", auth_view.EmailOTPVerifyAPI.as_view()),  # verify email OTP
    # ---------------------- User Management Endpoints --------------------------
    path("account/user", views.UserListView.as_view()),  # Create User
    path("account/users", views.UserListView.as_view()),  # get users
    path("account/user/<str:id>/", views.UserDetailView.as_view()),  # get user
    path("account/user/<str:id>/delete", views.UserDetailView.as_view()),  # soft delete user
    path("account/user/<str:id>/delete-permanently", views.UserDetailView.as_view()),  # permanent user delete
    path("account/user/<str:id>/disable", views.UserDetailView.as_view()),  # disable user
    path("account/user/<str:id>/enable", views.UserDetailView.as_view()),  # enable user
    path("account/user/<str:id>/update", views.UserDetailView.as_view()),  # update user
    path("account/user/<str:id>/roles", views.UserRolesView.as_view()),  # assign user
    path("account/user/<str:id>/avatar", views.UserAvatarView.as_view()),  # get or update avatar
    ## delete my access request: User access request view
    # ---------------------- API Role Endpoints --------------------------
    path("role/", role_view.RoleApiView.as_view()),  # create role
    path("role/<str:name>/update", role_view.RoleApiView.as_view()),  # get role
    # ---------------------- API Superset Endpoints --------------------------
    path("superset/list/", superset_view.ListDashboardsAPI.as_view()),  # list dashboards
    path("superset/list/<str:query>", superset_view.ListDashboardsAPI.as_view()),  # list dashboards
    path("superset/list/charts/", superset_view.ListChartsAPI.as_view()),  # list charts
    path("superset/list/charts/<str:query>", superset_view.ListChartsAPI.as_view()),  # list charts
    path("superset/guest/token", superset_view.GuestTokenApi.as_view()),  # get guest token
    path("superset/csrf/token", superset_view.CsrfTokenApi.as_view()),  # get csrf token
    path("superset/dashboard/enable-embed", superset_view.EnableEmbed.as_view()),  # enable embed
    path("superset/dashboard/embed/<str:id>", superset_view.GetEmbeddable.as_view()),  # get embedded dashboard
    path("superset/dashboard/<str:id>/thumbnail", superset_view.GetThumbnail.as_view()),
    path(
        "superset/dashboard/favorite-status/<str:query>", superset_view.GetFavoriteStatus.as_view()
    ),  # get dashboard favorite status for current user
    path("superset/dashboard/add-favorite", superset_view.AddFavorite.as_view()),  # add dashboard to favorites
    path(
        "superset/dashboard/remove-favorite", superset_view.RemoveFavorite.as_view()
    ),  # remove dashboard from favorites
    # ---------------------- Pipeline  Endpoints ------------------------------------
    path("pipeline/", include("pipeline.urls")),
    # ---------------------- Process Chain  Endpoints -------------------------------
    path("process", include("process.urls")),
    # ---------------------- Hop Endpoints ------------------------------------------
    # endpoint for uploading data
    path("hop/", HopProxyAPIView.as_view()),
    # Authenticated SPA exchange for the frontend-origin Hop iframe cookie.
    path("hop/proxy-session/", HopWorkspaceProxySessionAPIView.as_view()),
    # Called only by nginx auth_request before it forwards /hop/<slot>/.
    path("hop/proxy-access/", HopWorkspaceProxyAccessAPIView.as_view()),
    path("hop/new/", NewHopAPIView.as_view()),
    path("hop/checkout/", HopInstancesCheckout.as_view()),
    path("hop/migrate/", HopWorkspaceMigrationAPIView.as_view()),
    path("hop/<str:filename>/", GetSingleHopAPIView.as_view()),
    # ---------------------- Data Product Endpoints ---------------------------------
    path("dataproduct", include("data_product.urls")),
    path("data-product/", include("data_product.urls")),  # alias for older frontend builds
    path("dataspace/", include("data_product.dataspace_urls")),
    path(
        "external/v1/dataproduct/<uuid:data_product_id>/",
        DataProductTokenViewSet.as_view({"get": "list", "post": "create"}),
        name="external-data-product-token",
    ),
    path(
        "external/v1/dataproduct/download/<str:token>/",
        DataProductTokenViewSet.as_view({"get": "download"}),
        name="external-data-product-download",
    ),
    path(
        "external/v1/dataproduct/generate-link/<uuid:token_id>/",
        DataProductTokenViewSet.as_view({"get": "generate_download_link"}),
        name="external-data-product-generate-link",
    ),
    path(
        "external/v1/dataproduct/<uuid:data_product_id>/expose",
        DataProductExposureViewSet.as_view({"get": "list", "post": "create"}),
        name="expose-data-product",
    ),
    path(
        "external/v1/dataproduct/revoke/<str:token>",
        DataProductExposureViewSet.as_view({"delete": "revoke_access"}),
        name="revoke-data-product-access",
    ),
    # public exposed data product views
    path("external/v1/exposed/<str:token>", exposed_data_product_metadata, name="view-exposed-data-product"),
    path(
        "external/v1/exposed/<str:token>/download", download_exposed_data_product, name="download-exposed-data-product"
    ),
    # ---------------------- Tags Endpoints -----------------------------------------
    path("tags/", include("tag.urls")),
    # ---------------------- Domain Endpoints ---------------------------------------
    path("domains/", include("domain.urls")),
    # ---------------------- Data Contract Endpoints --------------------------------
    path("datacontract/", include("data_contract.urls")),
    path("data-contract/", include("data_contract.urls")),  # alias for older frontend builds
    # ---------------------- Organization/Team Management Endpoints -----------------
    # endpoint for Organizations
    path("organizations/", organizations_view.OrganizationsView.as_view()),
    path("organizations/users/", organizations_view.OrganizationUsers.as_view()),
    path("organizations/<str:id>/", organizations_view.OrganizationsView.as_view()),
    # endpoint for Teams
    path("teams/add", team_view.AddTeamMembers.as_view()),
    path("teams/", team_view.TeamsView.as_view()),
    path("teams/users/", team_view.TeamUsers.as_view()),
    path("teams/members/<str:id>/", team_view.TeamMemberManagement.as_view()),
    path("teams/members/", team_view.TeamMemberManagement.as_view()),
    path("teams/<str:id>/delete", team_view.TeamsView.as_view()),
    path("teams/<str:id>/", team_view.TeamsView.as_view()),
    path("teams/<str:team_id>/members", team_view.TeamMemberManagement.as_view()),
    path("teams/<str:team_id>/members/<str:member_id>", team_view.TeamMemberManagement.as_view()),
    path("current-user-teams/", team_view.CurrentUserTeamsView.as_view(), name="current_user_teams"),
    path("users/", users_view.UsersView.as_view()),
    # endpoint for access requests
    path("access_requests/", access_request_view.AccessRequests.as_view()),
    path("access_requests_dp/", access_request_view.AccessRequestsDataProducts.as_view()),
    path("access_requests/my_requests/", access_request_view.UserAccessRequests.as_view(), name="my-access-requests"),
    path(
        "access_requests/<uuid:request_id>/cancel/",
        access_request_view.CancelAccessRequest.as_view(),
        name="cancel-access-request",
    ),
    path(
        "access-requests/<uuid:dp_id>/history",
        access_request_view.AccessRequestHistory.as_view(),
        name="access-request-history",
    ),
    path(
        "access-requests/<uuid:dp_id>/<uuid:request_id>/revoke",
        access_request_view.RevokeAccess.as_view(),
        name="revoke-access",
    ),
    path("notifications/", include("notification.urls")),
    path("auth/roles", auth_view.Roles.as_view()),
    path("myrealmrole/", organizations_view.UserRealmRole.as_view()),
    # ---------------------- Policy Team Management Endpoints ------------------
    path("policy-team/", include("policy_team.urls")),
    path("shared-datasets/", include("shared_datasets.urls")),
    # ---------------------- Audit Log Endpoints --------------------------------
    path("audit-logs/", include("audit_log.urls")),
    # ---------------------- Invitation Endpoints --------------------------------
    path("invitations/", include("invitations.urls")),
    # ---------------------- Dashboard Endpoints --------------------------------
    path("dashboard/", include("dashboard.urls")),
]
# ---------------------- Controlled App Endpoints -----------------
for enabled_app in settings.ENABLED_APPS:
    urlpatterns.append(path(f"{enabled_app}/", include(f"{enabled_app}.urls")))

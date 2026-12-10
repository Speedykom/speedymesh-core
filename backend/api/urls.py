from django.urls import include, path

from access_request import views as access_request_view
from accounts import views
from api import views as api_views
from auth import views as auth_view
from badge_counts import views as badge_counts_view
from core import settings
from data_product.api_views import download_exposed_data_product, exposed_data_product_metadata
from data_product.views import (
    DataLensAvailableProductsView,
    DataProductExposureViewSet,
    DataProductTokenViewSet,
)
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
from team import views as team_view
from tenant_mgmt.did_documents import did_document
from users import views as users_view

urlpatterns = [
    path("ai-fabric/", include("ai_fabric.urls")),
    # The deployment's module state, read by the MCP server (SPEED-1361).
    path("modules/", api_views.ModuleStateView.as_view(), name="modules"),
    path("lineage/", include("data_lineage.urls")),
    path("search/", include("search.urls")),
    path("discover/", include("search.discover_urls")),
    path("profiles/", include("search.profile_urls")),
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
    # ---------------------- Pipeline  Endpoints ------------------------------------
    path("pipeline/", include("pipeline.urls")),
    # ---------------------- Process Chain  Endpoints -------------------------------
    path("process", include("process.urls")),
    # The assistant's process endpoints (SPEED-1996); a prefix of its own, not a segment of api/process.
    path("agent-processes/", include("process.agent_urls")),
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
    path("datalens/available-products/", DataLensAvailableProductsView.as_view(), name="datalens-available-products"),
    # Assistant queries on a product's table (SPEED-1992); before the product routes.
    path("", include("agent_query.urls")),
    path("dataproduct", include("data_product.urls")),
    path("data-product/", include("data_product.urls")),  # alias for older frontend builds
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
    path("teams/<str:id>/delete", team_view.TeamsView.as_view()),
    path("teams/<str:id>/", team_view.TeamsView.as_view()),
    path("current-user-teams/", team_view.CurrentUserTeamsView.as_view(), name="current_user_teams"),
    path("users/", users_view.UsersView.as_view()),
    # endpoint for access requests
    path("access_requests/", access_request_view.AccessRequests.as_view()),
    path("badge_counts/", badge_counts_view.BadgeCounts.as_view(), name="badge-counts"),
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
    path("platform-gate/", include("platform_gate.urls")),
    path("mcp/", include("mcp.urls")),
    path("connections/", include("connection.urls")),
    # ---------------------- Audit Log Endpoints --------------------------------
    path("audit-logs/", include("audit_log.urls")),
    # ---------------------- Invitation Endpoints --------------------------------
    path("invitations/", include("invitations.urls")),
    # ---------------------- Dashboard Endpoints --------------------------------
    path("dashboard/", include("dashboard.urls")),
    path("tour-assistant/", include("tour_assistant.urls")),
    path("app-access/", include("app_access.urls")),
    # ---------------------- Sovereign Tenant Management Endpoints ---------------
    path("tenant-mgmt/", include("tenant_mgmt.urls")),
    # Public DID documents (SPEED-1827), reached only through nginx's DID hosts (the DID routing configuration).
    path("did-resolve/<str:host>/did.json", did_document, name="did-document"),
    path("did-resolve/<str:host>/<slug:slug>/did.json", did_document, name="did-document-fallback"),
]
# ---------------------- Dataspace Approval Endpoints ---------------
# These act on the dataspace module, so they are mounted only when it is
# enabled and disappear with it, the same way dataspace.urls does.
if "dataspace" in settings.ENABLED_APPS:
    urlpatterns.append(path("dataspace-approvals/", include("dataspace_approval.urls")))
# ---------------------- Controlled App Endpoints -----------------
for enabled_app in settings.ENABLED_APPS:
    url_prefix = settings.CONTROLLABLE_APP_URL_PREFIXES.get(enabled_app, enabled_app)
    urlpatterns.append(path(f"{url_prefix}/", include(f"{enabled_app}.urls")))
    if enabled_app == "gis_embed":
        urlpatterns.append(path("internal/v1/gis/", include("gis_embed.internal_urls")))

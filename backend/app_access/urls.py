from django.urls import path

from . import views

urlpatterns = [
    path("apps/", views.AppListView.as_view(), name="app-access-apps"),
    path("<slug:app_id>/<str:organization_id>/members/", views.MemberListView.as_view(), name="app-access-members"),
    path("<slug:app_id>/<str:organization_id>/roles/", views.RoleCatalogueView.as_view(), name="app-access-roles"),
    path("<slug:app_id>/<str:organization_id>/grants/", views.GrantListView.as_view(), name="app-access-grants"),
    path(
        "<slug:app_id>/<str:organization_id>/grants/<int:grant_id>/",
        views.GrantDetailView.as_view(),
        name="app-access-grant",
    ),
    path(
        "<slug:app_id>/<str:organization_id>/tenant-admins/",
        views.TenantAdminListView.as_view(),
        name="app-access-tenant-admins",
    ),
]

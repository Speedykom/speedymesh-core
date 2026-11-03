from django.urls import path

from .views import SovereignTenantViewSet

urlpatterns = [
    path(
        "",
        SovereignTenantViewSet.as_view(
            {
                "get": "list",
                "post": "create",
            }
        ),
        name="sovereign-tenant-list",
    ),
    path(
        "<uuid:pk>/",
        SovereignTenantViewSet.as_view(
            {
                "get": "retrieve",
                "delete": "destroy",
            }
        ),
        name="sovereign-tenant-detail",
    ),
    path(
        "<uuid:pk>/refresh-status/",
        SovereignTenantViewSet.as_view(
            {
                "post": "refresh_status",
            }
        ),
        name="sovereign-tenant-refresh-status",
    ),
    path(
        "<uuid:pk>/retry/",
        SovereignTenantViewSet.as_view(
            {
                "post": "retry",
            }
        ),
        name="sovereign-tenant-retry",
    ),
    path(
        "<uuid:pk>/suspend/",
        SovereignTenantViewSet.as_view(
            {
                "post": "suspend",
            }
        ),
        name="sovereign-tenant-suspend",
    ),
]

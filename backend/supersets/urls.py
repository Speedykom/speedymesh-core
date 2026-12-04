from django.urls import path

from .agent_views import ChartDataView, DashboardChartsView, GetDashboardView, ListDashboardsView
from .views import (
    AddFavorite,
    CsrfTokenApi,
    EnableEmbed,
    GetChartThumbnail,
    GetDashboardChartCount,
    GetEmbeddable,
    GetFavoriteStatus,
    GetThumbnail,
    GuestTokenApi,
    ListChartsAPI,
    ListDashboardsAPI,
    RemoveFavorite,
)

# mounted at /api/superset/
urlpatterns = [
    # What an assistant may read (SPEED-1993, RFC 0013): one endpoint per MCP tool, MCP calls only.
    path("agent/dashboards/", ListDashboardsView.as_view(), name="superset-agent-dashboards"),
    path("agent/dashboards/<str:query>", ListDashboardsView.as_view(), name="superset-agent-dashboards-query"),
    path("agent/dashboard/<int:dashboard_id>/", GetDashboardView.as_view(), name="superset-agent-dashboard"),
    path(
        "agent/dashboard/<int:dashboard_id>/charts/",
        DashboardChartsView.as_view(),
        name="superset-agent-dashboard-charts",
    ),
    path(
        "agent/dashboard/<int:dashboard_id>/charts/<int:chart_id>/data/",
        ChartDataView.as_view(),
        name="superset-agent-chart-data",
    ),
    path("list/", ListDashboardsAPI.as_view(), name="superset-list-dashboards"),  # list dashboards
    path("list/<str:query>", ListDashboardsAPI.as_view(), name="superset-list-dashboards-query"),  # list dashboards
    path("list/charts/", ListChartsAPI.as_view(), name="superset-list-charts"),  # list charts
    path("list/charts/<str:query>", ListChartsAPI.as_view(), name="superset-list-charts-query"),  # list charts
    path("guest/token", GuestTokenApi.as_view(), name="superset-guest-token"),  # get guest token
    path("csrf/token", CsrfTokenApi.as_view(), name="superset-csrf-token"),  # get csrf token
    path("dashboard/enable-embed", EnableEmbed.as_view(), name="superset-enable-embed"),  # enable embed
    path("dashboard/embed/<str:id>", GetEmbeddable.as_view(), name="superset-get-embeddable"),  # get embedded dashboard
    path(
        "dashboard/<str:id>/chart-count", GetDashboardChartCount.as_view(), name="superset-dashboard-chart-count"
    ),  # get dashboard chart count
    path("dashboard/<str:id>/thumbnail", GetThumbnail.as_view(), name="superset-get-thumbnail"),
    path("chart/<str:id>/thumbnail", GetChartThumbnail.as_view(), name="superset-get-chart-thumbnail"),
    path(
        "dashboard/favorite-status/<str:query>", GetFavoriteStatus.as_view(), name="superset-favorite-status"
    ),  # get dashboard favorite status for current user
    path("dashboard/add-favorite", AddFavorite.as_view(), name="superset-add-favorite"),  # add dashboard to favorites
    path(
        "dashboard/remove-favorite", RemoveFavorite.as_view(), name="superset-remove-favorite"
    ),  # remove dashboard from favorites
]

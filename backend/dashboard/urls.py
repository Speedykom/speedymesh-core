from django.urls import path

from .views import (
    DashboardMonthlyStatsView,
    DashboardRecentActivityView,
    DashboardStatsView,
    OrgDashboardMonthlyStatsView,
    OrgDashboardRecentActivityView,
    OrgDashboardStatsView,
    TeamDashboardMonthlyStatsView,
    TeamDashboardRecentActivityView,
    TeamDashboardStatsView,
    TeamInboundAccessRequestsView,
    UserDashboardMonthlyStatsView,
    UserDashboardRecentActivityView,
    UserDashboardStatsView,
)

urlpatterns = [
    path("stats/", DashboardStatsView.as_view(), name="dashboard-stats"),
    path("monthly/", DashboardMonthlyStatsView.as_view(), name="dashboard-monthly"),
    path("recent-activity/", DashboardRecentActivityView.as_view(), name="dashboard-recent-activity"),
    path("org-stats/", OrgDashboardStatsView.as_view(), name="org-dashboard-stats"),
    path("org-monthly/", OrgDashboardMonthlyStatsView.as_view(), name="org-dashboard-monthly"),
    path("org-recent-activity/", OrgDashboardRecentActivityView.as_view(), name="org-dashboard-recent-activity"),
    path("team-stats/", TeamDashboardStatsView.as_view(), name="team-dashboard-stats"),
    path("team-monthly/", TeamDashboardMonthlyStatsView.as_view(), name="team-dashboard-monthly"),
    path("team-recent-activity/", TeamDashboardRecentActivityView.as_view(), name="team-dashboard-recent-activity"),
    path("team-inbound-requests/", TeamInboundAccessRequestsView.as_view(), name="team-inbound-requests"),
    path("user-stats/", UserDashboardStatsView.as_view(), name="user-dashboard-stats"),
    path("user-monthly/", UserDashboardMonthlyStatsView.as_view(), name="user-dashboard-monthly"),
    path("user-recent-activity/", UserDashboardRecentActivityView.as_view(), name="user-dashboard-recent-activity"),
]

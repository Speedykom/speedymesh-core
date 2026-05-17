from django.urls import path
from .views import (
    DashboardStatsView,
    DashboardMonthlyStatsView,
    DashboardRecentActivityView,
    OrgDashboardStatsView,
    OrgDashboardMonthlyStatsView,
    OrgDashboardRecentActivityView,
)

urlpatterns = [
    path('stats/', DashboardStatsView.as_view(), name='dashboard-stats'),
    path('monthly/', DashboardMonthlyStatsView.as_view(), name='dashboard-monthly'),
    path('recent-activity/', DashboardRecentActivityView.as_view(), name='dashboard-recent-activity'),
    path('org-stats/', OrgDashboardStatsView.as_view(), name='org-dashboard-stats'),
    path('org-monthly/', OrgDashboardMonthlyStatsView.as_view(), name='org-dashboard-monthly'),
    path('org-recent-activity/', OrgDashboardRecentActivityView.as_view(), name='org-dashboard-recent-activity'),
]

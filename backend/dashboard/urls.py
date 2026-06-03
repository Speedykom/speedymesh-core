from django.urls import path
from .views import DashboardStatsView, DashboardMonthlyStatsView, DashboardRecentActivityView

urlpatterns = [
    path('stats/', DashboardStatsView.as_view(), name='dashboard-stats'),
    path('monthly/', DashboardMonthlyStatsView.as_view(), name='dashboard-monthly'),
    path('recent-activity/', DashboardRecentActivityView.as_view(), name='dashboard-recent-activity'),
]

from django.urls import path

from .discover_views import DiscoverSummaryView, DiscoverView

urlpatterns = [
    path("summary/", DiscoverSummaryView.as_view(), name="discover-summary"),
    path("", DiscoverView.as_view(), name="discover"),
]

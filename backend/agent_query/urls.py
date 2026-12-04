from django.urls import path

from .views import AggregateView, ProfileView, QueryView, SchemaView

# Mounted under api/ (api/urls.py), before the data product routes.
urlpatterns = [
    path("dataproduct/<uuid:pk>/agent/schema/", SchemaView.as_view(), name="agent-query-schema"),
    path("dataproduct/<uuid:pk>/agent/profile/", ProfileView.as_view(), name="agent-query-profile"),
    path("dataproduct/<uuid:pk>/agent/aggregate/", AggregateView.as_view(), name="agent-query-aggregate"),
    path("dataproduct/<uuid:pk>/agent/query/", QueryView.as_view(), name="agent-query-query"),
]

from django.urls import path

from .views import (
    ConnectionDetailView,
    ConnectionDraftTestView,
    ConnectionListView,
    ConnectionRuntimeView,
    ConnectionSampleView,
    ConnectionTestView,
    ConnectionTypesView,
)

urlpatterns = [
    path("", ConnectionListView.as_view(), name="connection-list"),
    path("types/", ConnectionTypesView.as_view(), name="connection-types"),
    path("test/", ConnectionDraftTestView.as_view(), name="connection-draft-test"),
    path("internal/runtime/", ConnectionRuntimeView.as_view(), name="connection-runtime"),
    path("<uuid:connection_id>/", ConnectionDetailView.as_view(), name="connection-detail"),
    path("<uuid:connection_id>/test/", ConnectionTestView.as_view(), name="connection-test"),
    path("<uuid:connection_id>/sample/", ConnectionSampleView.as_view(), name="connection-sample"),
]

from django.urls import path

from .views import DatahubView


urlpatterns = [
    path("", DatahubView.as_view(), name="datahub-list"),
]

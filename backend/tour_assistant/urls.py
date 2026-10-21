from django.urls import path

from .views import TourAssistantAskView

urlpatterns = [
    path("ask/", TourAssistantAskView.as_view(), name="tour-assistant-ask"),
]

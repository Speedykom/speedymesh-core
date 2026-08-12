from django.urls import path

from .views import DomainViewSet

urlpatterns = [
    path("list/", DomainViewSet.as_view({"get": "list_domains"}), name="list-domains"),
]

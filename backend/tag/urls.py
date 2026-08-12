from django.urls import path

from .views import TagViewSet

urlpatterns = [
    path("", TagViewSet.as_view({"get": "list_tags", "post": "create"}), name="tag-list-create"),
]

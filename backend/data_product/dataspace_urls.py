from django.urls import path
from .dataspace_views import DataspaceAssetsView

urlpatterns = [
    path("assets", DataspaceAssetsView.as_view(), name="dataspace-assets"),
]

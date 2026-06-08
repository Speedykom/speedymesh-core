from django.urls import path
from .dataspace_views import DataspaceAssetsView, DataspaceAssetDetailView

urlpatterns = [
    path("assets", DataspaceAssetsView.as_view(), name="dataspace-assets"),
    path("assets/<uuid:asset_id>", DataspaceAssetDetailView.as_view(), name="dataspace-asset-detail"),
]

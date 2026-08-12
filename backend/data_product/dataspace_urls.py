from django.urls import path

from .dataspace_views import (
    AssetPolicyView,
    DataspaceAssetDetailView,
    DataspaceAssetsView,
    DataspaceAuditView,
    DataspaceTransferDetailView,
    DataspaceTransferRequestView,
)

urlpatterns = [
    path("assets", DataspaceAssetsView.as_view(), name="dataspace-assets"),
    path("assets/<uuid:asset_id>/policy", AssetPolicyView.as_view(), name="dataspace-asset-policy"),
    path("assets/<uuid:asset_id>", DataspaceAssetDetailView.as_view(), name="dataspace-asset-detail"),
    path("transfers", DataspaceTransferRequestView.as_view(), name="dataspace-transfer-request"),
    path("transfers/<str:transfer_id>", DataspaceTransferDetailView.as_view(), name="dataspace-transfer-detail"),
    path("audit", DataspaceAuditView.as_view(), name="dataspace-audit"),
]

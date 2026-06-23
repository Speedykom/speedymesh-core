from django.urls import path
from .dataspace_views import (
    DataspaceAssetsView,
    AssetPolicyView,
    DataspaceAssetDetailView,
    DataspaceTransferRequestView,
    DataspaceTransferDetailView,
    DataspaceAuditView,
)

urlpatterns = [
    path("assets", DataspaceAssetsView.as_view(), name="dataspace-assets"),
    path("assets/<uuid:asset_id>/policy", AssetPolicyView.as_view(), name="dataspace-asset-policy"),
    path("assets/<uuid:asset_id>", DataspaceAssetDetailView.as_view(), name="dataspace-asset-detail"),
    path("transfers/request", DataspaceTransferRequestView.as_view(), name="dataspace-transfer-request"),
    path("transfers/<uuid:provider_pid>", DataspaceTransferDetailView.as_view(), name="dataspace-transfer-detail"),
    path("audit", DataspaceAuditView.as_view(), name="dataspace-audit"),
]

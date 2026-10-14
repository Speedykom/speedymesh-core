from django.urls import path

from .views import (
    AssetPolicyView,
    DataspaceAssetDetailView,
    DataspaceAssetsView,
    DataspaceAuditView,
    DataspaceTransferDetailView,
    DataspaceTransferRequestView,
)

urlpatterns = [
    path("assets", DataspaceAssetsView.as_view(), name="dataspace-assets"),
    # <str:asset_id> and not <uuid:asset_id>: the contract serves asset URNs
    # (`urn:uuid:<uuid>`), and both that form and the bare UUID must reach the
    # same view; anything unparseable answers a 404 problem+json from the view
    # (SPEED-1287).
    path("assets/<str:asset_id>/policy", AssetPolicyView.as_view(), name="dataspace-asset-policy"),
    path("assets/<str:asset_id>", DataspaceAssetDetailView.as_view(), name="dataspace-asset-detail"),
    path("transfers", DataspaceTransferRequestView.as_view(), name="dataspace-transfer-request"),
    path("transfers/<str:transfer_id>", DataspaceTransferDetailView.as_view(), name="dataspace-transfer-detail"),
    path("audit", DataspaceAuditView.as_view(), name="dataspace-audit"),
]

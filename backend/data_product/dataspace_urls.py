from django.urls import path

from .dataspace_views import AssetPolicyView, DataspaceAssetsView

urlpatterns = [
    path("assets", DataspaceAssetsView.as_view(), name="dataspace-assets"),
    path("assets/<uuid:asset_id>/policy", AssetPolicyView.as_view(), name="dataspace-asset-policy"),
    path("audit", DataspaceAuditView.as_view(), name="dataspace-audit"),
]

from django.urls import path
from .dataspace_views import DataspaceAssetsView, DataspaceAuditView

urlpatterns = [
    path("assets", DataspaceAssetsView.as_view(), name="dataspace-assets"),
    path("audit", DataspaceAuditView.as_view(), name="dataspace-audit"),
]

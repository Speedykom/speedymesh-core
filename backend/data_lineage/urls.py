from django.urls import path

from .views import DataProductLineageByNameView, DataProductLineageView

urlpatterns = [
    path(
        "dataproduct/<uuid:data_product_id>/",
        DataProductLineageView.as_view(),
        name="data-product-lineage",
    ),
    path(
        "dataproduct/by-name/<str:name>/",
        DataProductLineageByNameView.as_view(),
        name="data-product-lineage-by-name",
    ),
]

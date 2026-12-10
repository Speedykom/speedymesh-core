from django.urls import path

from .views import EmbedTokenView, ProductMapsView

urlpatterns = [
    path("maps/<uuid:map_id>/embed-token", EmbedTokenView.as_view(), name="gis-embed-token"),
    path("products/<uuid:product_id>/maps", ProductMapsView.as_view(), name="gis-product-maps"),
]

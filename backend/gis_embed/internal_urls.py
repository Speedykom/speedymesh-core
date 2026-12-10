from django.urls import path

from .views import ProductDecisionsView

urlpatterns = [
    path("product-decisions", ProductDecisionsView.as_view(), name="gis-product-decisions"),
]

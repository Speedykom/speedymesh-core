from django.urls import path

from .views import DataProductAssistantView

urlpatterns = [
    # query AI model to retrieve data product's information
    path(
        "<str:pk>/query-model/",
        DataProductAssistantView.as_view({"post": "analyse_data"}),
        name="data-product-analyze-data",
    ),
]

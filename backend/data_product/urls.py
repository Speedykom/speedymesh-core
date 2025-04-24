from django.urls import path
from .views import DataProductAssistantView, DataProductViewSet, DataProductAccessViewSet, UsersAccessOnDataProductView, ValidationResultView

urlpatterns = [
    # Check uniqueness of DataProduct name
    path("/check-name/", DataProductViewSet.as_view(
        {'get': 'check_name'
    }), name='dataproduct-check-name'),

    # List all DataProducts or create a new one
    path("", DataProductViewSet.as_view({
        'get': 'list',
        'post': 'create'
    }), name='data-products-list'),

    # Retrieve, update, or delete a specific DataProduct by its ID
    path("/<str:pk>/", DataProductViewSet.as_view({
        'get': 'get',
        'put': 'update',
        'delete': 'destroy'
    }), name='data-product-detail'),

    # List versions of a specific Data Product YAML metadata representation
    path("/<str:pk>/<str:object_name>/versions/", DataProductViewSet.as_view({
        'get': 'list_object_versions'
    }), name='data-product-versions'),
    # Get specific YAML content for a particular version
    path("/<str:pk>/<str:object_name>/versions/<str:version_id>/", DataProductViewSet.as_view({
        'get': 'get_object_version'
    }), name='data-product-version-content'),

    # request access to a specific DataProduct
    path("/<str:pk>/request-access/", DataProductViewSet.as_view({
        'put': 'request_access'
    }), name='data-product-request-access'),

    path("/<str:pk>/authorized-entities/", DataProductAccessViewSet.as_view({
        'get': 'get_authorized_entities'
    }), name='data-product-get_authorized_entities'),

    # List users with access rights on a specific DataProduct
    path("/<str:pk>/users-access/", UsersAccessOnDataProductView.as_view(), name='data-product-users-with-roles'),

    # query AI model to retrieve data product's information
    path("/<str:pk>/query-model/", DataProductAssistantView.as_view({
        'post': 'analyse_data'
    }), name='data-product-analyze-data'),

    # Retrieve the latest ValidationResult of a data-product
    path("/validation-result/latest/", ValidationResultView.as_view(), name='latest-validation-result'),
]

from django.urls import path
from .views import DataProductViewSet, DataProductAccessViewSet

urlpatterns = [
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

]

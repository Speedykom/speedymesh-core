from django.urls import path
from .views import DataProductViewSet

urlpatterns = [
    # List all DataProducts or create a new one
    path('data-products/', DataProductViewSet.as_view({
        'get': 'list',
        'post': 'create'
    }), name='data-products-list'),

    # Retrieve, update, or delete a specific DataProduct by its ID
    path('data-products/<str:pk>/', DataProductViewSet.as_view({
        'get': 'get',
        'put': 'update',
        'delete': 'destroy'
    }), name='data-product-detail'),

    # List versions of a specific DataProduct
    path('data-products/<str:pk>/versions/', DataProductViewSet.as_view({
        'get': 'list_object_versions'
    }), name='data-product-versions'),

    # Upload a new version of a DataProduct
    path('data-products/<str:pk>/upload/', DataProductViewSet.as_view({
        'post': 'upload_object_version'
    }), name='data-product-upload'),

    # Delete a specific version of a DataProduct
    path('data-products/<str:pk>/delete-version/', DataProductViewSet.as_view({
        'delete': 'delete_object_version'
    }), name='data-product-delete-version'),
]

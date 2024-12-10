from django.urls import path
from .views import DataProductViewSet, DataProductAccessViewSet, UsersManagementOnDataProductView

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

    # List versions of a specific DataProduct
    path("/<str:pk>/versions/", DataProductViewSet.as_view({
        'get': 'list_object_versions'
    }), name='data-product-versions'),

    # request access to a specific DataProduct
    path("/<str:pk>/request-access/", DataProductViewSet.as_view({
        'put': 'request_access'
    }), name='data-product-request-access'),

    path("/<str:pk>/authorized-entities/", DataProductAccessViewSet.as_view({
        'get': 'get_authorized_entities'
    }), name='data-product-get_authorized_entities'),

    # List users with access rights on a specific DataProduct
    path("/<str:pk>/users-management/", UsersManagementOnDataProductView.as_view(), name='data-product-users-with-roles'),

]

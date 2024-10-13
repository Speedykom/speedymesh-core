
from django.urls import path
from .views import DataContractViewSet

urlpatterns = [
    # Retrieve, update, or delete a specific DataContract by its ID
    path("<str:pk>/", DataContractViewSet.as_view({
        'get': 'retrieve',
        'put': 'update',
        'delete': 'destroy'
    }), name='data-contract-detail'),

    # Retrieve all DataContracts
    path("", DataContractViewSet.as_view({
        'get': 'list',
        'post': 'create'
    }), name='data-contract-list'),
]

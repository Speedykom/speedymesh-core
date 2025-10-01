
from django.urls import path
from .views import DataContractViewSet, MinioWebhookView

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

    # List versions of a specific DataContract by its object name
    path("<str:object_name>/versions/", DataContractViewSet.as_view({
        'get': 'list_versions'
    }), name='data-contract-versions'),

    # Get the content of a specific version of a DataContract YAML file
    path("<str:pk>/<str:object_name>/versions/<str:version_id>/", DataContractViewSet.as_view({
        'get': 'get_object_version'
    }), name='data-contract-get-version'),

    # Validate a DataContract
    path("<str:pk>/trigger-validation/", DataContractViewSet.as_view({
        'post': 'trigger_validation'
    }), name='data-contract-validation'),

    #Trigger validation on MinIO event
    path("webhooks/minio/", MinioWebhookView.as_view(), name='minio-webhook'),
    
    # Rollback a DataContract to a previous version
    path("<str:pk>/rollback/", DataContractViewSet.as_view({
        'post': 'rollback'
    }), name='data-contract-rollback'),

    # Check uniqueness of DataContract name
    path("check-name/", DataContractViewSet.as_view(
        {'get': 'check_name'
    }), name='datacontract-check-name'),
]

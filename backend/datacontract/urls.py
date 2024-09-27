from .views import DataContractCreationViewSet
from django.urls import path, include

urlpatterns = [
    path('', DataContractCreationViewSet.as_view({
        # this method used for testing, since another member is workig on it 
        # we delete this comments in conflicts merging
        'post': 'create'
    }))
]

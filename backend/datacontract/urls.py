from .views import DataContractViewSet
from django.urls import path, include

urlpatterns = [
    path('', DataContractViewSet.as_view({
        'post': 'create'
    }))
]

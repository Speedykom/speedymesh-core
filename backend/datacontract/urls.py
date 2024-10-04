from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import DataContractViewSet

urlpatterns = [
    path('', DataContractViewSet.as_view({
        'get': 'list'
    }))
]

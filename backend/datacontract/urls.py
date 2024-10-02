from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import FindDataContractsFiltered

urlpatterns = [
    path('', FindDataContractsFiltered.as_view({
        'get': 'list'
    }))
]

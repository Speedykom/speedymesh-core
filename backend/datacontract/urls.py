from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import findDataContractsFiltered

router = DefaultRouter()
#GET /data_contracts/filter_by_date_interval/?start_date=X&end_date=Y
#GET /data_contracts/filter_by_name/?order=desc or asc
router.register(r'data_contracts', findDataContractsFiltered)

urlpatterns = [
    path('', include(router.urls)),
]

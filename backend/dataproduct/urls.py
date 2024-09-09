from django.urls import path
from .views import ObjectVersionListView

urlpatterns = [
    path('/<str:object_name>/versions/', ObjectVersionListView.as_view(), name='object_version_list'),
    path('/<str:object_name>/versions/<str:version_id>/', ObjectVersionListView.as_view(), name='object_version_detail'),
]

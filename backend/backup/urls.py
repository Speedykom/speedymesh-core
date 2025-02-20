from django.urls import path
from .views import  BackupViewSet, BackupRunSet

urlpatterns = [
    # List all Backups
    path("", BackupViewSet.as_view({
        'get': 'list',
    }), name='backup-list'),

    # Retrieve, or delete a specific Backup by its ID
    path("/<str:pk>/", BackupViewSet.as_view({
        'get': 'retrieve',
        'delete': 'destroy',
    }), name='backup-detail'),

    path("/<str:dag_id>/dagRuns",BackupRunSet.as_view({
        'get': 'list',
        'post': 'create'}),
    ),


]

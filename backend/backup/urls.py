from django.urls import path
from .views import  BackupView, BackupRunView

urlpatterns = [
    # List all Backups
    path("", BackupView.as_view({
        'get': 'list',
    }), name='backup-list'),

    # Retrieve, or delete a specific Backup by its ID
    path("/<str:pk>/", BackupView.as_view({
        'get': 'retrieve',
        'delete': 'destroy',
    }), name='backup-detail'),

    path("/<str:dag_id>/dagRuns",BackupRunView.as_view({
        'get': 'list',
        'post': 'create'}),
    ),


]

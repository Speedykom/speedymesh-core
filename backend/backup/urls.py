from django.urls import path
from .views import  BackupView, BackupRunView

urlpatterns = [
    # List all Backups
    path("", BackupView.as_view({
        'get': 'list',
    }), name='backup-list'),

    # Retrieve, enable/disable or delete a specific Backup by its ID
    path("/<str:pk>/", BackupView.as_view({
        'get': 'retrieve',
        'delete': 'destroy',
        'put': 'partial_update',
    }), name='backup-detail'),
    # List or create DAG runs for a specific backup
    path("/<str:dag_id>/dagRuns",BackupRunView.as_view({
        'get': 'list',
        'post': 'create'}),
    ),
    # Retrieve task instances for a specific DAG run
    path(
        "/<str:dag_id>/dagRuns/<str:dag_run_id>/taskInstances",
        BackupRunView.as_view({"get": "retrieve"}),
    ),
    # Retrieve task logs for a specific DAG run
    path(
        "/<str:dag_id>/dagRuns/<str:dag_run_id>/taskInstances/<str:task_id>/logs",
        BackupRunView.as_view({"get": "get_task_log"})
    )


]

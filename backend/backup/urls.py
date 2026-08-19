from django.urls import path

from .views import BackupFilesView, BackupRunView, BackupView

urlpatterns = [
    # List all Backups
    path(
        "",
        BackupView.as_view(
            {
                "get": "list",
            }
        ),
        name="backup-list",
    ),
    # Retrieve, or delete a specific Backup by its ID
    path(
        "<str:dag_id>/",
        BackupView.as_view(
            {
                "put": "partial_update",
            }
        ),
        name="backup-detail",
    ),
    # List or create DAG runs for a specific backup
    path(
        "<str:dag_id>/dagRuns",
        BackupRunView.as_view({"get": "list", "post": "create"}),
    ),
    # List available backup files for all services (single call to backup-api)
    path("files", BackupFilesView.as_view(), name="backup-files"),
    # Retrieve task instances for a specific DAG run
    path(
        "<str:dag_id>/dagRuns/<str:dag_run_id>/taskInstances",
        BackupRunView.as_view({"get": "retrieve"}),
    ),
    # Retrieve task logs for a specific DAG run
    path(
        "<str:dag_id>/dagRuns/<str:dag_run_id>/taskInstances/<str:task_id>/logs",
        BackupRunView.as_view({"get": "get_task_log"}),
    ),
]

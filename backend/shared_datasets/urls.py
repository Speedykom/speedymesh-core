from django.urls import path

from .views import DownloadParquetFileView, ListParquetFilesView

urlpatterns = [
    path("", ListParquetFilesView.as_view(), name="list_parquet_files"),
    path("download/<str:file_name>/", DownloadParquetFileView.as_view(), name="download_parquet_file"),
]

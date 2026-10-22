from django.urls import path

from .editor_views import PipelineChecksView, PipelineSavedTestRunView
from .sample_run_views import PipelineTestRunDetailView, PipelineTestRunView
from .views import (
    DHIS2View,
    MergePipelineCreateView,
    PipelineCheckNameView,
    PipelineDeleteView,
    PipelineDetailView,
    PipelineDownloadView,
    PipelineListView,
    PipelineUploadExternalFilesView,
    PipelineUploadView,
    TemplateView,
)

urlpatterns = [
    path("", PipelineListView.as_view()),
    path("check-name/", PipelineCheckNameView.as_view()),
    path("test-run/", PipelineTestRunView.as_view()),
    path("test-run/<uuid:run_id>/", PipelineTestRunDetailView.as_view()),
    path("<str:name>", PipelineDetailView.as_view()),
    path("<str:name>/checks/", PipelineChecksView.as_view()),
    path("<str:name>/test-run/", PipelineSavedTestRunView.as_view()),
    path("upload/", PipelineUploadView.as_view()),
    path("upload-external-files/", PipelineUploadExternalFilesView.as_view()),
    path("download/<str:name>", PipelineDownloadView.as_view()),
    path("delete/<str:name>", PipelineDeleteView.as_view()),
    path("template/", TemplateView.as_view()),
    path("template/<str:query>", TemplateView.as_view()),
    path("merge-pipeline/", MergePipelineCreateView.as_view()),
    path("dhis2/<str:resource>", DHIS2View.as_view(), name="dhis2-resource"),
]

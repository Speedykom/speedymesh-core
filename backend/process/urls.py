from django.urls import path

from .views import ProcessRunView, ProcessTaskView, ProcessView

urlpatterns = [
    # this gave me an error : list() got an unexpected keyword argument 'query'
    # re_path(r"(?P<query>.+)/$", ProcessView.as_view({"get": "list"})),
    # Assuming we want to match any non-empty string that doesn't contain a slash:
    path("<str:query>/<str:taskId>/", ProcessView.as_view({"get": "list"})),
    path("", ProcessView.as_view({"get": "list", "post": "create"})),
    path(
        # The action is get_dataset_info and its argument is dag_id. Routing to
        # a name the viewset does not define makes DRF raise AttributeError, so
        # every call answered 500: the data product list and the merge view both
        # ask for this per product (SPEED-1046).
        "/datasource/<str:dag_id>/",
        ProcessView.as_view({"get": "get_dataset_info"}),
    ),
    path(
        "/<str:dag_id>",
        ProcessView.as_view({"get": "retrieve", "post": "update", "put": "partial_update"}),
    ),
    path(
        "/<str:dag_id>/tasks",
        ProcessTaskView.as_view({"get": "retrieve_tasks"}),
    ),
    path(
        "/<str:dag_id>/dagRuns",
        ProcessRunView.as_view({"get": "list", "post": "create"}),
    ),
    path(
        "/<str:dag_id>/dagRuns/<str:dag_run_id>",
        ProcessRunView.as_view({"patch": "cancel"}),
    ),
    path(
        "/<str:dag_id>/dagRuns/<str:dag_run_id>/taskInstances",
        ProcessRunView.as_view({"get": "retrieve"}),
    ),
    path("/<str:dag_id>/dataset", ProcessView.as_view({"get": "get_dataset_info"})),
    path(
        "/<str:dag_id>/dagRuns/<str:dag_run_id>/taskInstances/<str:task_id>/logs",
        ProcessRunView.as_view({"get": "get_task_log"}),
    ),
]

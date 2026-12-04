from django.urls import path

from .run_status import DataProductRunStatusView
from .views import (
    AgentAccessContractBindingView,
    DataProductAccessViewSet,
    DataProductCatalogView,
    DataProductViewSet,
    UsersAccessOnDataProductView,
    ValidationResultsView,
    ValidationRunView,
    ValidationTrendView,
)

urlpatterns = [
    # Check uniqueness of DataProduct name
    path("/check-name/", DataProductViewSet.as_view({"get": "check_name"}), name="dataproduct-check-name"),
    path(
        "/permissions/",
        DataProductViewSet.as_view({"get": "get_user_data_products_permissions"}),
        name="data-products-permissions",
    ),
    path(
        "/permissions/<str:pk>/",
        DataProductViewSet.as_view({"get": "get_data_product_permissions"}),
        name="data-product-permissions",
    ),
    # Public catalog endpoint — no Keycloak scope required
    path("/catalog/", DataProductCatalogView.as_view(), name="data-product-catalog"),
    # List all DataProducts or create a new one
    path("", DataProductViewSet.as_view({"get": "list", "post": "create"}), name="data-products-list"),
    # Create a lightweight data product
    path(
        "/create-lightweight/",
        DataProductViewSet.as_view({"post": "create_lightweight"}),
        name="data-product-create-lightweight",
    ),
    # Batch DAG status for multiple DataProducts (custom action)
    # IMPORTANT: must be before the dynamic '/<str:pk>/' route
    path(
        "/batch-dag-status/",
        DataProductViewSet.as_view({"post": "batch_dag_status"}),
        name="data-product-batch-dag-status",
    ),
    # Retrieve, update, or delete a specific DataProduct by its ID
    path(
        "/<str:pk>/",
        DataProductViewSet.as_view({"get": "get", "put": "update", "delete": "destroy"}),
        name="data-product-detail",
    ),
    path(
        "/<str:pk>/governing-contract/",
        AgentAccessContractBindingView.as_view(),
        name="data-product-governing-contract",
    ),
    # State and time of the last run of the process that builds the product (SPEED-1996)
    path("/<str:pk>/run-status/", DataProductRunStatusView.as_view(), name="data-product-run-status"),
    # Preview a small sample of a specific DataProduct output
    path("/<str:pk>/preview/", DataProductViewSet.as_view({"get": "preview"}), name="data-product-preview"),
    # Download the (masked, filtered) preview data as CSV
    path(
        "/<str:pk>/preview/download/",
        DataProductViewSet.as_view({"get": "download_preview"}),
        name="data-product-preview-download",
    ),
    # Create a fresh SpeedyMesh Data Lens launch session
    path(
        "/<str:pk>/datalens-launch/",
        DataProductViewSet.as_view({"post": "datalens_launch"}),
        name="data-product-datalens-launch",
    ),
    # Consume a portal-signed SpeedyMesh Data Lens launch token exactly once.
    # DataLens calls this with the token from ?speedymesh_launch=<token> to
    # establish the session; the nonce claim (SET NX) makes replays fail.
    path(
        "/<str:pk>/datalens-consume-launch/",
        DataProductViewSet.as_view({"post": "datalens_consume_launch"}),
        name="data-product-datalens-consume-launch",
    ),
    # Publish a DataLens chart to Superset for a specific DataProduct
    path(
        "/<str:pk>/datalens-publish-chart/",
        DataProductViewSet.as_view({"post": "datalens_publish_chart"}),
        name="data-product-datalens-publish-chart",
    ),
    # List versions of a specific Data Product YAML metadata representation
    path(
        "/<str:pk>/<str:object_name>/versions/",
        DataProductViewSet.as_view({"get": "list_object_versions"}),
        name="data-product-versions",
    ),
    # Get specific YAML content for a particular version
    path(
        "/<str:pk>/<str:object_name>/versions/<str:version_id>/",
        DataProductViewSet.as_view({"get": "get_object_version"}),
        name="data-product-version-content",
    ),
    path(
        "/<str:pk>/authorized-entities/",
        DataProductAccessViewSet.as_view({"get": "get_authorized_entities"}),
        name="data-product-get_authorized_entities",
    ),
    # List users with access rights on a specific DataProduct
    path("/<str:pk>/users-access/", UsersAccessOnDataProductView.as_view(), name="data-product-users-with-roles"),
    # Retrieve the Validation Result(s) of a specific data-product
    path("/<str:pk>/validation-results/", ValidationResultsView.as_view(), name="data-product-validation-results"),
    # Run the product's contract validation again, or ask whether it is running (SPEED-1865)
    path("/<str:pk>/validation-runs/", ValidationRunView.as_view(), name="data-product-validation-runs"),
    # The product's compliance over a period, one point per run (SPEED-1870)
    path("/<str:pk>/validation-trend/", ValidationTrendView.as_view(), name="data-product-validation-trend"),
    # Verify non-empty Parquet file for the data product in MinIO
    path("/<str:pk>/has-data/", DataProductViewSet.as_view({"get": "has_data"}), name="data-product-has-data"),
]

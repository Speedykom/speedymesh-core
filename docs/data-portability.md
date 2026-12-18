# Data portability

Use these mechanisms to move non-personal data and content. Export permissions still apply. Review data classification and the recipient before transferring files.

## APIs and metadata

The REST API under `/api/` has an OpenAPI/Swagger reference at `/swagger/`, defined in `backend/core/urls.py`.
Product and contract list and detail endpoints return serialized metadata, including schema and version references.
Version endpoints return retained product and contract YAML inside JSON responses through `get_object_version` in their respective `views.py` files.
Database version records do not guarantee retained object versions; the supplied Compose setup does not enable bucket versioning, so a default instance cannot promise retrieval of older objects.
The portal also renders contract YAML from its metadata in `frontend/src/pages/data-contracts/[id].tsx`.

Browse [backend API implementations](../backend/), [product export handlers](../backend/data_product/api_views.py), [token and preview handlers](../backend/data_product/views.py) and [portal sources](../frontend/).

## Dataset and audit exports

| Mechanism | Output and boundary | Implementing path |
| --- | --- | --- |
| Product preview download | CSV at `/api/dataproduct/<id>/preview/download/`; masking and access-dependent row caps apply. | `backend/data_product/urls.py`, `backend/data_product/views.py:download_preview` |
| Owner-created token download | Stored Parquet at `/api/external/v1/dataproduct/download/<token>/`; the token expires and the caller must also authenticate. | `backend/data_product/views.py:DataProductTokenViewSet` |
| Exposed product download | Parquet, CSV or XLSX at `/api/external/v1/exposed/<token>/download`, using `format=parquet`, `csv` or `excel`; a valid exposure is needed. | `backend/data_product/api_views.py`, `backend/data_product/exports.py` |
| Data Space transfer | Accepted HTTP-PUSH transfers support Parquet, CSV and JSON with configured authorization and targets and a separately running transfer worker. | `backend/dataspace/transfer_worker.py`, `backend/dataspace/transfer_options.py` |
| Shared-dataset import, optional | Lists and downloads external Parquet files at `/api/shared-datasets/` and `/api/shared-datasets/download/<file_name>/` with bearer authorization and a publisher token; both the module and its publisher integration must be enabled. | `backend/shared_datasets/urls.py`, `backend/shared_datasets/views.py` |
| Pipeline definition download | `/api/pipeline/download/<name>` normally returns the stored HPL text as a JSON encoded string, not a directly reusable HPL file. | `backend/pipeline/urls.py`, `backend/pipeline/views.py:PipelineDownloadView`, `backend/core/settings.py` |
| Data Space activity export | CSV at `/api/dataspace-approvals/dataspace-activity/export/`, with the same tenant scope, search and filters as the activity list. | `backend/dataspace_approval/urls.py`, `backend/dataspace_approval/views.py:DataspaceActivityExportView` |
| Audit export | CSV or JSON at `/api/audit-logs/export/`, scoped to the caller and capped by the export limit. | `backend/audit_log/urls.py`, `backend/audit_log/views.py:AuditLogExportView` |

From the repository root, start the transfer worker separately in the running backend container with `ENV_FILE=.env docker compose --env-file .env -f docker-compose.dev.yml exec backend python manage.py run_dataspace_transfer_worker`. Neither supplied Compose stack starts it automatically.
Audit export selects CSV or JSON with `export_format=csv` or `export_format=json`.

Token and exposure downloads read the stored product file; they do not call the preview masking function.
Do not treat preview masking as anonymization of the stored dataset. Publish an approved, non-personal output when that is the intended sharing boundary.

## Imports and connections

Schema import accepts CSV, Parquet, JSON, NDJSON and XLSX, in `backend/utils/schema_import.py`; the import endpoint is `/api/datacontract/import-file/`.
Pipeline source-file upload accepts XLS, XLSX, CSV, XML, JSON and Parquet with extension and MIME checks in `backend/pipeline/views.py`.
It requires the user's Hop workspace to be running in full mode.
Hop pipeline uploads accept `.hpl` definitions through `PipelineUploadView` in the same file.
Connection implementations for DHIS2, FHIR R4, REST APIs and HTTPS CSV files live in `backend/connection/connectors/`; endpoint allowlists and credentials must be configured.

The connection registry also includes a publisher-specific HTTPS snapshot connector with a share credential and versioned JSON response; it needs a separately configured publisher.

## Catalogue and database access

Data Space assets and policies use JSON-LD with DCAT, ODRL and Dataspace Protocol vocabulary at `/api/dataspace/assets` and `/api/dataspace/assets/<id>/policy`.
The optional analytics stack uses ClickHouse SQL; its ingestion operator connects with `clickhouse_driver.Client` and executes SQL.
Operators can grant separate read-only SQL access to approved non-personal analytical tables. Keep those database credentials separate from portal permissions.

Core persistence uses PostgreSQL and S3-compatible MinIO storage; full mode also has Airflow and Superset PostgreSQL databases and ClickHouse data volumes.
For a system migration, take standard PostgreSQL logical dumps with `pg_dump`, export analytical tables with the database tools, and copy object storage using an S3 client. Restore and validate them in an isolated environment. This is an operator procedure, not a portal export or an automated backup service supplied by the development stack.

The optional DataHub ingestion scripts provide metadata integration; the backend DataHub module has no API routes.

See [platform independence](platform-independence.md) and [privacy and data protection](privacy-and-data-protection.md) before moving a complete instance.

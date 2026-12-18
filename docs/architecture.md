# Technical architecture

The default development stack runs the portal, API, identity provider, database, cache, object storage and upload scanner.
Pipeline execution and analytics are optional profiles; `make dev-full` enables both.

## Components

| Component | Role and communication | Implementation |
| --- | --- | --- |
| Portal | Next.js frontend calls the backend API and redirects sign-in to Keycloak. | `frontend/src/common/hooks/use-auth.tsx`, `frontend/src/common/redux/api.ts` |
| Backend API | Django handles domain objects and calls the other services. | `backend/api/urls.py`, `backend/core/settings.py` |
| Identity provider | Keycloak stores accounts, groups, roles and authorization policies. | `keycloak/dev/speedymesh-realm.json` |
| Database | PostgreSQL persists backend and identity data. | `docker-compose.dev.yml` |
| Cache | Valkey supplies shared Redis-compatible state. | `docker-compose.dev.yml`, `backend/core/settings.py` |
| Object storage | MinIO stores uploads, pipeline definitions and product and contract objects through its S3 API. | `backend/utils/minio.py`, `docker-compose.dev.yml` |
| Malware scanner | Backend upload handlers call ClamAV over the container network. | `backend/utils/clamav.py` |
| Orchestration, optional | Airflow runs process tasks using DAGs and plugins from this tree. | `airflow/dags/`, `airflow/plugins/` |
| Pipeline engine, optional | Apache Hop supplies editable workspaces and the execution server. | `hop/`, `backend/hop/`, `docker-compose.dev.yml` |
| Analytics store, optional | ClickHouse stores analytical tables. | `clickhouse/`, `airflow/plugins/` |
| BI, optional | Superset supplies charts, dashboards and portal embeds, with PostgreSQL metadata and a worker. | `superset/`, `docker-compose.dev.yml` |
| Local proxy, full mode | Nginx routes the portal, identity and embedded editors on local origins. | `dev/nginx.conf`, `docker-compose.dev-full.yml` |
| Catalogue integration, optional | DataHub ingestion scripts send metadata to a separately configured catalogue service. | `datahub/ingest_all_sources.sh`, `datahub/datasources/` |

Browse the [backend](../backend/), [frontend](../frontend/), [identity configuration](../keycloak/), [Airflow](../airflow/), [Hop](../hop/), [Superset](../superset/), [ClickHouse](../clickhouse/) and [DataHub ingestion](../datahub/) sources.

## Main backend modules

The module names below are directories under `backend/`.

| Modules | Responsibility |
| --- | --- |
| `accounts`, `users`, `organization`, `team`, `invitations`, `roles` | Account operations, directory mirrors, membership, invitations and roles. |
| `connection`, `pipeline`, `hop`, `process` | Source connections, pipeline definitions, editor workspaces and process chains. |
| `data_contract`, `data_product`, `data_lineage`, `domain`, `tag` | Schemas and quality rules, products, lineage and classification. |
| `access_request`, `policy_team`, `dataspace_approval` | Access and publication review decisions. |
| `dataspace`, `tenant_mgmt` | Catalogue publications, transfer records and participant identity integration. |
| `audit_log`, `notification`, `badge_counts` | Event records, user notifications and navigation counts. |
| `search`, `dashboard`, `supersets` | Discovery, dashboard records and optional BI integration. |

## From source to published product

1. A user creates a connection and tests its endpoint and credentials through the connection API.
2. A pipeline uses a connection or uploaded source files; Hop pipeline definitions are stored in object storage.
3. In the full stack, Airflow orchestrates pipeline execution and the downstream ClickHouse and Superset tasks.
4. A product may reference a contract version; linked products follow a newly published version, and output ports carry the contract identifier and version only when a contract is linked.
5. Data Space publication records track review before publication; published assets carry catalogue metadata and usage policies.
6. External sharing uses configured connectors and accepted transfers; the transfer worker sends supported HTTP-PUSH payloads.

From the repository root, start the transfer worker separately in the running backend container with `ENV_FILE=.env docker compose --env-file .env -f docker-compose.dev.yml exec backend python manage.py run_dataspace_transfer_worker`. Neither supplied Compose stack starts it automatically.

See the [API entry points](../backend/core/urls.py). Use [data portability](data-portability.md) for export formats and [the user guide](user-guide.md) for portal steps.

## Authentication and authorization

The portal redirects to Keycloak and sends the returned authorization code to the backend for token exchange.
The Keycloak middleware requires bearer authorization on protected routes and checks the scope assigned to the HTTP method.
Views add object ownership, membership and role checks; product permissions also use the policies in the development realm.
Optional modules have configuration switches and separate route mounting.

## Configuration

Local settings start in `.env.example`; Make creates `.env` and Compose passes the values into services.
Backend settings live in `backend/core/settings.py`; portal settings use environment values and theme resources under `frontend/`.
Realm import, upload defaults and optional integration settings live in `keycloak/dev/`, `upload-policy/` and `dev/`.

The development Compose files use local HTTP and broad development permissions. Configure a production environment separately; see [privacy and data protection](privacy-and-data-protection.md).

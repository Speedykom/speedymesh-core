# Platform independence

The development stack runs containers on a host chosen by the operator and does not require a hosted application service.
Docker Engine is supported; Docker Desktop is an optional development tool, not a mandatory application service.

## Runtime inventory

The table names every service in [the base Compose file](../docker-compose.dev.yml) and [the full-mode override](../docker-compose.dev-full.yml). Initializers exit after setup. Licence names describe the main upstream project, not every library or operating-system package inside an image. Preserve the notices of all bundled components.

| Component and Compose services | Required or optional | Version in this tree | Main upstream licence | Open source |
| --- | --- | --- | --- | --- |
| Backend and storage initializer: `backend`, `storage-init` | Core | Python 3.11.18, Django 4.2.20 | PSF License Agreement; BSD-3-Clause for Django; Core Apache-2.0 | Yes |
| Portal: `frontend` | Core | Node.js 22.22.0, Next.js 15.5.9 | MIT for Node.js and Next.js; Core Apache-2.0 | Yes |
| Identity: `keycloak` | Core | Keycloak 26.4.7 | Apache-2.0 | Yes |
| Database: `postgres` | Core | PostgreSQL 16.6 | PostgreSQL | Yes |
| Cache: `valkey` | Core | Valkey 8.1.3 | BSD-3-Clause | Yes |
| Object storage: `storage` | Core | pgsty/minio RELEASE.2026-08-04T00-00-00Z | see upstream | MinIO upstream is open source; exact image bundle needs verification |
| Upload scanning: `clamav` | Core | ClamAV 1.5.4 | GPL-2.0 | Yes |
| Local routing: `dev-proxy` | Full mode | Nginx 1.28 Alpine | BSD-2-Clause | Yes |
| Pipeline state initializer: `pipeline-init` | Pipelines | Same Python backend image | PSF License Agreement; Core Apache-2.0 | Yes |
| Template initializer: `pipeline-templates` | Pipelines | pgsty/mc RELEASE.2026-09-16T00-00-00Z | see upstream | MinIO client upstream is open source; exact image bundle needs verification |
| Workspace image and on-demand workspaces: `hop-workspace-image` | Pipelines | Custom Hop 2.19.0 hotfix base | see upstream | Apache Hop upstream is open source; custom base image licensing and source availability need verification |
| Execution: `hop-server` | Pipelines | Apache Hop 2.19.0 | Apache-2.0 | Yes |
| Orchestration: `airflow-init`, `airflow-api-server`, `airflow-scheduler`, `airflow-dag-processor`, `airflow-triggerer` | Pipelines | Apache Airflow 3.2.2 | Apache-2.0 | Yes |
| Orchestration metadata: `airflow-db` | Pipelines | PostgreSQL 16.6 | PostgreSQL | Yes |
| Analytics: `clickhouse` | Analytics | ClickHouse 25.8 | Apache-2.0 | Yes |
| BI: `superset`, `superset-worker` | Analytics | Apache Superset 6.1.0 | Apache-2.0 | Yes |
| BI metadata: `superset-db` | Analytics | PostgreSQL 16.6 | PostgreSQL | Yes |
| Catalogue ingestion, not a Compose service | Separate optional configuration | acryl-datahub 1.0.0.2 | see upstream | DataHub upstream is open source; no server distribution is selected here |

No mandatory component is identified as closed source. The exact pgsty storage image bundle still needs a licence and source-availability check before relying on it as DPG evidence. The custom optional Hop workspace image needs the same check. These are explicit evidence gaps, not assertions that the images are proprietary.

MinIO is used through its S3 API, but the development stack selects the pgsty image rather than providing a tested alternative storage service.
Test compatibility before replacing infrastructure components. A protocol-compatible replacement is not automatically equivalent to the supplied stack.

See [NOTICE](../NOTICE) for selected library and font notices. Image versions and dependencies are recorded in the Compose files, Dockerfiles, `backend/requirements.txt`, `frontend/package-lock.json` and the optional service requirements files. The first build downloads packages; fully offline deployment needs separate preparation.

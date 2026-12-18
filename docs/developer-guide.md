# Developer guide

## Prerequisites and startup

Clone this repository with Git and enter its root directory before running the commands below; see the [README requirements](../README.md#requirements).
Install Docker Engine with Compose v2.20 or newer, GNU Make and OpenSSL, and start the Docker daemon; use Compose v2.24.4 or newer for full mode.
Allow at least 8 GB of Docker memory, with 12 GB recommended, and 15 GB of disk space.
The first build and ClamAV definition updates need internet access; the images supply Python 3.11 and Node.js 22.
ARM hosts need AMD64 emulation for the ClamAV container and Hop workspaces.
Keep local ports 3000, 8000, 8080, 9000 and 9001 free, plus 8081 and 8088 for full mode.
Use a browser that resolves `auth.localhost` to loopback.

```sh
make dev
```

This target creates local secrets, builds Core, imports the development realm and waits for service health checks.
Local development builds Keycloak from `keycloak/dev/Dockerfile`.
Open exactly `http://localhost:3000/` and choose Sign in; use `admin` with `DEV_ADMIN_PASSWORD` from `.env`.
Keycloak bootstrap administration uses `bootstrap-admin` with `KEYCLOAK_ADMIN_PASSWORD` from `.env`.
The realm includes a Development organization, a Core team and Data Space roles for the development account.

For pipeline execution and dashboards, run:

```sh
make stop
make dev-full
```

Full mode adds missing optional secrets without replacing existing settings and enables pipelines and analytics.
`DOCKER_GID` grants the backend access to the Docker socket group. When creating the environment file, `make setup` persists a nonempty numeric `DOCKER_GID` inherited from the shell, for example `DOCKER_GID=990 make setup`. Otherwise it detects the socket group on Linux and uses `0` on Docker Desktop or if the socket cannot be read. An empty shell value uses detection; a nonnumeric value fails. Existing environment files remain unchanged. `make setup-full` uses the same rule only when adding a missing `DOCKER_GID` entry and preserves any entry already present.
It mounts the host Docker socket into the backend to provision Hop workspaces, which grants control of the Docker host.
Use this mode only on a development machine with synthetic data.

| Service | Local port | Account |
| --- | --- | --- |
| Portal | 3000 | `admin`, password from `DEV_ADMIN_PASSWORD` |
| Backend reference | 8000, route `/swagger/` | Development reference is available while DEBUG is enabled. |
| Keycloak | 8080, browser host `auth.localhost` | `bootstrap-admin`, password from `KEYCLOAK_ADMIN_PASSWORD` |
| Object API and console | 9000 and 9001 | `core-dev`, password from `MINIO_SECRET_KEY` |
| Airflow, full mode | 8081 | Keycloak `admin`, or service account `airflow` with `DEV_AIRFLOW_ADMIN_PASSWORD` |
| Superset, full mode | 8088 | Keycloak `admin`, or `superset-admin` with `DEV_SUPERSET_ADMIN_PASSWORD` |

Published ports bind to loopback; database and cache ports remain on the container network.
Realm changes are imported only for a new realm, so an existing environment needs manual realm updates or a reset.

## Repository layout

| Path | Contents |
| --- | --- |
| [backend/](../backend/) | Django apps, API routes, models and migrations |
| [frontend/](../frontend/) | Next.js pages, modules, translations and themes |
| [keycloak/](../keycloak/) | Realm, login theme and authorization policies |
| [hop/](../hop/), [airflow/](../airflow/) | Pipeline definitions, runtime images, DAGs and plugins |
| [clickhouse/](../clickhouse/), [superset/](../superset/) | Analytics and BI image configuration |
| [minio/](../minio/), [clamav/](../clamav/), [upload-policy/](../upload-policy/) | Storage initialization, scanning support and upload limits |
| `dev/`, `docker-compose.dev*.yml`, `Makefile`, `.env.example` | Local development wiring |

See the module responsibilities in [architecture](architecture.md).

## Local workflow

`make start` rebuilds and starts Core; `make logs` follows service logs and `make stop` preserves volumes.
`make reset` asks for the word `reset` before deleting development volumes and keeps `.env`.
Changing a password in `.env` does not rotate passwords already stored in the services.

## CI checks

To run the [workflow](../.github/workflows/ci.yml) commands locally, install host Python 3.12 with pip and Node.js 22 with npm.
Run these checks from the repository root, except the frontend block:

```sh
python -m json.tool keycloak/dev/speedymesh-realm.json > /dev/null
python -m pip install ruff==0.16.0
ruff check backend
python -m compileall -q backend
```

```sh
cd frontend
npm ci --ignore-scripts
npx next lint
```

The CI runtime versions are Python 3.12 and Node.js 22.
Pull request CI also requires the confirmation line from the pull request template, ticked, on a line of its own in the pull request description.
The history job scans Git history with Gitleaks v8.21.2 in Docker, using `.gitleaks.toml` and all refs and root commits.
Run the exact scanner command from the workflow on a machine with Docker.
These checks validate syntax, lint, configuration and secret patterns. They are not a functional regression suite. Exercise changed portal and API behavior with synthetic data before submitting a contribution.

## Add a backend app

Follow an existing app such as `backend/connection/`:

1. Create an app directory with `apps.py`, models, serializers, views and `urls.py` as needed.
2. Register it in `INSTALLED_APPS` in `backend/core/settings.py` and mount its routes in `backend/api/urls.py`.
3. Set `keycloak_scopes` on protected views and add object and organization checks following the existing views.
4. Add migrations for model changes and update the identity policies when adding scopes.
5. Rebuild the development image and verify authorized and denied requests.

This structure is used by `backend/connection/`, and the central middleware checks each protected view's method scopes.

## Add a frontend page

Follow `frontend/src/pages/pipelines/index.tsx` and its module under `frontend/src/modules/pipeline/`:

1. Create a file under `src/pages/` for the route and keep feature components in `src/modules/`.
2. Use the existing layout, permission checks and API hooks.
3. For an optional module, follow the server-side module gate used by Data Space pages.
4. Add interface strings to the English and French JSON resources in `src/common/locales/`.
5. Run the frontend lint check and verify the page under the roles it supports.

The pages directory defines routes, and Data Space pages use `notFoundUnlessModuleEnabled` to hide disabled modules.

## API reference

The API is mounted at `/api/`; `backend/core/urls.py` builds an OpenAPI/Swagger reference with drf-yasg at `/swagger/`.
When DEBUG is off, the Swagger UI is wrapped in Django admin session authorization.
View annotations such as `swagger_auto_schema` document methods, input fields and responses.

Read [CONTRIBUTING.md](../CONTRIBUTING.md) and [CLA.md](../CLA.md) before submitting work.

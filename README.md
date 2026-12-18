# SpeedyMesh Core

SpeedyMesh Core is an open source implementation of the data mesh and data space approach for sovereign data exchange. It lets organisations and public institutions integrate data from existing systems, publish it as governed data products with open data contracts, and exchange it within an organisation, between organisations and across borders. Each participant decides what it publishes, under which usage policy, and who may receive it.

The platform is sector-agnostic: domains, data products and data contracts are configurable, so the same platform can serve health and One Health as well as minerals, agriculture, energy, climate or public services. It is light enough to run on a single machine for development and evaluation, and it is built for national and cross-border setups in which every participant runs its own instance and connects through a data space connector.

## What it provides

- **Data products**: owned by teams, versioned, discoverable in a catalogue, with output ports aligned to the Open Data Product Standard (ODPS).
- **Open data contracts**: schemas, quality rules and usage descriptions based on the Open Data Contract Standard (ODCS). Draft schemas can be inferred from CSV, Parquet, JSON and Excel files.
- **Data space**: a catalogue in DCAT with ODRL usage policies in the Dataspace Protocol vocabulary, a publication and approval workflow, and an adapter interface for Dataspace Protocol connectors such as Eclipse Dataspace Components. It follows the data space concepts of the International Data Spaces Association (IDSA): participants, connectors, catalogues, usage policies and verifiable identities. Participants can receive decentralised identifiers (DIDs) and verifiable credentials through a separately configured identity hub and issuer service.
- **Access governance**: access requests with approval, team and organisation roles, masking driven by the data contract, single sign-on with OpenID Connect, and an audit trail.
- **Integration and interoperability**: connectors for DHIS2, HL7 FHIR R4, REST APIs and files, visual pipelines with Apache Hop, orchestration with Apache Airflow, and a documented OpenAPI interface.
- **Analytics**: ClickHouse for analytical storage and Apache Superset for charts and dashboards, embedded in the portal.
- **Sovereign AI ready**: an optional connector to a separate AI governance service that controls model access, data permissions, budgets and audit, and can route to models you host yourself. Nothing is sent to an AI provider unless you configure one.

## Designed for

- **Sovereignty**: SpeedyMesh Core can be hosted on premises or in a cloud of your choice. No hosted software service is required; the first build and virus definition updates download packages from the internet. See [platform independence](docs/platform-independence.md) for image licence and source evidence gaps.
- **Resource-constrained environments**: For development, allocate at least 8 GB of memory to Docker, with 12 GB recommended. Actual requirements depend on the enabled services and workload. Pipelines, analytics and other capabilities are optional profiles that you add when you need them.
- **Plug and play**: optional modules are switched on per deployment, and existing systems connect through the supported connectors.
- **Many languages**: the portal ships in English and French. Further languages are added as translation resources.

## Quick start

Install Docker with Compose v2, GNU Make and OpenSSL, then run:

```sh
make dev
```

This creates `.env` with random local secrets, builds the application images, imports the development realm, initializes object storage, applies database migrations and starts the services. The command waits for the application health checks. The first run can take several minutes while images, packages and virus definitions download.

Open <http://localhost:3000>. Choose **Sign in** and use:

- Username: `admin`
- Password: the `DEV_ADMIN_PASSWORD` value in `.env`

The first realm import creates this development team administrator, a Development organization and a Core team. The account also has `dataspace_user` and `dataspace_manager` roles. Switch to **Data Space** or open <http://localhost:3000/dataspace> after signing in.

The development realm uses broad permissions for this single local account. Use synthetic data with this setup.

## Requirements

- Docker Engine or Docker Desktop with Compose v2.20 or newer and a running daemon
- GNU Make, OpenSSL and an internet connection for the first build and virus definition updates
- At least 8 GB of memory available to Docker, with 12 GB recommended, and 15 GB of free disk space
- A current browser that resolves `*.localhost` to loopback
- Free local ports 3000, 8000, 8080, 9000 and 9001

Application runtimes are supplied by the images: Python 3.11 and Node.js 22. ClamAV runs as an AMD64 container. ARM machines need AMD64 emulation enabled in Docker.

## Services and ports

All published ports bind to `127.0.0.1`.

| Service | Address | Purpose |
| --- | --- | --- |
| Frontend | <http://localhost:3000> | Development portal |
| Backend | <http://localhost:8000/swagger/> | API and interactive API reference |
| Keycloak | <http://auth.localhost:8080> | Sign-in and development realm administration |
| Object storage | <http://localhost:9000> | S3-compatible API |
| Storage console | <http://localhost:9001> | Object browser |
| PostgreSQL | Container network only | Application and identity persistence |
| Valkey | Container network only | Sessions, channels and shared state |
| ClamAV | Container network only | Required upload virus scanner |
| Storage initializer | No port | Creates application buckets, then exits |

The S3-compatible service uses the public `pgsty/minio` image. Its console credentials are `MINIO_ACCESS_KEY` and `MINIO_SECRET_KEY` from `.env`.

`auth.localhost` routes to loopback in the browser and to Keycloak on the container network. This lets browser sign-in and backend token requests use the same public identity address without editing a hosts file. Keep the frontend at `http://localhost:3000` because the realm allows that exact redirect origin.

The default stack starts Core only. The optional `pipelines` and `analytics` profiles add execution and dashboards through `make dev-full`. DataHub and external federation require separate configuration.

Data Space starts with a local Development tenant and empty request and publication lists. A local tenant does not provide external identity credentials or a federation connector. Policy signing is optional in development and is unset by default. Email delivery is also unconfigured; local sign-in does not require email.

## Pipelines and dashboards

With Compose v2.24.4 or newer, run:

```sh
make dev-full
```

This adds missing optional secrets to `.env` and starts both profiles with `docker-compose.dev-full.yml`. Existing values are preserved. `make dev` still starts Core only. Run `make stop` before switching modes. Logs, stop and reset cover both profiles.

The `pipelines` profile builds Hop workspaces and Airflow with the DAGs and plugins in `airflow/`, seeds templates into object storage, and starts the Hop execution server and Airflow services. The `analytics` profile builds ClickHouse and Superset with a metadata database and worker. Use both for complete pipeline runs, which include ClickHouse ingestion and Superset dataset registration.

The portal stays at <http://localhost:3000>. Airflow uses <http://localhost:8081> and Superset <http://localhost:8088>; both accept `admin` through Keycloak. The local service accounts are `airflow` with `DEV_AIRFLOW_ADMIN_PASSWORD` and `superset-admin` with `DEV_SUPERSET_ADMIN_PASSWORD`.

If the realm was already imported, its stored configuration is kept. For existing development data, update the Superset client with the redirect URI `http://localhost:8088/oauth-authorized/keycloak`, the web origin `http://localhost:8088`, and the `admin` user's `superset_admin` client role. Under **Users > Permissions**, enable permissions and attach a client policy for `speedymesh-core` to the **impersonate** permission. The backend needs this permission to obtain a short-lived token for the signed-in caller when listing charts, dashboards and preparing embeds. Alternatively, reset development volumes to import the complete development realm again; this deletes development data.

After starting the full stack, sign in to Superset as `admin` and create a chart and dashboard from a dataset. The portal's **Charts** and **Dashboards** pages should list them. Open the dashboard in the portal to check that the embedded chart renders. Embedding allows `http://localhost:3000`; keep that exact portal origin. Superset uses a fixed public guest-token audience, while the API continues to enforce the caller's dashboard and data-product access.

Set `DHIS2_ALLOWED_HOSTS` in `.env` to the exact HTTPS host names you will use, then restart with `make dev-full`. Supply that instance's credentials through the portal; no DHIS2 server is bundled. Validate a connection, create a pipeline, open its Hop editor, check `/api/hop/checkout/`, and run a process chain. Its dataset becomes available for charts and dashboards in Superset.

The full override mounts `/var/run/docker.sock` into the backend to provision workspaces as Hop's unprivileged user on the project's default network. This grants control of the Docker host and is for local development only. `DOCKER_GID` grants the backend access to the Docker socket group. When creating the environment file, `make setup` persists a nonempty numeric `DOCKER_GID` inherited from the shell, for example `DOCKER_GID=990 make setup`. Otherwise it detects the socket group on Linux and uses `0` on Docker Desktop or if the socket cannot be read. An empty shell value uses detection; a nonnumeric value fails. Existing environment files remain unchanged. `make setup-full` uses the same rule only when adding a missing `DOCKER_GID` entry and preserves any entry already present. Workspace containers are outside Compose: save work and stop them through the portal before stopping or resetting the stack.

The local proxy serves the editor on the portal origin and supports Superset's Keycloak paths. Cookie settings in `dev/` allow local HTTP. All published ports bind to loopback. Reserve the two extra ports and allow additional memory and disk space. Hop workspaces need AMD64 emulation on ARM machines.

## Development commands

```sh
make help
make logs
make stop
make start
```

`make stop` preserves data. Source changes are included when `make start` rebuilds the images. Database, identity, storage and virus definition data live in named volumes.

To delete development data:

```sh
make reset
```

Type `reset` at the prompt. The command keeps `.env`, so the next `make dev` reuses the same generated credentials.

`make setup` never overwrites an existing `.env`. Keep this file local. Editing a password in `.env` does not rotate passwords already stored in PostgreSQL or Keycloak. For a fresh development environment, stop the stack, reset its volumes, delete `.env`, and run `make dev` again.

## Realm import and administrator access

`docker-compose.dev.yml` mounts `keycloak/dev/speedymesh-realm.json` into `/opt/keycloak/data/import/` and starts Keycloak with `start-dev --import-realm`. Keycloak substitutes `${CLIENT_SECRET}`, `${DEV_ADMIN_PASSWORD}`, `${SUPERSET_CLIENT_SECRET}` and `${AIRFLOW_CLIENT_SECRET}` from the container environment when it imports the realm. [Keycloak documents this import mechanism](https://www.keycloak.org/server/importExport).

The import runs only when the `speedymesh` realm does not yet exist. Use the Keycloak console to change an existing realm, or reset the development volumes to import it again.

To administer the realm, open <http://auth.localhost:8080/admin/> and sign in to the `master` realm using `KEYCLOAK_ADMIN_USERNAME` and `KEYCLOAK_ADMIN_PASSWORD` from `.env`. This bootstrap account manages identity configuration. The `admin` account in the `speedymesh` realm signs in to the portal.

## Project layout

```text
backend/              Django API, domain models and migrations
frontend/             Next.js portal and themes
keycloak/dev/         Generic local development realm
hop/                  Pipeline components and templates
airflow/              Pipeline DAGs and plugins
clickhouse/           Analytics database configuration
superset/             Dashboards and charts
minio/                Object storage template initializer
dev/                  Optional local integration configuration
clamav/               Virus scanner support
upload-policy/        Upload policy defaults
docker-compose.dev.yml
docker-compose.dev-full.yml
Makefile
.env.example
```

## Documentation

See the [documentation index](docs/README.md) for architecture, developer and user guides, data portability and Digital Public Good evidence. Project policies cover [governance](GOVERNANCE.md), [trademarks](TRADEMARKS.md) and [security reporting](SECURITY.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development and contribution guidance.

## License

Copyright 2024-2026 Speedykom GmbH.

SpeedyMesh Core is licensed under the [Apache License 2.0](LICENSE). Third-party components retain their respective licenses and notices.

See [TRADEMARKS.md](TRADEMARKS.md) for use of the SpeedyMesh name and logo.

## Built on SpeedyMesh Core

- AU-DOHP, the African Union Digital One Health Platform
- RePAN, Regional Pandemic Analytics
- COHIS
- ICGLR-RMDB

SpeedyMesh Core is developed and maintained by Speedykom GmbH.

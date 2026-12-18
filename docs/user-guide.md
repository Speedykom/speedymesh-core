# Portal user guide

Start at `/` and choose Sign in; the portal redirects to Keycloak and returns to the portal after authentication.
Use the development account only with synthetic data; see [the developer guide](developer-guide.md).

Available pages depend on the enabled modules, your roles and organization or team membership.
A missing menu entry or denied page can be an access decision. Ask your administrator to check membership and permissions.

## Organizations, teams and accounts

| Route | What to do |
| --- | --- |
| `/organizations` | Administrators with organization read permission can view the organization list. |
| `/organizations/teams` and `/teams/[id]` | Open team management or a team detail page to inspect membership. |
| `/accounts` | Authorized administrators can invite users, inspect pending invitations, disable accounts and permanently delete eligible accounts. |
| `/my-profile` | View your profile and account settings. |

Account actions are constrained by role and organization, and assigned administrator roles must be reassigned before certain disable or delete operations.

## Connections, pipelines and execution

Open `/pipelines?tab=connections` to manage reusable source connections; `/connections` redirects there.
Add a connection, enter the endpoint and sign-in details, then use its test action before using it in a pipeline.
DHIS2, FHIR, REST API and web file connector implementations are included.

`/pipelines` opens the pipeline hub and `/pipelines/[name]` opens an individual pipeline.
The hub has separate pipeline and connection tabs.
Pipeline upload and source-file upload are available through the pipeline API.
Source-file upload requires your Hop workspace to be running in full mode.
`/process-chains` lists process chains; `/process-chains/hop` is a separate iframe page that needs `NEXT_PUBLIC_HOP_UI` configured.
Execution and Hop editor workspaces need the optional pipeline services enabled by full development mode.

## Contracts and products

At `/data-contracts`, create or open a contract; `/data-contracts/[id]` shows its details and YAML representation.
Schema import accepts CSV, Parquet, JSON, NDJSON and XLSX data files as proposals for review.
Review inferred columns and classifications before saving a contract. Do not use personal records for exploration in the development stack.

At `/data-products`, browse or create products; `/data-products/[id]` opens a product detail page.
Products can bind a contract version, expose previews and show validation results.
Preview CSV downloads apply contract-driven masking and the preview access row limit.
Product history is available at `/data-products/history` and `/data-products/history/[id]`.
Database version records do not guarantee retained object versions; the supplied Compose setup does not enable bucket versioning, so a default instance cannot promise retrieval of older objects.

## Access requests and Data Space

Open `/access-requests` to track product access requests; the API records a purpose, status and response notes.
Use the request action for a product you want to consume, state its purpose, and wait for an authorized reviewer to decide.

| Route | Task |
| --- | --- |
| `/dataspace` | View the Data Space overview. |
| `/dataspace/catalogue` and `/dataspace/catalogue/[id]` | Legacy catalogue addresses redirect to `/dataspace/my-requests?from=catalogue`; remote-offer browsing is not supplied by these pages. |
| `/dataspace/publications` and `/dataspace/publications/[id]` | Inspect publications and their review state. |
| `/dataspace/team-approvals` and `/dataspace/approvals` | Authorized reviewers handle team and organization approval queues. |
| `/dataspace/my-requests` and `/dataspace/my-requests/[id]` | Track requests sent to outside participants. |
| `/dataspace/requests-received` and `/dataspace/requests-received/[id]` | Inspect incoming requests and their decisions. |
| `/dataspace/transfers` and `/dataspace/audit` | Inspect transfers and Data Space activity. |

From `/dataspace/publications`, eligible users can open the sharing wizard, choose a product, select a data space and usage rules, and submit the publication for review.

Local development does not configure an external federation connector or issue external identity credentials.
Ask the operator to configure federation before attempting cross-instance exchange.

## Dashboards, catalogue and audit

With analytics enabled, use `/charts`, `/charts/[id]`, `/dashboards` and `/dashboards/[id]` to list and open Superset content.
Create charts and dashboards in Superset from an available dataset, then open them in the portal.
At `/data-catalog`, browse the product catalogue, search and filter it, and request access to a product.
`/audit-trail` shows the audit view, and its API can export the records visible to the caller.

The [page sources](../frontend/src/pages/) define these routes. Use [data portability](data-portability.md) before sharing exports and [responsible use](responsible-use.md) for content handling.

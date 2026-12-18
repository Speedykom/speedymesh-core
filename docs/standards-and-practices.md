# Standards and practices

This inventory describes implemented interfaces and data structures. It does not claim certification or complete conformance to every feature of a standard.

## Open standards

| Standard | Implemented use | Path |
| --- | --- | --- |
| OpenID Connect and OAuth 2.0 | Keycloak sign-in, authorization code exchange and bearer-protected API access. | `frontend/src/common/config/keycloak.ts`, `frontend/src/common/hooks/use-auth.tsx`, `backend/auth/views.py`, `backend/core/middleware.py` |
| OpenAPI / Swagger | drf-yasg schema and interactive reference at `/swagger/`. | `backend/core/urls.py` |
| DCAT and JSON-LD | Data Space asset metadata uses DCAT classes and a JSON-LD context. | `backend/dataspace/views.py` |
| ODRL | Publication usage policies contain permissions, prohibitions and obligations. | `backend/dataspace/policy_rules.py`, `backend/utils/policy_signing.py` |
| Dataspace Protocol vocabulary | The adapter-facing API uses the Data Space context for assets, policies and transfer messages; an external connector needs separate configuration. | `backend/dataspace/views.py`, `backend/dataspace/connector_management.py` |
| Open Data Contract Standard | Contract metadata is serialized to ODCS-shaped YAML with schema and server information. | `backend/utils/yaml_generator.py`, `backend/data_contract/models.py` |
| Open Data Product Specification | Product output ports carry the contract identifier and version only when a contract is linked; linked products follow newly published contract versions. | `backend/data_product/output_ports.py`, `backend/data_contract/versioning.py` |
| HL7 FHIR R4 | The connector reads a server CapabilityStatement and supplies sign-in variables to pipeline templates. | `backend/connection/connectors/fhir.py` |
| DHIS2 Web API | The connector checks system information and supports analytics-source configuration. | `backend/connection/connectors/dhis2.py`, `backend/utils/update_hpl_file.py` |
| W3C DIDs and Verifiable Credentials integration | Tenant code constructs `did:web` identifiers, resolves DID documents and tracks credentials issued by a separately configured identity hub and issuer. | `backend/tenant_mgmt/dids.py`, `backend/tenant_mgmt/did_documents.py`, `backend/tenant_mgmt/credential_settlement.py` |
| S3 API | The MinIO client reads and writes bucket objects. | `backend/utils/minio.py`, `backend/data_product/exports.py` |
| SQL | PostgreSQL backs application persistence, and the optional analytics ingestion operator uses ClickHouse SQL. | `docker-compose.dev.yml`, `airflow/plugins/speedymesh/clickhouse_ingest.py` |

Browse [Data Space responses](../backend/dataspace/views.py), [backend implementations](../backend/), [frontend authentication](../frontend/), [identity configuration](../keycloak/) and [pipeline operators](../airflow/).

## Engineering and security practices

| Practice | Evidence and scope |
| --- | --- |
| Image integrity | Core database, cache, storage and scanner images and several build bases are pinned by digest in `docker-compose.dev.yml` and the development Dockerfiles. Some optional images, including Airflow, Superset and the proxy, use version tags. |
| Secret scanning | The CI history job uses Gitleaks and scans all refs with full history. |
| Dependency audit | Python and npm dependency audits run on pull requests, pushes to main and monthly. Each run retains JSON and TSV reports. High, critical and unknown risk blocks unless an exact, unexpired acceptance is recorded. Scanner errors and incomplete reports fail the check. |
| Lint and syntax | CI runs Ruff, Python compilation and Next.js lint. |
| Upload checks | Pipeline and schema-import handlers check files with ClamAV; scanner failure rejects the upload. |
| Roles and object access | Keycloak policies, method scopes and backend ownership checks control access. |
| Audit | AuditLog records event, actor, time, resource and metadata; export remains scoped to the caller. |
| Internationalization | The portal has English and French JSON resources. |
| Licence notices | [LICENSE](../LICENSE) and [NOTICE](../NOTICE) state the project licence and third-party notices. |

See the [CI workflow](../.github/workflows/ci.yml), [dependency audit workflow](../.github/workflows/sca.yml), [audit checker](../.github/scripts/dependency-audit.py), [upload policy](../upload-policy/) and [security policy](../SECURITY.md). Dependency acceptances in `.github/dependency-audit-allowlist.json` identify the ecosystem, package, exact version, advisory, reason, tracking reference and expiry date.

## Principles for Digital Development

The following is a mapping of evidence and operator work. It is not a claim of endorsement or of completed user research.

| Principle | Evidence or work still needed |
| --- | --- |
| Understand the existing ecosystem | Source connectors can reuse existing health and other REST or file interfaces; assess local systems before deployment. |
| Share, reuse, and improve | Apache licensing and [contribution guidance](../CONTRIBUTING.md) enable reuse and proposed changes. |
| Design with people | Use issues and pull requests for feedback; operators must conduct local user research and testing. |
| Design for inclusion | English and French resources support translation; operators must assess language, accessibility and connectivity needs. |
| Build for sustainability | Core and optional profiles separate runtime needs; plan staffing, updates and funding for the chosen services. |
| Establish people-first data practices | Contract-driven preview masking and access approvals support data controls; operators must determine lawful use and retention. |
| Create open and transparent practices | [Governance](../GOVERNANCE.md), licensing and these technical documents make review possible. |
| Anticipate and mitigate harms | Upload scanning and scoped access reduce specific risks; apply the deployment safeguards in the privacy guide. |
| Use evidence to improve outcomes | Contract validation results and audit records supply operational evidence; operators must define and measure actual outcomes. |

Use [privacy and data protection](privacy-and-data-protection.md) and [responsible use](responsible-use.md) when planning an instance.

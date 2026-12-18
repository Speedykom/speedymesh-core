# Privacy and data protection

This repository distributes the application software. Reports about content in an operator's instance must go to that operator; reports about project spaces follow [CODE_OF_CONDUCT.md](../CODE_OF_CONDUCT.md). Each deployment must identify its controllers and processors; controllers determine the purposes and lawful basis of processing. The controls below can support duties under the EU General Data Protection Regulation. Operators must meet the law of their jurisdiction. This document claims neither certification nor compliance of any deployment.

## Personal data stored by design

| Data | Location and use |
| --- | --- |
| Account identifiers, names, email, roles, groups and sessions | Keycloak is the account directory; the development import is `keycloak/dev/speedymesh-realm.json`. |
| Local account mirror | `backend/users/models.py` stores the Keycloak user ID, username, email, first and last names and enabled state. |
| Organization and team membership | `backend/organization/models.py` and `backend/team/models.py` store directory groups, user references and membership roles. |
| Invitations | `backend/invitations/models.py` stores invited email, inviter, role, message, token, status and expiry. |
| Access and review records | `backend/access_request/models.py` stores requester, purpose and response notes; `backend/dataspace_approval/models.py` stores reviewer identifiers and comments. |
| Audit records | `backend/audit_log/models.py` stores actor ID, event, timestamp, resource and metadata. |
| Notifications | `backend/notification/models.py` stores user ID, title, message, metadata and read or deletion state. |
| Avatars | `backend/accounts/views.py:UserAvatarView` writes account images to the avatars bucket. |
| Ownership and connection records | Products and pipelines carry owner references; saved connections carry endpoint settings and encrypted secrets. |
| Request logs | `backend/core/request_id.py` correlates requests; operational mode includes authenticated subject and masked route parameters, while `LOG_PRIVACY=strict` omits subject and parameters. |
| Optional service accounts | Airflow and Superset have their own account and session configuration when enabled, in `airflow/webserver_config.py` and `superset/config/auth/auth_config.py`. |

Review [preview masking](../backend/data_product/masking.py), [request logging](../backend/core/request_id.py), [account deletion](../backend/accounts/views.py) and the [backend models](../backend/), plus [identity configuration](../keycloak/), [Airflow](../airflow/) and [Superset](../superset/) configuration.

Operator-loaded datasets, schema examples, descriptions, comments and uploaded files may also contain personal data. Minimize that data and avoid copying live records into development or issue reports.

## Controls and their limits

The API uses Keycloak method scopes plus role, membership and ownership checks.
Product previews and their CSV downloads apply contract-driven masking; undeclared or sensitive columns are masked.
Product access requests and publication approvals record decisions and reviewer information.
Stored connection secrets use the AES-256-GCM envelope in `backend/utils/aead.py`, with the operator-supplied `AEAD_KEY`.
Keycloak certificate verification supports a custom CA bundle through `KEYCLOAK_CA_BUNDLE`.

Preview masking does not transform stored product files or the token and exposure downloads that read them.
`LOG_PRIVACY=strict` does not remove every identifier from every application log.
Data Space transfer pseudonymization is refused by default; a configured record-only mode can accept the request without applying it.
Operators must assess the actual exported dataset. Do not equate access control, pseudonymization requests or masked previews with anonymization.

## Retention and deletion

Authorized account endpoints support archiving, disabling and permanent deletion in Keycloak, subject to role restrictions.
Directory synchronization removes local account mirrors no longer present in Keycloak.
Product deletion has retryable external resource cleanup. From the repository root, retry pending cleanup in the running backend container with `ENV_FILE=.env docker compose --env-file .env -f docker-compose.dev.yml exec backend python manage.py retry_data_product_cleanup`.
Only private and team products can be deleted through that route.
Cleanup calls Superset and Airflow before removing stored objects and can stay pending when those services are not running, including in Core mode.
Contract deletion can be blocked by protected references, while pipeline deletion has storage cleanup.
Pipeline deletion copies its HPL definition to a `pipelines-deleted` recovery path before removing the active objects.
Invitations and product download tokens have expiry timestamps; notifications support a deletion state.

Expiry is not a universal data-erasure schedule. Define retention for audit and review records, uploads and object versions, database data, service logs, optional service accounts, backups and exports. Verify removal in each store. Account deletion must not be treated as proof that all related content or previously exported copies have been erased.

## What an operator must define

- A rights request procedure: name a contact, verify the requester, locate relevant data, assess the request, record the decision and reply within applicable deadlines.
- Retention periods and erasure verification for each store, backup and export, including pending cleanup and retained review and audit records.
- Rules for health data, including the applicable lawful basis, special-category conditions and access restrictions.
- Controller and processor responsibilities, processor agreements and subprocessors.
- Cross border transfer destinations and required safeguards.
- Applicable national law, including the German BDSG where relevant.

## Operator setup

Before using real data:

1. Publish a privacy notice and define lawful purposes, roles, recipient rules and data-subject request handling.
2. Restrict identity administration and connector endpoints; review imported realm permissions and each enabled module.
3. Configure HTTPS, certificate trust, encryption for disks, databases, object storage and backups, and secure key management.
4. Review data classifications, preview settings, access decisions and any externally exposed product.
5. Set log privacy, access and retention, keep virus definitions current, and test deletion and recovery procedures.
6. Configure email delivery, incident contacts, update procedures and a response process using [SECURITY.md](../SECURITY.md).

The supplied development stack uses local HTTP, generated local credentials and broad development permissions; it is not a production privacy configuration.

See [responsible use](responsible-use.md) and [data portability](data-portability.md).

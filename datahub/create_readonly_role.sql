-- dedicated least-privilege read-only role for DataHub ingestion.
-- Run once as a superuser/DB owner against the backend database.
-- No backend role/data is modified; credentials must be supplied out-of-band.
-- Use the metadata contract and
-- role rotation/revocation procedure.
-- Database: speedymesh (replace with the actual dev DB name if needed).

-- 1. Dedicated login role
CREATE ROLE datahub_ingest_ro WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;

-- Set DATAHUB_INGEST_DB_PASSWORD out-of-band; never commit it here.
-- ALTER ROLE datahub_ingest_ro WITH PASSWORD '<value of DATAHUB_INGEST_DB_PASSWORD>';

-- 2. Connection and schema usage only
GRANT CONNECT ON DATABASE speedymesh TO datahub_ingest_ro;
GRANT USAGE ON SCHEMA public TO datahub_ingest_ro;

-- 3. Explicit SELECT allowlist; keep in sync with the ingestion recipe.
GRANT SELECT ON
    public.dataproduct_dataproduct,
    public.datacontract_datacontract,
    public.domain_domain,
    public.tag_tag,
    public.dataproduct_validationresult
TO datahub_ingest_ro;

-- No views are currently approved. For mixed/sensitive data, use a reviewed
-- dedicated view exposing only approved columns.

-- 4. Do NOT grant default privileges.
-- New tables/views must remain inaccessible until explicitly approved.
-- ALTER DEFAULT PRIVILEGES IN SCHEMA public
--     GRANT SELECT ON TABLES TO datahub_ingest_ro;

-- 5. Explicitly excluded: identity, session, token, audit and operational data.
-- Do not uncomment these grants.

-- Django auth / identity
-- GRANT SELECT ON public.auth_user TO datahub_ingest_ro;
-- GRANT SELECT ON public.auth_group TO datahub_ingest_ro;
-- GRANT SELECT ON public.auth_permission TO datahub_ingest_ro;
-- GRANT SELECT ON public.auth_group_permissions TO datahub_ingest_ro;
-- GRANT SELECT ON public.auth_user_groups TO datahub_ingest_ro;
-- GRANT SELECT ON public.auth_user_user_permissions TO datahub_ingest_ro;

-- Session / token
-- GRANT SELECT ON public.django_session TO datahub_ingest_ro;
-- GRANT SELECT ON public.authtoken_token TO datahub_ingest_ro;
-- GRANT SELECT ON public.data_product_accesstoken TO datahub_ingest_ro;
-- GRANT SELECT ON public.exposed_data_products TO datahub_ingest_ro;
-- GRANT SELECT ON public.invitations_userinvitation TO datahub_ingest_ro;

-- Audit
-- GRANT SELECT ON public.audit_log TO datahub_ingest_ro;
-- GRANT SELECT ON public.django_admin_log TO datahub_ingest_ro;

-- Operational / internal state
-- GRANT SELECT ON public.django_content_type TO datahub_ingest_ro;
-- GRANT SELECT ON public.django_migrations TO datahub_ingest_ro;
-- GRANT SELECT ON public.access_request TO datahub_ingest_ro;
-- GRANT SELECT ON public.notifications TO datahub_ingest_ro;
-- GRANT SELECT ON public.pipeline_pipeline TO datahub_ingest_ro;
-- GRANT SELECT ON public.monthly_platform_snapshot TO datahub_ingest_ro;
-- GRANT SELECT ON public.monthly_org_snapshot TO datahub_ingest_ro;
-- GRANT SELECT ON public.dataproduct_dataspacepublication TO datahub_ingest_ro;
-- GRANT SELECT ON public.dataproduct_dataspacetransfer TO datahub_ingest_ro;

-- 6. No write or DDL privileges are granted.
-- The role is SELECT-only on the five approved tables above.

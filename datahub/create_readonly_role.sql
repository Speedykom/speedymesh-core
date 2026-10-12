-- dedicated least-privilege read-only role for DataHub ingestion.
-- Run once as a superuser/DB owner against the backend database.
-- Step 0 revokes two PostgreSQL defaults from PUBLIC, which reaches every role
-- that is neither a superuser nor the owner; nothing else about backend roles
-- or data is modified. Credentials must be supplied out-of-band.
-- Use the metadata contract and
-- role rotation/revocation procedure.
-- Run it connected to the backend database (psql -v ON_ERROR_STOP=1
-- -d <BACKEND_DB_NAME>): :"DBNAME" below is that database, so no
-- deployment name lives in this file. Everything runs in one transaction:
-- a statement that fails (the role exists already, a table is missing)
-- rolls the earlier revokes back instead of leaving them behind.

BEGIN;

-- 0. PostgreSQL 14 grants CREATE on schema public and TEMPORARY on every
-- database to PUBLIC, and NOINHERIT below does not take a PUBLIC privilege
-- away, so without these two lines the "read-only" role could still create
-- persistent tables in public and temporary tables anywhere. Every role that
-- is neither a superuser nor the owner loses both; the backend connects as
-- the bootstrap superuser, so nothing else is affected.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE TEMPORARY ON DATABASE :"DBNAME" FROM PUBLIC;

-- 0b. PUBLIC also holds CONNECT on every other database of the instance
-- (postgres, and whatever else was created from the templates, each with
-- CREATE on its own public schema), so the role could connect there and
-- work outside the backend database. Take that CONNECT away from PUBLIC on
-- every other non-template database; owners and superusers keep connecting.
DO $$
DECLARE other text;
BEGIN
    FOR other IN
        SELECT datname FROM pg_database
         WHERE NOT datistemplate AND datname <> current_database()
    LOOP
        EXECUTE format('REVOKE CONNECT ON DATABASE %I FROM PUBLIC', other);
    END LOOP;
END $$;

-- 1. Dedicated login role
CREATE ROLE datahub_ingest_ro WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;

-- Set DATAHUB_INGEST_DB_PASSWORD out-of-band; never commit it here.
-- ALTER ROLE datahub_ingest_ro WITH PASSWORD '<value of DATAHUB_INGEST_DB_PASSWORD>';

-- 2. Connection and schema usage only
GRANT CONNECT ON DATABASE :"DBNAME" TO datahub_ingest_ro;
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

COMMIT;

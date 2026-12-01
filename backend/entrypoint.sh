#!/bin/sh

if [ "$DATABASE" = "postgres" ]
then
    echo "Waiting for postgres..."

    while ! nc -z $SQL_HOST $SQL_PORT; do
      sleep 0.1
    done

    echo "PostgreSQL started"
fi

# Refuse to start without a password reset signing key the backend can use (auth.E001).
if ! python manage.py check --deploy --tag password_reset --fail-level ERROR; then
    echo "BACKEND_CONFIG_INVALID: see the system check error above; the backend will not start."
    exit 1
fi

echo "Waiting for ClamAV..."
CLAMAV_WAIT_TIMEOUT=${CLAMAV_WAIT_TIMEOUT:-300}
elapsed=0
until python manage.py check_clamav; do
    if [ "$elapsed" -ge "$CLAMAV_WAIT_TIMEOUT" ]; then
        echo "ClamAV virus scanner is unavailable after ${CLAMAV_WAIT_TIMEOUT}s: backend cannot start without a working virus scanner."
        exit 1
    fi
    sleep 2
    elapsed=$((elapsed + 2))
done
echo "ClamAV is reachable"

# Apply database migrations. A failed migration must not leave a backend
# serving an old schema as if nothing happened: stop here, loudly.
if ! python manage.py migrate; then
    echo "BACKEND_MIGRATIONS_FAILED: python manage.py migrate exited non-zero; the backend will not start on a half-migrated schema."
    exit 1
fi

# Provision the governed Pipeline Copilot model policy on every backend start.
# The command is a no-op when Copilot is not governed; failures should not keep
# the rest of the platform down, but must be visible to operators.
python manage.py ensure_copilot_model_policy || echo "Pipeline Copilot model policy setup failed; Copilot generation may be refused"

# Run the custom management commands to add predefined tags
python manage.py create_predefined_tags
python manage.py create_predefined_domains

# Organizations created before SPEED-995 carry no organization_admin attribute
# and their admins cannot create teams until it is recorded. Idempotent; a
# failure here must not keep the backend down.
python manage.py backfill_organization_admins || echo "organization_admin backfill failed, team creation stays denied for unrecorded organizations"

# Keycloak only imports realm.json once per realm and silently skips it on
# every later boot, so the Superset client's stored redirect_uri can drift
# from SUPERSET_PUBLIC_URL and break Superset login (SPEED-875, SPEED-1003).
# Idempotent; a failure here must not keep the backend down.
python manage.py reconcile_keycloak_client_urls || echo "Keycloak Superset client reconciliation failed, redirect_uri may be stale"

python manage.py check_datahub || echo "DataHub credential check failed, data product lineage will not resolve against DataHub"

# Keep the local copy of the Keycloak directory (organizations, users, teams and
# team memberships) in step with Keycloak (SPEED-1318). The app updates it on its
# own writes; this catches everything done directly in Keycloak, and the first
# pass backfills what existed before the tables did. It runs in the background so
# a slow Keycloak never delays startup, once now and then every
# DIRECTORY_SYNC_INTERVAL_SECONDS (default 900; 0 turns it off). A failed run is
# reported and retried next interval; it never takes the backend down. The loop
# dies with the container, whose main process is the exec below.
#
# Both background loops below run with ENABLE_PROMETHEUS=false (SPEED-2273). With it
# on, every Django process opens the metrics port (8128) at startup, and only one
# process in the container can hold it: a loop that got there first made daphne
# crash with "Address already in use", and a loop that came second failed forever.
# The metrics port belongs to the web server alone.
directory_sync_interval="${DIRECTORY_SYNC_INTERVAL_SECONDS:-900}"
if [ "$directory_sync_interval" -gt 0 ] 2>/dev/null; then
    echo "Keycloak directory sync every ${directory_sync_interval}s"
    (
        while true; do
            ENABLE_PROMETHEUS=false python manage.py sync_keycloak_directory || echo "Keycloak directory sync failed, the local copy of organizations, users and teams may be stale until the next run in ${directory_sync_interval}s"
            sleep "$directory_sync_interval"
        done
    ) &
else
    echo "Keycloak directory sync is off (DIRECTORY_SYNC_INTERVAL_SECONDS=${directory_sync_interval} is 0 or not a positive number)"
fi

# Organizations waiting for their membership credential are checked by a thread of the backend that a restart loses
# (SPEED-1829). This loop settles them again, one pass every CREDENTIAL_SETTLE_INTERVAL_SECONDS (default 5; 0 turns it
# off, for deployments without the dataspace). The row lock makes it safe next to the threads and next to other backend
# containers. Like the sync above it never takes the backend down, and it dies with the container.
credential_settle_interval="${CREDENTIAL_SETTLE_INTERVAL_SECONDS:-5}"
if [ "$credential_settle_interval" -gt 0 ] 2>/dev/null; then
    echo "Membership credential settlement every ${credential_settle_interval}s"
    (
        while true; do
            ENABLE_PROMETHEUS=false python manage.py settle_pending_tenants --loop --interval "$credential_settle_interval" || echo "Credential settlement stopped, waiting organizations stay waiting; retrying in 30s"
            sleep 30
        done
    ) &
else
    echo "Membership credential settlement is off (CREDENTIAL_SETTLE_INTERVAL_SECONDS=${credential_settle_interval} is 0 or not a positive number)"
fi

exec "$@"

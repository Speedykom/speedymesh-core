#!/usr/bin/env bash
set -euo pipefail

exec /usr/bin/dumb-init -- /entrypoint "$@" &
ENTRYPOINT_PID=$!

# # Wait for migrations/setup to complete before adding connections.
# wait "${ENTRYPOINT_PID}"

# # Add DataHub connection (ignore "already exists")
# echo ">>> Initializing Airflow connections..."
# airflow connections add datahub_rest_default \
#   --conn-type datahub-rest \
#   --conn-host http://datahub-gms:8080 \
#   --conn-password "${DATAHUB_TOKEN_GMS}" \
#   || true

# Finally exec the actual Airflow command you asked for
echo ">>> Starting Airflow: airflow $*"
exec airflow "$@"

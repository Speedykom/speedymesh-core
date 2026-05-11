#!/usr/bin/env bash
set -euo pipefail

exec /usr/bin/dumb-init -- /entrypoint "$@" &
ENTRYPOINT_PID=$!



# Finally exec the actual Airflow command you asked for
echo ">>> Starting Airflow: airflow $*"
exec airflow "$@"

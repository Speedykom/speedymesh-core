#!/bin/bash

GMS_URL="http://datahub-gms:8080"
TOKEN_OUT_FILE="${TOKEN_OUT_FILE:-/tmp/datahub_admin_token}"
export TOKEN_OUT_FILE
# The token configured in the environment is the fallback for a failed mint.
# DATAHUB_TOKEN_GMS itself carries the cached or minted token from the
# previous cycle, so the fallback is kept apart from it.
CONFIGURED_TOKEN_GMS="${DATAHUB_TOKEN_GMS:-}"
STATUS_FILE="${DATAHUB_INGESTION_STATUS_FILE:-/tmp/datahub-ingestion-status.json}"

# true while GMS still accepts the token: the probe the Airflow wrapper uses
# (airflow/scripts/datahub-entrypoint.sh, token_accepted)
token_accepted() {
    local token="$1"
    curl -sS --fail --max-time 10 "${GMS_URL}/api/graphql" \
        --header "Authorization: Bearer ${token}" \
        --header "Content-Type: application/json" \
        --data-raw '{"query":"{ me { corpUser { username } } }"}' 2>/dev/null \
        | python3 -c "import sys,json; sys.exit(0 if json.load(sys.stdin)['data']['me']['corpUser']['username'] else 1)" 2>/dev/null
}

# comma-separated names of the recipes the last run recorded as failed
failed_recipes() {
    python3 -c "import sys,json; print(','.join(r['name'] for r in json.load(open(sys.argv[1]))['recipes'] if not r['ok']))" "${STATUS_FILE}" 2>/dev/null || echo "unknown"
}

# block until the GMS authorizer has resolved the root user's privileges
wait_for_authz() {
    local token="$1"
    local attempts=60   # ~5 min max
    for i in $(seq 1 "$attempts"); do
        ready=$(curl -sS "${GMS_URL}/api/graphql" \
            --header "Authorization: Bearer ${token}" \
            --header "Content-Type: application/json" \
            --data-raw '{"query":"{ me { platformPrivileges { managePolicies } } }"}' 2>/dev/null \
            | python3 -c "import sys,json; print(json.load(sys.stdin)['data']['me']['platformPrivileges']['managePolicies'])" 2>/dev/null || true)
        if [ "$ready" = "True" ]; then
            echo "[authz] root privileges resolved, safe to ingest."
            return 0
        fi
        echo "[authz] waiting for bootstrap policies to load (attempt ${i}/${attempts})..."
        sleep 5
    done
    echo "[authz] WARNING: privileges not confirmed after timeout; attempting ingestion anyway."
    return 1
}

while ! curl -s "${GMS_URL}/health" > /dev/null; do
    echo "waiting for datahub gms ..."
    sleep 30
done


echo "datahub GMS is live, starting ingestion loop..."

# Loops forever in the container; DATAHUB_INGEST_MAX_CYCLES can bound the run.
CYCLE=0
while [ -z "${DATAHUB_INGEST_MAX_CYCLES:-}" ] || [ "${CYCLE}" -lt "${DATAHUB_INGEST_MAX_CYCLES}" ]; do
    CYCLE=$((CYCLE + 1))
    echo "##############################"
    echo "starting ingestion at $(date)"

    # One accepted token at a time: reuse the one from the previous cycle while
    # GMS accepts it, and mint a full-admin PAT only when the probe fails (first
    # cycle, expiry, or a rebuilt DataHub that no longer honours it).
    if [ -s "${TOKEN_OUT_FILE}" ] && token_accepted "$(cat "${TOKEN_OUT_FILE}")"; then
        echo "[bootstrap-token] reusing the token in ${TOKEN_OUT_FILE}, GMS still accepts it"
        export DATAHUB_TOKEN_GMS="$(cat "${TOKEN_OUT_FILE}")"
    elif ./bootstrap_token.sh; then
        export DATAHUB_TOKEN_GMS="$(cat "${TOKEN_OUT_FILE}")"
    else
        echo "WARNING: token bootstrap failed; falling back to DATAHUB_TOKEN_GMS from environment"
        export DATAHUB_TOKEN_GMS="${CONFIGURED_TOKEN_GMS}"
    fi

    # wait until authorization is ready to avoid first cycle 403s on fresh volumes
    wait_for_authz "${DATAHUB_TOKEN_GMS}"

    if ./ingest_all_sources.sh; then
        echo "[datahub-ingest] cycle ok=true failed="
    else
        echo "[datahub-ingest] cycle ok=false failed=$(failed_recipes)"
    fi
    echo "completed ingestion at $(date)"
    echo "##############################"
    sleep 3600
done

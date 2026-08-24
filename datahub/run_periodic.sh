#!/bin/bash

GMS_URL="http://datahub-gms:8080"
TOKEN_OUT_FILE="${TOKEN_OUT_FILE:-/tmp/datahub_admin_token}"
export TOKEN_OUT_FILE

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

while true; do
    echo "##############################"
    echo "starting ingestion at $(date)"

    # mint a fresh full-admin PAT so the ingestion recipes authenticate against GMS out of the box
    if ./bootstrap_token.sh; then
        export DATAHUB_TOKEN_GMS="$(cat "${TOKEN_OUT_FILE}")"
    else
        echo "WARNING: token bootstrap failed; falling back to DATAHUB_TOKEN_GMS from environment"
    fi

    # wait until authorization is ready to avoid first cycle 403s on fresh volumes
    wait_for_authz "${DATAHUB_TOKEN_GMS}"

    ./ingest_all_sources.sh
    echo "completed ingestion at $(date)"
    echo "##############################"
    sleep 3600
done

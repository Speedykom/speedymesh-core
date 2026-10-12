#!/usr/bin/env bash

set -uo pipefail

# Token lifetime: this runs on every scheduler start. A configured
# DATAHUB_TOKEN_GMS that GMS still accepts is kept; otherwise a bounded token
# (AIRFLOW_DATAHUB_TOKEN_DURATION, ONE_MONTH by default) is minted and lives in
# this process's environment only. Nothing refreshes it while the scheduler
# runs, so an expired or invalidated token needs a scheduler restart
# (README, "Airflow lineage token lifetime").

# Diagnostics must not go to stdout: mint_token's stdout is captured by the
# caller as the token itself, so a log line there would become the password.
log() { echo "[datahub-token] $*" >&2; }

configure_datahub_connection() {
  local enabled="${AIRFLOW__DATAHUB__ENABLED:-0}"
  if [ "$enabled" != "1" ] && [ "$enabled" != "true" ] && [ "$enabled" != "True" ]; then
    log "DataHub listener disabled; leaving the connection alone."
    return 0
  fi

  local gms="${DATAHUB_GMS_URL:-http://datahub-gms:8080}"
  gms="${gms%/}"
  local wait_seconds="${DATAHUB_TOKEN_WAIT_SECONDS:-90}"

  local waited=0
  until curl -sS --fail --max-time 5 "${gms}/health" >/dev/null 2>&1; do
    if [ "$waited" -ge "$wait_seconds" ]; then
      log "GMS at ${gms} not healthy after ${wait_seconds}s; keeping the configured connection."
      return 0
    fi
    sleep 3
    waited=$((waited + 3))
  done

  local token="${DATAHUB_TOKEN_GMS:-}"
  if [ -n "$token" ] && token_accepted "$gms" "$token"; then
    log "Configured DATAHUB_TOKEN_GMS accepted by ${gms}."
  else
    if [ -n "$token" ]; then
      log "Configured DATAHUB_TOKEN_GMS refused by ${gms} (a rebuilt DataHub does not honour an older token); minting a replacement."
    else
      log "No DATAHUB_TOKEN_GMS set; minting one through the system client."
    fi
    local minted
    minted="$(mint_token "$gms")"
    if [ -z "$minted" ]; then
      log "ERROR: could not obtain a DataHub token. Airflow will emit no lineage and the data product lineage view will not resolve its airflow or superset nodes."
      return 0
    fi
    token="$minted"
    log "Minted a DataHub token for the Airflow plugin."
  fi

  export AIRFLOW_CONN_DATAHUB_REST_DEFAULT="{\"conn_type\":\"datahub-rest\",\"host\":\"${gms}\",\"password\":\"${token}\"}"
}

token_accepted() {
  local gms="$1" token="$2" body
  body="$(curl -sS --max-time 10 "${gms}/api/graphql" \
    --header "Authorization: Bearer ${token}" \
    --header "Content-Type: application/json" \
    --data-raw '{"query":"{ me { corpUser { username } } }"}' 2>/dev/null)" || return 1
  case "$body" in
    *'"username"'*) return 0 ;;
    *) return 1 ;;
  esac
}

mint_token() {
  local gms="$1"
  local client_id="${DATAHUB_SYSTEM_CLIENT_ID:-__datahub_system}"
  local client_secret="${DATAHUB_SYSTEM_CLIENT_SECRET:-}"
  local name="${AIRFLOW_DATAHUB_TOKEN_NAME:-speedymesh-airflow-lineage}"
  local actor="${DATAHUB_TOKEN_ACTOR:-datahub}"
  # ONE_HOUR | ONE_DAY | ONE_MONTH | THREE_MONTHS | SIX_MONTHS | ONE_YEAR | NO_EXPIRY
  local duration="${AIRFLOW_DATAHUB_TOKEN_DURATION:-ONE_MONTH}"

  if [ -z "$client_secret" ]; then
    log "DATAHUB_SYSTEM_CLIENT_SECRET is not set, so no token can be minted."
    return 0
  fi

  local response
  response="$(curl -sS --max-time 20 --location --request POST "${gms}/api/graphql" \
    --header "Authorization: Basic ${client_id}:${client_secret}" \
    --header "Content-Type: application/json" \
    --data-raw "{\"query\":\"mutation { createAccessToken(input: { type: PERSONAL, actorUrn: \\\"urn:li:corpuser:${actor}\\\", duration: ${duration}, name: \\\"${name}\\\" }) { accessToken } }\"}" 2>/dev/null)" || return 0

  python3 -c "import sys,json; print(json.load(sys.stdin)['data']['createAccessToken']['accessToken'])" <<<"$response" 2>/dev/null || true
}

configure_datahub_connection

exec /entrypoint "$@"

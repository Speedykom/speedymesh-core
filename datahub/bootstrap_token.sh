#!/bin/bash
#
# Mints a full-admin DataHub Personal Access Token (PAT) for the root `datahub`
# user and writes it to TOKEN_OUT_FILE, so the ingestion recipes can consume it
# via ${DATAHUB_TOKEN_GMS}

set -euo pipefail

GMS_HOST="${DATAHUB_GMS_HOST:-datahub-gms}"
GMS_PORT="${DATAHUB_GMS_PORT:-8080}"
GMS_URL="http://${GMS_HOST}:${GMS_PORT}"

SYSTEM_CLIENT_ID="${DATAHUB_SYSTEM_CLIENT_ID:-__datahub_system}"
SYSTEM_CLIENT_SECRET="REDACTED"

TOKEN_NAME="${DATAHUB_BOOTSTRAP_TOKEN_NAME:-speedymesh-bootstrap-admin}"
# ONE_HOUR | ONE_DAY | ONE_MONTH | THREE_MONTHS | SIX_MONTHS | ONE_YEAR | NO_EXPIRY
TOKEN_DURATION="${DATAHUB_BOOTSTRAP_TOKEN_DURATION:-NO_EXPIRY}"
TOKEN_OUT_FILE="${TOKEN_OUT_FILE:-/tmp/datahub_admin_token}"

echo "[bootstrap-token] waiting for DataHub GMS at ${GMS_URL} ..."
until curl -sS --fail "${GMS_URL}/health" >/dev/null 2>&1; do
  sleep 2
done

echo "[bootstrap-token] GMS healthy, minting admin PAT for urn:li:corpuser:datahub ..."
RESPONSE=$(curl -sS --location --request POST "${GMS_URL}/api/graphql" \
  --header "Authorization: Basic ${SYSTEM_CLIENT_ID}:${SYSTEM_CLIENT_SECRET}" \
  --header "Content-Type: application/json" \
  --data-raw "{\"query\":\"mutation { createAccessToken(input: { type: PERSONAL, actorUrn: \\\"urn:li:corpuser:datahub\\\", duration: ${TOKEN_DURATION}, name: \\\"${TOKEN_NAME}\\\" }) { accessToken } }\"}")

TOKEN=$(echo "${RESPONSE}" | python3 -c "import sys,json; print(json.load(sys.stdin)['data']['createAccessToken']['accessToken'])" 2>/dev/null || true)

if [ -z "${TOKEN}" ] || [ "${TOKEN}" = "null" ]; then
  echo "[bootstrap-token] ERROR: failed to mint DataHub admin token. Raw response:" >&2
  echo "${RESPONSE}" >&2
  exit 1
fi

echo "${TOKEN}" > "${TOKEN_OUT_FILE}"
chmod 600 "${TOKEN_OUT_FILE}"
echo "[bootstrap-token] admin token minted -> ${TOKEN_OUT_FILE}"

#!/bin/bash
#
# Mints a full-admin DataHub Personal Access Token (PAT) for the root `datahub`
# user and writes it to TOKEN_OUT_FILE, so the ingestion recipes can consume it
# via ${DATAHUB_TOKEN_GMS}.
#
# Token hygiene:
#   - the token is bounded (ONE_MONTH by default); NO_EXPIRY is refused,
#   - every token of the same name that earlier runs left behind is revoked
#     first, and a revocation that fails stops the mint,
#   - a GMS response is never printed: it carries the token on success, so a
#     failure logs only the HTTP status and the GraphQL error messages.

set -euo pipefail
umask 077

GMS_HOST="${DATAHUB_GMS_HOST:-datahub-gms}"
GMS_PORT="${DATAHUB_GMS_PORT:-8080}"
GMS_URL="http://${GMS_HOST}:${GMS_PORT}"

SYSTEM_CLIENT_ID="${DATAHUB_SYSTEM_CLIENT_ID:-__datahub_system}"
SYSTEM_CLIENT_SECRET="${DATAHUB_SYSTEM_CLIENT_SECRET:?DATAHUB_SYSTEM_CLIENT_SECRET is required}"
# Out of the environment at once, so no child process (mktemp, curl) inherits it.
unset DATAHUB_SYSTEM_CLIENT_SECRET

TOKEN_ACTOR="urn:li:corpuser:datahub"
TOKEN_NAME="${DATAHUB_BOOTSTRAP_TOKEN_NAME:-speedymesh-bootstrap-admin}"
# ONE_HOUR | ONE_DAY | ONE_MONTH | THREE_MONTHS | SIX_MONTHS | ONE_YEAR (NO_EXPIRY is refused)
TOKEN_DURATION="${DATAHUB_BOOTSTRAP_TOKEN_DURATION:-ONE_MONTH}"
TOKEN_OUT_FILE="${TOKEN_OUT_FILE:-/tmp/datahub_admin_token}"
PAGE_SIZE=100

case "${TOKEN_DURATION}" in
  ONE_HOUR|ONE_DAY|ONE_MONTH|THREE_MONTHS|SIX_MONTHS|ONE_YEAR) ;;
  *)
    echo "[bootstrap-token] ERROR: DATAHUB_BOOTSTRAP_TOKEN_DURATION='${TOKEN_DURATION}' is not a bounded duration; refusing to mint." >&2
    exit 1
    ;;
esac

# The GMS body lands here (mode 0600) and is parsed, never printed.
RESPONSE_FILE="$(mktemp)"
AUTH_HEADER_FILE="$(mktemp)"
printf 'Authorization: Basic %s:%s\n' "${SYSTEM_CLIENT_ID}" "${SYSTEM_CLIENT_SECRET}" > "${AUTH_HEADER_FILE}"
unset SYSTEM_CLIENT_SECRET
trap 'rm -f "${RESPONSE_FILE}" "${AUTH_HEADER_FILE}"' EXIT

# Request bodies. The documents are fixed and every value travels as a GraphQL
# variable serialized by python, so a name or id is never spliced into one.
list_request() {
  python3 - "$1" "${PAGE_SIZE}" "${TOKEN_ACTOR}" <<'PY'
import json
import sys

query = (
    "query ($start: Int!, $count: Int!, $actor: String!) {"
    " listAccessTokens(input: { start: $start, count: $count,"
    " filters: [{ field: \"actorUrn\", values: [$actor] }] })"
    " { total tokens { id name actorUrn } } }"
)
variables = {"start": int(sys.argv[1]), "count": int(sys.argv[2]), "actor": sys.argv[3]}
print(json.dumps({"query": query, "variables": variables}))
PY
}

revoke_request() {
  python3 - "$1" <<'PY'
import json
import sys

query = "mutation ($tokenId: String!) { revokeAccessToken(tokenId: $tokenId) }"
print(json.dumps({"query": query, "variables": {"tokenId": sys.argv[1]}}))
PY
}

create_request() {
  python3 - "${TOKEN_ACTOR}" "${TOKEN_DURATION}" "${TOKEN_NAME}" <<'PY'
import json
import sys

query = (
    "mutation ($actor: String!, $duration: AccessTokenDuration!, $name: String!) {"
    " createAccessToken(input: { type: PERSONAL, actorUrn: $actor, duration: $duration, name: $name })"
    " { accessToken } }"
)
variables = {"actor": sys.argv[1], "duration": sys.argv[2], "name": sys.argv[3]}
print(json.dumps({"query": query, "variables": variables}))
PY
}

# POST one request body as the system client; prints the HTTP status only.
graphql() {
  curl -sS --max-time 20 --location --request POST "${GMS_URL}/api/graphql" \
    --header "@${AUTH_HEADER_FILE}" \
    --header "Content-Type: application/json" \
    --output "${RESPONSE_FILE}" --write-out '%{http_code}' \
    --data-raw "$1" || true
}

# The GraphQL error messages of the last response, for a log line that never
# includes the body.
errors_in_response() {
  python3 - "${RESPONSE_FILE}" <<'PY'
import json
import sys

try:
    with open(sys.argv[1], encoding="utf-8") as fh:
        errors = json.load(fh).get("errors") or []
except (OSError, ValueError, AttributeError):
    errors = []
messages = [str(error.get("message", "")) for error in errors if isinstance(error, dict)]
print("; ".join(message for message in messages if message) or "no error message in the response")
PY
}

fail() {
  echo "[bootstrap-token] ERROR: $1 (HTTP ${2:-none}): $(errors_in_response)" >&2
  exit 1
}

echo "[bootstrap-token] waiting for DataHub GMS at ${GMS_URL} ..."
until curl -sS --fail "${GMS_URL}/health" >/dev/null 2>&1; do
  sleep 2
done

# 1. Collect every stale token first, paging through the whole listing.
#    Nothing is deleted while paging, so the offsets stay stable.
echo "[bootstrap-token] GMS healthy, listing '${TOKEN_NAME}' tokens of ${TOKEN_ACTOR} ..."
STALE_IDS=""
START=0
while :; do
  STATUS="$(graphql "$(list_request "${START}")")"
  [ "${STATUS}" = "200" ] || fail "listing access tokens failed" "${STATUS}"
  # line 1: the actor's tokens in total, line 2: tokens on this page, then
  # one id per token that carries our name
  PAGE="$(python3 - "${RESPONSE_FILE}" "${TOKEN_NAME}" "${TOKEN_ACTOR}" <<'PY'
import json
import sys

with open(sys.argv[1], encoding="utf-8") as fh:
    body = json.load(fh)
if body.get("errors"):
    sys.exit(1)
listing = body["data"]["listAccessTokens"]
print(int(listing["total"]))
print(len(listing["tokens"]))
for token in listing["tokens"]:
    if token["name"] == sys.argv[2] and token["actorUrn"] == sys.argv[3]:
        print(token["id"])
PY
)" || fail "listing access tokens failed" "${STATUS}"
  TOTAL="$(sed -n '1p' <<<"${PAGE}")"
  ON_PAGE="$(sed -n '2p' <<<"${PAGE}")"
  STALE_IDS="${STALE_IDS} $(tail -n +3 <<<"${PAGE}")"
  START=$((START + PAGE_SIZE))
  if [ "${ON_PAGE}" -eq 0 ] || [ "${START}" -ge "${TOTAL}" ]; then
    break
  fi
done

# 2. Revoke them all. One failure stops the mint, so a new token never joins
#    a predecessor that is still valid.
REVOKED=0
for TOKEN_ID in ${STALE_IDS}; do
  STATUS="$(graphql "$(revoke_request "${TOKEN_ID}")")"
  [ "${STATUS}" = "200" ] || fail "revoking a stale token failed" "${STATUS}"
  python3 -c 'import json, sys; sys.exit(0 if json.load(open(sys.argv[1]))["data"]["revokeAccessToken"] is True else 1)' "${RESPONSE_FILE}" 2>/dev/null \
    || fail "revoking a stale token failed" "${STATUS}"
  REVOKED=$((REVOKED + 1))
done
echo "[bootstrap-token] revoked ${REVOKED} stale token(s) named '${TOKEN_NAME}'"

# 3. Mint the replacement.
echo "[bootstrap-token] minting a ${TOKEN_DURATION} admin PAT for ${TOKEN_ACTOR} ..."
STATUS="$(graphql "$(create_request)")"
[ "${STATUS}" = "200" ] || fail "minting the admin token failed" "${STATUS}"
TOKEN="$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["data"]["createAccessToken"]["accessToken"] or "")' "${RESPONSE_FILE}" 2>/dev/null || true)"
[ -n "${TOKEN}" ] || fail "minting the admin token failed" "${STATUS}"

touch "${TOKEN_OUT_FILE}"
chmod 600 "${TOKEN_OUT_FILE}"
printf '%s\n' "${TOKEN}" > "${TOKEN_OUT_FILE}"
echo "[bootstrap-token] admin token minted (${TOKEN_DURATION}) -> ${TOKEN_OUT_FILE}"

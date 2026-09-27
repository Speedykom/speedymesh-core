#!/bin/sh
# A Docker healthcheck normally only changes the container's health status.
# Once clamd has failed repeatedly, deliberately end PID 1 so Docker's
# `restart: unless-stopped` policy recreates the service.  The state is tied to
# PID 1's Linux start time because `docker restart` preserves the writable
# layer, including /tmp.
set -eu

STATE_DIR="${CLAMAV_HEALTHCHECK_STATE_DIR:-/tmp}"
STATE_FILE="$STATE_DIR/speedymesh-clamav-healthcheck.state"
GRACE_SECONDS="${CLAMAV_HEALTHCHECK_GRACE_SECONDS:-300}"
FAILURE_LIMIT="${CLAMAV_HEALTHCHECK_FAILURE_LIMIT:-2}"
PING_TIMEOUT_SECONDS="${CLAMAV_HEALTHCHECK_PING_TIMEOUT_SECONDS:-5}"
HEALTHCHECK_TIMEOUT_SECONDS="${CLAMAV_HEALTHCHECK_TIMEOUT_SECONDS:-10}"
PING_ATTEMPTS="${CLAMAV_HEALTHCHECK_PING_ATTEMPTS:-1}"
CLAMDSCAN_BIN="${CLAMAV_HEALTHCHECK_CLAMDSCAN_BIN:-clamdscan}"

case "$GRACE_SECONDS" in *[!0-9]*|'') echo "CLAMAV_HEALTHCHECK_GRACE_SECONDS must be an integer" >&2; exit 1;; esac
case "$FAILURE_LIMIT" in *[!0-9]*|''|0) echo "CLAMAV_HEALTHCHECK_FAILURE_LIMIT must be a positive integer" >&2; exit 1;; esac
case "$PING_TIMEOUT_SECONDS" in *[!0-9]*|''|0) echo "CLAMAV_HEALTHCHECK_PING_TIMEOUT_SECONDS must be a positive integer" >&2; exit 1;; esac
case "$HEALTHCHECK_TIMEOUT_SECONDS" in *[!0-9]*|''|0) echo "CLAMAV_HEALTHCHECK_TIMEOUT_SECONDS must be a positive integer" >&2; exit 1;; esac
case "$PING_ATTEMPTS" in *[!0-9]*|''|0) echo "CLAMAV_HEALTHCHECK_PING_ATTEMPTS must be a positive integer" >&2; exit 1;; esac
if [ "$PING_TIMEOUT_SECONDS" -ge "$HEALTHCHECK_TIMEOUT_SECONDS" ]; then
    echo "CLAMAV_HEALTHCHECK_PING_TIMEOUT_SECONDS must be less than CLAMAV_HEALTHCHECK_TIMEOUT_SECONDS" >&2
    exit 1
fi

# Use the real PID 1 and current time unless explicit diagnostic values
# are supplied through the environment.
pid1_start="${CLAMAV_HEALTHCHECK_PID1_START_TICKS:-$(awk '{print $22}' /proc/1/stat)}"
now="${CLAMAV_HEALTHCHECK_NOW:-$(date +%s)}"

stored_pid1_start=""
started_at=""
failures=0
if [ -r "$STATE_FILE" ]; then
    IFS=' ' read -r stored_pid1_start started_at failures < "$STATE_FILE" || true
fi

case "$started_at" in *[!0-9]*|'') started_at="$now";; esac
case "$failures" in *[!0-9]*|'') failures=0;; esac

# A new PID 1 means Docker restarted this container. Discard previous probe
# failures and start the startup grace period again.
if [ "$stored_pid1_start" != "$pid1_start" ]; then
    started_at="$now"
    failures=0
fi

write_state() {
    umask 077
    printf '%s %s %s\n' "$pid1_start" "$started_at" "$failures" > "$STATE_FILE"
}

# Bound the entire clamdscan invocation so its state is recorded before
# Docker's larger healthcheck deadline can terminate this script.
if timeout "$PING_TIMEOUT_SECONDS" "$CLAMDSCAN_BIN" --ping "$PING_ATTEMPTS" >/dev/null 2>&1; then
    failures=0
    write_state
    exit 0
fi

elapsed=$((now - started_at))
if [ "$elapsed" -lt "$GRACE_SECONDS" ]; then
    # Return a normal healthcheck failure so Compose continues to wait for the
    # scanner, but never terminate the container while definitions may still be
    # downloading.
    failures=0
    write_state
    exit 1
fi

failures=$((failures + 1))
write_state
if [ "$failures" -ge "$FAILURE_LIMIT" ]; then
    echo "clamd failed ${failures} consecutive health probes; terminating PID 1 for Docker recovery" >&2
    if [ -n "${CLAMAV_HEALTHCHECK_TEST_TERMINATION_FILE:-}" ]; then
        printf 'TERM 1\n' > "$CLAMAV_HEALTHCHECK_TEST_TERMINATION_FILE"
    else
        kill -TERM 1
    fi
fi

exit 1

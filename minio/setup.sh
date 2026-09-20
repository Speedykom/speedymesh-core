create_bucket(){
    # $1 for the alias
    # $2 for the name of the bucket

    # checks if the bucket exists (mc stat, not `mc ls | grep` — the minio/mc
    # image doesn't ship grep, so that pipeline always "failed" and this
    # always fell through to `mc mb`, which then errored harmlessly with
    # "already own it" on every run once the bucket existed)
    if mc stat "$1/$2" >/dev/null 2>&1
    then
        echo "$1/$2 exists!"
    else
        # it creates the bucket
        mc mb "$1/$2"
    fi
}

# A bucket can answer `mc stat` and even list its objects while still being
# unable to take a write: SPEED-941 found a volume whose metadata a MinIO
# 2025 binary had rewritten to a v3 header format a 2023 binary could not
# read *or write*, on a bucket that otherwise looked fine. /minio/health/live
# only proves the server process is up, not that a specific bucket's storage
# is usable — so prove it directly: put a real object, read it back, verify
# its content survived, then clean up. A failure here must stop the deploy
# instead of coming up with domain buckets silently dead.
verify_bucket_is_usable(){
    # $1 for the alias, $2 for the bucket name
    local probe_object=".minio-startup-probe-$$"
    local probe_body="minio-startup-probe-$(date +%s)"
    local probe_path="/tmp/${probe_object}"

    printf '%s' "$probe_body" > "$probe_path"

    if ! mc cp --quiet "$probe_path" "$1/$2/$probe_object" >/dev/null 2>&1
    then
        rm -f "$probe_path"
        echo "STORAGE_HEALTH_ERROR: could not write a probe object to $1/$2 — bucket storage is unusable." >&2
        return 1
    fi

    if [ "$(mc cat "$1/$2/$probe_object" 2>/dev/null)" != "$probe_body" ]
    then
        rm -f "$probe_path"
        mc rm --quiet "$1/$2/$probe_object" >/dev/null 2>&1
        echo "STORAGE_HEALTH_ERROR: probe object read back from $1/$2 did not match what was written — bucket storage is corrupt." >&2
        return 1
    fi

    mc rm --quiet "$1/$2/$probe_object" >/dev/null 2>&1
    rm -f "$probe_path"
    echo "$1/$2 write/read probe passed."
}

# Polls until $1 (an mc alias) answers again. `mc admin service restart`
# below takes MinIO offline for its internal restart; every mc command
# issued immediately after used to fail with "connect: connection refused"
# — including the event-notification wiring and (before this file moved
# it earlier) the template mirror, which then reported 0 B transferred but
# still exited 0. Pipeline creation would 500 with an S3 NoSuchKey on
# templates/*.hpl because the bucket was never actually seeded.
wait_for_minio_ready() {
    local alias="$1" max_attempts="${2:-30}" i=0
    until mc admin info "$alias" >/dev/null 2>&1
    do
        i=$((i + 1))
        if [ "$i" -ge "$max_attempts" ]
        then
            echo "WARNING: $alias did not answer again within $((max_attempts * 2))s of the restart" >&2
            return 1
        fi
        sleep 2
    done
}

# Retries the notify_webhook config-set until MinIO accepts it. MinIO validates
# a notification target by dialling the endpoint at config time, so while
# `backend` is not yet listening on :8000 the set fails with "connection
# refused", the ARN is never created, and every `mc event add` below then fails
# with "A specified destination ARN does not exist". minio-mc waits only for
# storage to be healthy while the backend chain waits on clamav's healthcheck,
# so on a fresh volume the backend is routinely minutes behind this script and
# the webhooks were never configured at all — silently (SPEED-936).
#
# The probe is the config-set itself rather than an HTTP poll of the endpoint:
# the minio/mc image ships no curl, wget or nc (same trap as the missing grep
# in create_bucket), and retrying the real call tests the exact thing that has
# to work instead of a proxy for it. Retries are quiet; the final failure
# re-runs the call unsilenced so mc's own error lands in the logs.
set_webhook_when_backend_ready() {
    local identifier="$1" max_attempts="${2:-120}" i=1
    echo "configuring notify_webhook:$identifier against $WEBHOOK_ENDPOINT..."
    while :
    do
        if mc admin config set "minio-remote" "notify_webhook:$identifier" \
            endpoint="$WEBHOOK_ENDPOINT" \
            auth_token="$MINIO_WEBHOOK_TOKEN" \
            queue_limit="10000" >/dev/null 2>&1
        then
            echo "notify_webhook:$identifier configured after $i attempt(s)"
            return 0
        fi
        if [ "$i" -ge "$max_attempts" ]
        then
            echo "ERROR: $WEBHOOK_ENDPOINT still unreachable after $((max_attempts * 5))s;" \
                 "notify_webhook:$identifier was NOT configured" >&2
            mc admin config set "minio-remote" "notify_webhook:$identifier" \
                endpoint="$WEBHOOK_ENDPOINT" \
                auth_token="$MINIO_WEBHOOK_TOKEN" \
                queue_limit="10000" >&2
            return 1
        fi
        i=$((i + 1))
        sleep 5
    done
}

# MinIO configuration
DATA_PRODUCT_WEBHOOK_IDENTIFIER="minio-parquet-upload-event"
DATA_CONTRACT_WEBHOOK_IDENTIFIER="minio-yaml-upload-event"
WEBHOOK_ENDPOINT="http://backend:8000/api/datacontract/webhooks/minio/"

# The backend only accepts bucket notifications that carry this token as a
# bearer (SPEED-1025). Refuse to configure an unauthenticated webhook.
if [ -z "${MINIO_WEBHOOK_TOKEN:-}" ]; then
  echo "MINIO_WEBHOOK_TOKEN is not set; refusing to configure the MinIO webhook" >&2
  exit 1
fi
DATA_PRODUCT_WEBHOOK_ARN="arn:minio:sqs::$DATA_PRODUCT_WEBHOOK_IDENTIFIER:webhook"
DATA_CONTRACT_WEBHOOK_ARN="arn:minio:sqs::$DATA_CONTRACT_WEBHOOK_IDENTIFIER:webhook"

# create an alias to connect to minio container
mc alias set minio-remote $MINIO_MC_REMOTE_SERVER_URL $MINIO_ROOT_USER $MINIO_ROOT_PASSWORD

# The backend, Airflow and the data-contract S3 config all authenticate to
# MinIO as BACKEND_MINIO_ACCESS_KEY/SECRET_KEY, but that
# key was never registered as an actual MinIO IAM user anywhere in the repo —
# every S3 call from the backend failed with InvalidAccessKeyId. `user add` is
# idempotent (a rerun just resets the secret to the current env value), so no
# existence check is needed.
#
# This must not block bucket creation below: an operator running with the
# shipped empty default (or the root-key case just below) still needs the
# buckets to exist, so a failure here is reported but non-fatal to the rest
# of the script.
if [ -z "${BACKEND_MINIO_ACCESS_KEY:-}" ] || [ -z "${BACKEND_MINIO_SECRET_KEY:-}" ]; then
  echo "BACKEND_MINIO_ACCESS_KEY/BACKEND_MINIO_SECRET_KEY is not set; skipping backend IAM provisioning" >&2
elif [ "$BACKEND_MINIO_ACCESS_KEY" = "$MINIO_ROOT_USER" ]; then
  # MinIO refuses to create an IAM user whose access key matches the root
  # user: `mc admin user add` exits "User is not allowed to be same as admin
  # access key." On stacks where BACKEND_MINIO_ACCESS_KEY is set to the root
  # credentials (the root user already has full access), there is nothing to
  # provision.
  echo "BACKEND_MINIO_ACCESS_KEY matches MINIO_ROOT_USER; skipping IAM user provisioning (root already has full access)" >&2
else
  mc admin user add "minio-remote" "$BACKEND_MINIO_ACCESS_KEY" "$BACKEND_MINIO_SECRET_KEY"
  mc admin policy attach "minio-remote" readwrite --user "$BACKEND_MINIO_ACCESS_KEY"
fi

# create minio buckets
create_bucket "minio-remote" "pipelines"
create_bucket "minio-remote" "speedymesh"
create_bucket "minio-remote" "avatars"

# Create the "data-products" bucket and enable versioning
create_bucket "minio-remote" "data-products"
mc version enable "minio-remote/data-products"
verify_bucket_is_usable "minio-remote" "data-products" || exit 1

# Create the "data-contracts" bucket and enable versioning
create_bucket "minio-remote" "data-contracts"
mc version enable "minio-remote/data-contracts"
verify_bucket_is_usable "minio-remote" "data-contracts" || exit 1

# Seed pipeline templates now, before anything below that restarts MinIO —
# see wait_for_minio_ready's comment for why that restart makes a mirror
# run immediately after it unreliable.
mc mirror --overwrite /tmp/templates/ minio-remote/pipelines/templates

# Configure webhook for data-products bucket (.parquet uploads).
# A failure here exits non-zero rather than falling through to `mc event add`
# against an ARN that was never created — see set_webhook_when_backend_ready.
set_webhook_when_backend_ready "$DATA_PRODUCT_WEBHOOK_IDENTIFIER" || exit 1

# Configure webhook for data-contracts bucket (.yaml uploads)
set_webhook_when_backend_ready "$DATA_CONTRACT_WEBHOOK_IDENTIFIER" || exit 1

# Restart MinIO to apply webhook configuration
# --json keeps the restart non-interactive: current mc versions otherwise try
# to open a restart UI on /dev/tty, fail in the compose container, and leave
# the webhook targets unapplied (SPEED-859).
mc admin service restart "minio-remote" --json

# Wait for MinIO to actually answer again before wiring up event
# notifications against it — see wait_for_minio_ready above. A failure here
# exits non-zero so `restart: on-failure` retries the whole (idempotent)
# script instead of silently wiring up nothing.
wait_for_minio_ready "minio-remote" || exit 1

# Reconcile notifications so rerunning this seeder preserves bucket data while
# replacing only the rules this script owns. On a first deployment there is no
# matching rule yet; `mc event remove` exits non-zero and is safely ignored.
mc event remove minio-remote/data-products --force >/dev/null 2>&1 || true
mc event remove minio-remote/data-contracts --force >/dev/null 2>&1 || true

# Add event notification for .parquet uploads to data-products bucket
mc event add minio-remote/data-products "$DATA_PRODUCT_WEBHOOK_ARN" \
  --event put \
  --suffix .parquet

# Add event notification for .yaml uploads to data-contracts bucket
mc event add minio-remote/data-contracts "$DATA_CONTRACT_WEBHOOK_ARN" \
  --event put \
  --suffix .yaml

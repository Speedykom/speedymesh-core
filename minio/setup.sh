create_bucket(){
    # $1 for the alias 
    # $2 for the name of the bucket 

    # checks if the bucket exists 
    isCreated=$(mc ls $1 | grep $2)
    
    # if it doesn't exist
    if [ -z "$isCreated" ]
    then 
        # it creates the bucket
        mc mb "$1/$2"
    else
        echo "$1/$2 exists!"
    fi
    
}

# MinIO configuration
DATA_PRODUCT_WEBHOOK_IDENTIFIER="minio-parquet-upload-event"
DATA_CONTRACT_WEBHOOK_IDENTIFIER="minio-yaml-upload-event"
WEBHOOK_ENDPOINT="http://backend:8000/api/datacontract/webhooks/minio/"

# create an alias to connect to minio container 
mc alias set minio-remote $MINIO_MC_REMOTE_SERVER_URL $MINIO_ROOT_USER $MINIO_ROOT_PASSWORD

# create minio buckets 
create_bucket "minio-remote" "pipelines"
create_bucket "minio-remote" "speedymesh"
create_bucket "minio-remote" "avatars"

# Create the "data-products" bucket and enable versioning
create_bucket "minio-remote" "data-products"
mc version enable "minio-remote/data-products"

# Create the "data-contracts" bucket and enable versioning
create_bucket "minio-remote" "data-contracts"
mc version enable "minio-remote/data-contracts"

# Configure webhook for data-products bucket (.parquet uploads)
mc admin config set "minio-remote" notify_webhook:$DATA_PRODUCT_WEBHOOK_IDENTIFIER \
  endpoint="$WEBHOOK_ENDPOINT" \
  queue_limit="10000"

# Configure webhook for data-contracts bucket (.yaml uploads)
mc admin config set "minio-remote" notify_webhook:$DATA_CONTRACT_WEBHOOK_IDENTIFIER \
  endpoint="$WEBHOOK_ENDPOINT" \
  queue_limit="10000"

# Restart MinIO to apply webhook configuration
# --json keeps the restart non-interactive: current mc versions otherwise try
# to open a restart UI on /dev/tty, fail in the compose container, and leave
# the webhook targets unapplied (SPEED-859).
mc admin service restart "minio-remote" --json

# Add event notification for .parquet uploads to data-products bucket
mc event add minio-remote/data-products arn:minio:sqs::$DATA_PRODUCT_WEBHOOK_IDENTIFIER:webhook \
  --event put \
  --suffix .parquet

# Add event notification for .yaml uploads to data-contracts bucket
mc event add minio-remote/data-contracts arn:minio:sqs::$DATA_CONTRACT_WEBHOOK_IDENTIFIER:webhook \
  --event put \
  --suffix .yaml

mc mirror --overwrite /tmp/templates/ minio-remote/pipelines/templates

# The minio-mc one-shot: the MinIO client with the setup
# script and the Hop pipeline templates it mirrors into the pipelines bucket,
# baked into the image. Same paths the
# compose mounts used, so the runtime can still mount the
# checkout's copies over them.
FROM quay.io/minio/mc:RELEASE.2025-08-13T08-35-41Z@sha256:a7fe349ef4bd8521fb8497f55c6042871b2ae640607cf99d9bede5e9bdf11727

COPY --chmod=0755 setup.sh /tmp/setup.sh
# hop/pipelines/templates (an additional build context)
COPY --from=hop_templates . /tmp/templates/

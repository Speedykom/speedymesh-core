# The minio-mc one-shot: the Silo/MC client with the setup
# script and the Hop pipeline templates it mirrors into the pipelines bucket,
# baked into the image. Same paths the
# compose mounts used, so the runtime can still mount the
# checkout's copies over them.
# SPEED-1264: the upstream MinIO client image was withdrawn with the rest of
# MinIO's community images. pgsty/mc is Silo's maintained, mc-compatible
# client; it ships the same `/usr/bin/mc` the compose entrypoint and
# IMAGE_MINIO_INIT smoke test use.
FROM docker.io/pgsty/mc:RELEASE.2026-09-16T00-00-00Z@sha256:cfc83108c3abb371f8fb84d99c1fdc88f8c237e022409b0081fb7c0a3be634dd

COPY --chmod=0755 setup.sh /tmp/setup.sh
# hop/pipelines/templates (an additional build context)
COPY --from=hop_templates . /tmp/templates/

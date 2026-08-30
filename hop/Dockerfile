FROM apache/hop-web:2.19.0@sha256:ec55779d57fdda7c3eef1d766bf388471e4f8df4a269d80f94fd020202e9b7b1 AS hop-vfs-source

FROM speedykom/speedy-hop-custom:2.19.0

USER root

# The downstream Hop Web image contains a reduced plugin assembly. Restore
# Hop's native MinIO VFS plugin from the digest-pinned official 2.19 image
# while preserving the base image's UI and authentication behavior.
COPY --from=hop-vfs-source /usr/local/tomcat/plugins/tech/minio/ /usr/local/tomcat/plugins/tech/minio/
COPY minio-vfs.json /usr/local/tomcat/webapps/ROOT/config/projects/default/metadata/MinioConnectionDefinition/minio.json
COPY minio-vfs-entrypoint /usr/local/bin/minio-vfs-entrypoint
COPY --chmod=0755 run-web.sh /tmp/run-web.sh

RUN chown -R hop:hop \
      /usr/local/tomcat/plugins/tech/minio \
      /usr/local/tomcat/webapps/ROOT/config/projects/default/metadata \
    && chmod 755 /usr/local/bin/minio-vfs-entrypoint

USER hop

ENTRYPOINT ["/usr/local/bin/minio-vfs-entrypoint"]
CMD ["/bin/bash", "/tmp/run-web.sh"]

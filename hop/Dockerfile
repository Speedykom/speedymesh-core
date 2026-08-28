FROM alpine:3.20 AS hop-vfs-source

ARG HOP_VERSION=2.19.0
ARG HOP_SHA512=eb227ffe3386480f5ecb59e1d9fdbb16ace15b9ebd9e02da16cdca2c3cadc869f92275b0f607952fb2c5122986839a5b09b2c5762401dad128d8de6b0394643c

RUN apk add --no-cache ca-certificates curl unzip \
    && curl --fail --location --retry 3 \
      --output /tmp/apache-hop-client.zip \
      "https://downloads.apache.org/hop/${HOP_VERSION}/apache-hop-client-${HOP_VERSION}.zip" \
    && echo "${HOP_SHA512}  /tmp/apache-hop-client.zip" | sha512sum -c - \
    && unzip -q /tmp/apache-hop-client.zip \
      "hop/plugins/tech/aws/*" \
      "hop/lib/core/*-2.20.162.jar" \
      "hop/lib/core/eventstream-1.0.1.jar" \
      "hop/lib/core/reactive-streams-1.0.4.jar" \
      -d /tmp/apache-hop

FROM speedykom/speedy-hop-custom:2.19.0

USER root

# Hop 2.19 implements MinIO-compatible VFS access through a named S3
# connection. Keep the existing Hop Web image as the base so its UI and
# authentication behavior remain unchanged.
COPY --from=hop-vfs-source /tmp/apache-hop/hop/plugins/tech/aws/ /usr/local/tomcat/plugins/tech/aws/
COPY --from=hop-vfs-source /tmp/apache-hop/hop/lib/core/ /usr/local/tomcat/webapps/ROOT/WEB-INF/lib/
COPY minio-vfs.json /usr/local/tomcat/webapps/ROOT/config/projects/default/metadata/S3ConnectionDefinition/minio.json
COPY minio-vfs-entrypoint /usr/local/bin/minio-vfs-entrypoint

RUN chown -R hop:hop \
      /usr/local/tomcat/plugins/tech/aws \
      /usr/local/tomcat/webapps/ROOT/config/projects/default/metadata \
    && chmod 755 /usr/local/bin/minio-vfs-entrypoint

USER hop

ENTRYPOINT ["/usr/local/bin/minio-vfs-entrypoint"]
CMD ["/bin/bash", "/tmp/run-web.sh"]

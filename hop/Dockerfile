FROM speedykom/speedy-hop-custom:2.19.0-hotfix@sha256:e279cb259dbd6a77668722c1cc6474565d34a55715a2641632e9c53635f00d39

USER root

ARG HADOOP_SHADED_GUAVA_VERSION=1.4.0
ARG CANVAS_SVG_ENTRY=org/apache/hop/ui/hopgui/canvas-svg.js

# The -hotfix base ships Hop's native MinIO VFS plugin under
# /usr/local/tomcat/plugins/tech/minio, including the fork's folder detection
# for prefixes without a marker object. Do not copy the plugin from the
# official image over it; that build lacks the fix.
COPY minio-vfs.json /usr/local/tomcat/webapps/ROOT/config/projects/default/metadata/MinioConnectionDefinition/minio.json
COPY minio-vfs-entrypoint /usr/local/bin/minio-vfs-entrypoint
COPY --chmod=0755 run-web.sh /tmp/run-web.sh
COPY canvas-poll-guard.pl /tmp/canvas-poll-guard.pl
ADD --checksum=sha256:a5dd4b1ca2521ad66cc555f784c4d35927171ed04d263d4b233cebab745430b5 \
    https://repo1.maven.org/maven2/org/apache/hadoop/thirdparty/hadoop-shaded-guava/1.4.0/hadoop-shaded-guava-1.4.0.jar \
    /tmp/hadoop-shaded-guava-1.4.0.jar

# run-web.sh creates /files on start. As a non-root container it cannot create
# a directory at / (root:root 755), so ship it already owned by the runtime user.
RUN mkdir -p /files \
    && chown hop:hop /files

RUN chown -R hop:hop \
      /usr/local/tomcat/plugins/tech/minio \
      /usr/local/tomcat/webapps/ROOT/config/projects/default/metadata \
    && chmod 755 /usr/local/bin/minio-vfs-entrypoint \
    && jar tf "/tmp/hadoop-shaded-guava-${HADOOP_SHADED_GUAVA_VERSION}.jar" \
      | grep -Fx 'org/apache/hadoop/thirdparty/com/google/common/collect/Interners.class' \
    && cp "/tmp/hadoop-shaded-guava-${HADOOP_SHADED_GUAVA_VERSION}.jar" \
      "/usr/local/tomcat/webapps/ROOT/WEB-INF/lib/hadoop-shaded-guava-${HADOOP_SHADED_GUAVA_VERSION}.jar" \
    && chmod 0644 \
      "/usr/local/tomcat/webapps/ROOT/WEB-INF/lib/hadoop-shaded-guava-${HADOOP_SHADED_GUAVA_VERSION}.jar" \
    && rm "/tmp/hadoop-shaded-guava-${HADOOP_SHADED_GUAVA_VERSION}.jar" \
    && MINIO_VFS_JAR="$(ls /usr/local/tomcat/plugins/tech/minio/hop-tech-minio-*.jar)" \
    && cd /tmp \
    && jar xf "$MINIO_VFS_JAR" org/apache/hop/vfs/minio/MinioFileObject.class \
    && grep -q -a hasChildren org/apache/hop/vfs/minio/MinioFileObject.class \
    && rm -rf /tmp/org \
    && HOP_UI_RAP_JAR="$(ls /usr/local/tomcat/webapps/ROOT/WEB-INF/lib/hop-ui-rap-*.jar)" \
    && jar xf "$HOP_UI_RAP_JAR" "${CANVAS_SVG_ENTRY}" \
    && perl /tmp/canvas-poll-guard.pl "/tmp/${CANVAS_SVG_ENTRY}" \
    && jar uf "$HOP_UI_RAP_JAR" "${CANVAS_SVG_ENTRY}" \
    && rm -rf /tmp/org /tmp/canvas-poll-guard.pl

USER hop

ENTRYPOINT ["/usr/local/bin/minio-vfs-entrypoint"]
CMD ["/bin/bash", "/tmp/run-web.sh"]

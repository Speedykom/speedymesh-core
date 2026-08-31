FROM apache/hop-web:2.19.0@sha256:ec55779d57fdda7c3eef1d766bf388471e4f8df4a269d80f94fd020202e9b7b1 AS hop-vfs-source

FROM speedykom/speedy-hop-custom:2.19.0@sha256:c9b48d9187147fc22d3f8c3d2e7fc1d397114680a6b28d7d5078f8fd34556e7e

USER root

ARG HADOOP_SHADED_GUAVA_VERSION=1.4.0

# The downstream Hop Web image contains a reduced plugin assembly. Restore
# Hop's native MinIO VFS plugin from the digest-pinned official 2.19 image
# while preserving the base image's UI and authentication behavior.
COPY --from=hop-vfs-source /usr/local/tomcat/plugins/tech/minio/ /usr/local/tomcat/plugins/tech/minio/
COPY minio-vfs.json /usr/local/tomcat/webapps/ROOT/config/projects/default/metadata/MinioConnectionDefinition/minio.json
COPY minio-vfs-entrypoint /usr/local/bin/minio-vfs-entrypoint
COPY --chmod=0755 run-web.sh /tmp/run-web.sh
ADD --checksum=sha256:a5dd4b1ca2521ad66cc555f784c4d35927171ed04d263d4b233cebab745430b5 \
    https://repo1.maven.org/maven2/org/apache/hadoop/thirdparty/hadoop-shaded-guava/1.4.0/hadoop-shaded-guava-1.4.0.jar \
    /tmp/hadoop-shaded-guava-1.4.0.jar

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
    && rm "/tmp/hadoop-shaded-guava-${HADOOP_SHADED_GUAVA_VERSION}.jar"

USER hop

ENTRYPOINT ["/usr/local/bin/minio-vfs-entrypoint"]
CMD ["/bin/bash", "/tmp/run-web.sh"]

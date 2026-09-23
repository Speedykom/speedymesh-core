# ClickHouse with this repository's server configuration baked in
# in the image. The runtime mount it
# replaces covered config.d whole, hiding the image's own
# docker_related_config.xml; emptying the directory first keeps the running
# configuration exactly what it was (network.xml sets listen_host itself).
FROM clickhouse:25.8@sha256:2bb169cb018653dea238beca6de182bbce696972543019f1f0843a5e24228897

RUN rm -rf /etc/clickhouse-server/config.d && mkdir /etc/clickhouse-server/config.d
COPY config.d/ /etc/clickhouse-server/config.d/

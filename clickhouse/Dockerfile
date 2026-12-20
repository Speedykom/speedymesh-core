# ClickHouse with this repository's server configuration baked in
# in the image. The runtime mount it
# replaces covered config.d whole, hiding the image's own
# docker_related_config.xml; emptying the directory first keeps the running
# configuration exactly what it was (network.xml sets listen_host itself).
FROM clickhouse:25.12@sha256:ec04829a7d2069dba813f27304cc45b5fc2e6cbb543a9f515db74fc4cc9424de

RUN rm -rf /etc/clickhouse-server/config.d && mkdir /etc/clickhouse-server/config.d
COPY config.d/ /etc/clickhouse-server/config.d/

# The assistants' read-only profile (SPEED-1992, RFC 0012); the user is created
# by the Airflow plugin, not here. users.d is added to, not emptied: the image's
# own default-user.xml (written at start from CLICKHOUSE_USER) stays.
COPY users.d/ /etc/clickhouse-server/users.d/

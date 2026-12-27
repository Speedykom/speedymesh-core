# Debian main excludes the non-free libclamunrar plugin. Do not install
# recommends or add contrib/non-free archives when updating this base.
FROM debian:bookworm-slim@sha256:8fc23199a66929a35c183c2592c022cd5a99f07fd512fc0e1b9cee4b7329fe2c

RUN apt-get update \
    && apt-get install -y --no-install-recommends clamav-daemon clamav-freshclam clamdscan tini ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && sed -i 's|^LocalSocket .*|LocalSocket /tmp/clamd.sock|' /etc/clamav/clamd.conf \
    && printf '\nTCPSocket 3310\nTCPAddr 0.0.0.0\n' >> /etc/clamav/clamd.conf

COPY healthcheck.sh /usr/local/bin/speedymesh-clamav-healthcheck
COPY entrypoint.sh /usr/local/bin/clamav-entrypoint
RUN chmod 0755 /usr/local/bin/speedymesh-clamav-healthcheck /usr/local/bin/clamav-entrypoint

EXPOSE 3310
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/clamav-entrypoint"]

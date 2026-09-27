# Keep the upstream entrypoint (Tini plus the ClamAV init script) intact.  The
# only addition is our healthcheck command, which can terminate PID 1 when
# clamd has failed repeatedly and let Docker's restart policy recover it.
# Pin the upstream image because the recovery mechanism intentionally relies on
# its Tini-based PID 1 behavior. Update this digest through a tested upgrade.
FROM clamav/clamav:1.5.4@sha256:1fdfd24c6f0a0fb60788481487459a6d4eda8a9b448641594e04db8410d34422

COPY healthcheck.sh /usr/local/bin/speedymesh-clamav-healthcheck
RUN chmod 0755 /usr/local/bin/speedymesh-clamav-healthcheck

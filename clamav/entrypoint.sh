#!/bin/sh
set -eu

mkdir -p /var/lib/clamav /var/log/clamav /run/clamav
chown -R clamav:clamav /var/lib/clamav /var/log/clamav /run/clamav

# An empty volume must get signatures before clamd can serve scans. Existing
# volumes keep working offline while freshclam retries its regular updates.
databases=$(find /var/lib/clamav -type f \( -name '*.cvd' -o -name '*.cld' \))
if [ -z "$databases" ]; then
    freshclam --config-file=/etc/clamav/freshclam.conf
fi
freshclam --config-file=/etc/clamav/freshclam.conf --daemon
exec clamd --config-file=/etc/clamav/clamd.conf --foreground=true

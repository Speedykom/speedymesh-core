#!/bin/bash
set -e

export VIRTUAL_ENV=/app/.venv
export PATH="/app/.venv/bin:${PATH}"

# Create superset admin user if it doesn't exist
superset fab create-admin \
  --username "${SUPERSET_ADMIN_USERNAME:-speedykom}" \
  --firstname "${SUPERSET_ADMIN_FIRSTNAME:-Superset}" \
  --lastname "${SUPERSET_ADMIN_LASTNAME:-Admin}" \
  --email "${SUPERSET_ADMIN_EMAIL:-hello@speedykom.de}" \
  --password "${SUPERSET_ADMIN_PASSWORD:-speedykom}" || true

superset db upgrade
superset init

# SPEED-730: re-point {product}_consumer roles from the removed Druid datasets
# to the live ClickHouse datasets (idempotent; repairs existing installs).
# Best-effort — must NEVER block Superset startup, so it runs in its own
# try/except and the heredoc is neutralised for `set -e` with `|| true`.
python - <<'EOF' || true
import logging

logging.basicConfig(level=logging.INFO)
try:
    from superset.app import create_app
    from config.migrations import migrate_consumer_roles_to_clickhouse

    app = create_app()
    with app.app_context():
        migrate_consumer_roles_to_clickhouse()
except Exception:  # noqa: BLE001 — never let a best-effort repair abort boot
    logging.getLogger(__name__).exception(
        "SPEED-730 consumer-role migration failed; continuing Superset startup"
    )
EOF

# Initialize Flask-Session with Redis
python - <<EOF
from flask_session import Session
from superset.app import create_app
from superset_config import SESSION_TYPE, SESSION_REDIS

app = create_app()
app.config['SESSION_TYPE'] = SESSION_TYPE
app.config['SESSION_REDIS'] = SESSION_REDIS
Session(app)
EOF

echo "Starting Superset server…"

export SERVER_WORKER_AMOUNT=5

if test "$1" = "--dev"; then
   FLASK_ENV=development flask run -p 8088 --with-threads --reload --debugger --host=0.0.0.0
else
    /usr/bin/run-server.sh
fi

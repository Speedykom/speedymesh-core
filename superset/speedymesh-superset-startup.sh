#!/bin/bash
set -e

export VIRTUAL_ENV=/app/.venv
export PATH="/app/.venv/bin:${PATH}"

: "${SUPERSET_ADMIN_USERNAME:?SUPERSET_ADMIN_USERNAME must be set}"
: "${SUPERSET_ADMIN_PASSWORD:?SUPERSET_ADMIN_PASSWORD must be set}"

# Create superset admin user if it doesn't exist
superset fab create-admin \
  --username "${SUPERSET_ADMIN_USERNAME}" \
  --firstname "${SUPERSET_ADMIN_FIRSTNAME:-Superset}" \
  --lastname "${SUPERSET_ADMIN_LASTNAME:-Admin}" \
  --email "${SUPERSET_ADMIN_EMAIL:-hello@speedykom.de}" \
  --password "${SUPERSET_ADMIN_PASSWORD}" || true

superset db upgrade
superset init

# Post-init migrations. All MUST stay after `superset init`:
#   SPEED-730 re-points {product}_consumer roles from the removed Druid datasets
#     to the live ClickHouse datasets (idempotent; repairs existing installs).
#   SPEED-651 creates the {dataset}_consumer role + grant for any ClickHouse
#     dataset that never got one (idempotent; repairs installs seeded before
#     access grants were assigned during creation).
#   SPEED-903 re-grants `can_set_embedded on Dashboard` to the portal roles;
#     `superset init` assigns role.permissions wholesale and drops it every boot,
#     so this is a re-apply, not a one-off.
# Best-effort — must NEVER block Superset startup, so each runs in its own
# try/except and the heredoc is neutralised for `set -e` with `|| true`.
python - <<'EOF' || true
import logging

logging.basicConfig(level=logging.INFO)
log = logging.getLogger(__name__)
try:
    from superset.app import create_app
    from config.migrations import (
        grant_dashboard_embed_to_portal_roles,
        grant_missing_consumer_access,
        migrate_consumer_roles_to_clickhouse,
    )

    app = create_app()
    with app.app_context():
        # One failing migration must not skip the others.
        for ticket, migration in (
            ("SPEED-730 consumer-role", migrate_consumer_roles_to_clickhouse),
            ("SPEED-651 missing consumer access", grant_missing_consumer_access),
            ("SPEED-903 dashboard-embed grant", grant_dashboard_embed_to_portal_roles),
        ):
            try:
                migration()
            except Exception:  # noqa: BLE001 — best-effort, never abort boot
                log.exception("%s migration failed; continuing", ticket)
except Exception:  # noqa: BLE001 — never let a best-effort repair abort boot
    log.exception("post-init migrations failed; continuing Superset startup")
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

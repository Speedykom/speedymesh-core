#!/bin/bash
set -e

export VIRTUAL_ENV=/app/.venv
export PATH="/app/.venv/bin:${PATH}"

superset fab create-admin --username speedykom --firstname Superset --lastname Admin --email hello@speedykom.de --password REDACTED || true
superset db upgrade
superset init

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

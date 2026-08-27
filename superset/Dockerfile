FROM apache/superset:6.1.0

USER root

RUN python -m venv /app/.venv || true

# give superset user permission to write inside the venv
RUN chown -R superset:superset /app/.venv

# System deps for thumbnails/reports
RUN apt-get update \
    && apt-get install -y chromium-driver chromium-l10n \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# Copy config + startup
COPY superset_config.py /app/pythonpath/
COPY config/ /app/pythonpath/config/
COPY import/ /app/import/

RUN chmod -R a+rX /app/pythonpath/superset_config.py /app/pythonpath/config /app/import

COPY speedymesh-superset-startup.sh /usr/bin/speedymesh-superset-startup.sh
RUN chmod +x /usr/bin/speedymesh-superset-startup.sh

USER superset

# Install into the SAME interpreter that runs Superset (the /app/.venv one)
RUN /app/.venv/bin/python -m pip install --no-cache-dir --upgrade pip \
 && /app/.venv/bin/python -m pip install --no-cache-dir \
    python-keycloak==3.12.0 \
    Authlib==1.2.1 \
    python-jose==3.3.0 \
    cryptography==46.0.5 \
    clickhouse-connect==0.15.1 \
    psycopg2-binary==2.9.9 \
 && /app/.venv/bin/python -m pip check

VOLUME ["/app/import"]

CMD ["/usr/bin/speedymesh-superset-startup.sh"]

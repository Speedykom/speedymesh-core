FROM python:3.10-slim


WORKDIR /app

RUN apt-get update && apt-get install -y curl && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .

RUN pip install --no-cache-dir -r requirements.txt

RUN pip install --no-cache-dir 'acryl-datahub[clickhouse]==1.0.0.2'

COPY datasources/ ./datasources/
COPY ingest_all_sources.sh .
COPY run_periodic.sh .
COPY bootstrap_token.sh .

RUN chmod +x ingest_all_sources.sh run_periodic.sh bootstrap_token.sh

# non-root user
ARG APP_UID=1001
ARG APP_GID=1001
RUN groupadd -g ${APP_GID} appuser \
    && useradd -m -u ${APP_UID} -g ${APP_GID} -s /bin/bash appuser \
    && chown -R appuser:appuser /app
ENV HOME=/home/appuser
USER appuser

CMD ["./run_periodic.sh"]

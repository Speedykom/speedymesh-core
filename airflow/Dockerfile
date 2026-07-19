# airflow core version — single source of truth for both the base image and the
# pip constraint below. keep the core pinned: unpinned plugin installs otherwise
# pull a newer core (3.x), the airflow binary vanishes and the image breaks.
# see SPEED-634.
ARG AIRFLOW_VERSION=2.10.0
FROM apache/airflow:${AIRFLOW_VERSION}

# ARGs do not survive across FROM — re-declare so it is visible in this stage
ARG AIRFLOW_VERSION

# one layer: write the constraint, install every plugin against it, then verify
# the resolved dependency set is internally consistent (pip check).
RUN echo "apache-airflow==${AIRFLOW_VERSION}" > /tmp/airflow-constraint.txt \
    && pip install --no-cache-dir -c /tmp/airflow-constraint.txt \
        airflow-hop-plugin==0.1.0b4 \
        python-jose \
        Authlib \
        python-keycloak==4.4.0 \
        minio \
        'acryl-datahub-airflow-plugin[plugin-v2]' \
        clickhouse-driver \
        airflow-clickhouse-plugin \
        "airflow-clickhouse-plugin[common.sql]" \
    && pip check

CMD ["webserver"]

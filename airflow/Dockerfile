# airflow core version — keep the base image pinned. The image ships the
# matching official Python 3.12 dependency constraints at
# /home/airflow/constraints.txt; all custom packages must resolve against that
# complete tested graph so plugin installs cannot upgrade Airflow or its
# transitive dependencies independently. See SPEED-634.
ARG AIRFLOW_VERSION=2.10.0
FROM apache/airflow:${AIRFLOW_VERSION}

# Install every plugin against the constraints embedded in the exact base
# image, then verify the finished dependency set is internally consistent.
# This is offline with respect to the constraints file itself.
RUN pip install --no-cache-dir -c /home/airflow/constraints.txt \
        airflow-hop-plugin==0.1.0b4 \
        python-jose==3.5.0 \
        Authlib==1.3.1 \
        python-keycloak==4.4.0 \
        minio==7.2.20 \
        'acryl-datahub-airflow-plugin[plugin-v2]==1.6.0.post1' \
        clickhouse-driver==0.2.11 \
        airflow-clickhouse-plugin==1.8.0 \
        "airflow-clickhouse-plugin[common.sql]==1.8.0" \
    && pip check

CMD ["webserver"]

# Airflow core version — single source of truth for the base image and the
# matching official constraints. Keep the core pinned: unpinned plugin installs
# can otherwise pull Airflow 3.x, making the image's Airflow 2 entrypoint fail.
# See SPEED-634.
ARG AIRFLOW_VERSION=2.10.0
FROM apache/airflow:${AIRFLOW_VERSION}

# ARGs do not survive across FROM — re-declare so it is visible in this stage
ARG AIRFLOW_VERSION

# The requirements file makes application-level dependencies reviewable and
# reproducible. The official constraint set locks their transitive dependency
# graph to the Python version used by apache/airflow:2.10.0 (Python 3.12).
COPY requirements.txt /requirements.txt
RUN pip install --no-cache-dir \
        --constraint "https://raw.githubusercontent.com/apache/airflow/constraints-${AIRFLOW_VERSION}/constraints-3.12.txt" \
        --requirement /requirements.txt \
    && pip check

CMD ["webserver"]

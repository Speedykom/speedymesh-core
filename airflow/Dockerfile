# Airflow core version — keep the base image pinned. The image ships the
# matching official dependency constraints at /home/airflow/constraints.txt;
# custom packages must resolve against that tested graph so plugin installs
# cannot upgrade Airflow or its transitive dependencies independently.
# See SPEED-634.
ARG AIRFLOW_VERSION=2.10.0
FROM apache/airflow:${AIRFLOW_VERSION}

# The requirements file makes application-level dependencies reviewable. Use
# the constraint file embedded in the exact base image so builds do not depend
# on a remote, mutable constraints branch or a hard-coded Python minor version.
COPY requirements.txt /requirements.txt
RUN pip install --no-cache-dir \
        --constraint /home/airflow/constraints.txt \
        --requirement /requirements.txt \
    && pip check

CMD ["webserver"]

# Airflow core version — keep the base image pinned. The image ships the
# matching official dependency constraints at /home/airflow/constraints.txt;
# custom packages must resolve against that tested graph so plugin installs
# cannot upgrade Airflow or its transitive dependencies independently.
# See SPEED-634.
ARG AIRFLOW_VERSION=3.2.2
FROM apache/airflow:${AIRFLOW_VERSION}

# The requirements file makes application-level dependencies reviewable. Use
# the constraint file embedded in the exact base image so builds do not depend
# on a remote, mutable constraints branch or a hard-coded Python minor version.
COPY requirements.txt /requirements.txt
RUN grep -v -i '^setuptools==' /home/airflow/constraints.txt > /tmp/constraints.txt \
    && mv /tmp/constraints.txt /home/airflow/constraints.txt \
    && pip install --no-cache-dir \
        --constraint /home/airflow/constraints.txt \
        --requirement /requirements.txt \
    && pip check

# Application code and configuration, baked into the image. The runtime mounts the
# same paths from the checkout so a laptop still picks up edits live.
# dag_configs and logs are state, in volumes; .dockerignore keeps them
# (and factory-generated DAG files a checkout may still hold) out of the image.
# There is no airflow.cfg: Airflow 3 is configured entirely through
# environment variables.
COPY --chown=airflow:root webserver_config.py /opt/airflow/
COPY --chown=airflow:root dags/ /opt/airflow/dags/
COPY --chown=airflow:root plugins/ /opt/airflow/plugins/
COPY --chown=airflow:root scripts/ /opt/airflow/scripts/

# The Hop configuration the airflow-hop plugin reads to build each pipeline's
# XML (hop_home /hop in AIRFLOW_CONN_HOP_DEFAULT): the project list, the
# default project and its run configurations (Phase 4c; the hop_config
# context is ./hop/config). Only these files: a
# checkout's hop/config may still hold pipelines downloaded before 4c. The
# pipelines themselves are state, the airflow_hop_pipelines volume at
# projects/default/pipelines.
COPY --from=hop_config --chown=airflow:root hop-config.json /hop/config/
COPY --from=hop_config --chown=airflow:root projects/default/project-config.json projects/default/metadata.json /hop/config/projects/default/

CMD ["api-server"]

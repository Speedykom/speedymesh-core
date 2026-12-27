# Airflow core version — keep the base image pinned. The image ships the
# matching official dependency constraints at /home/airflow/constraints.txt;
# custom packages must resolve against that tested graph so plugin installs
# cannot upgrade Airflow or its transitive dependencies independently.
# See SPEED-634.
FROM apache/airflow:3.4.1@sha256:027275fd9c9e4a646b4a91e1b2a0cf4cf3bf04b3c6a7f22e7894f1d04ede55f7 AS cleaned
USER root
RUN dpkg --purge msodbcsql18 \
    && rm -rf /opt/microsoft \
    && rm -f /etc/apt/trusted.gpg.d/microsoft.gpg /scripts/docker/keys/microsoft.asc \
        /scripts/docker/install_mssql.sh \
    && find /etc/apt/sources.list.d -type f \
        -exec sh -c 'grep -qiE "packages[.]microsoft[.]com|mssql" "$1"' sh {} \; -delete

# Copy the cleaned filesystem into a new image: none of the upstream layers
# (including the layer that installed msodbcsql18) is shipped. Keep the pinned
# upstream Python, providers, constraints and runtime configuration intact.
FROM scratch
COPY --from=cleaned / /
ENV PATH=/root/bin:/home/airflow/.local/bin:/usr/python/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
    BASE_IMAGE=debian:bookworm-slim \
    DEBIAN_FRONTEND=noninteractive \
    LANGUAGE=C.UTF-8 LANG=C.UTF-8 LC_ALL=C.UTF-8 LC_CTYPE=C.UTF-8 LC_MESSAGES=C.UTF-8 \
    PIP_CACHE_DIR=/tmp/.cache/pip UV_CACHE_DIR=/tmp/.cache/uv \
    RUNTIME_APT_DEPS="" ADDITIONAL_RUNTIME_APT_DEPS="" RUNTIME_APT_COMMAND=echo \
    ADDITIONAL_RUNTIME_APT_COMMAND="" \
    INSTALL_MYSQL_CLIENT=true INSTALL_MYSQL_CLIENT_TYPE=mariadb \
    INSTALL_MSSQL_CLIENT=false INSTALL_POSTGRES_CLIENT=true \
    GUNICORN_CMD_ARGS="--worker-tmp-dir /dev/shm" \
    AIRFLOW_INSTALLATION_METHOD=apache-airflow \
    VIRTUAL_ENV=/home/airflow/.local AIRFLOW_UID=50000 \
    AIRFLOW_USER_HOME_DIR=/home/airflow AIRFLOW_HOME=/opt/airflow AIRFLOW_IMAGE_TYPE=prod \
    DUMB_INIT_SETSID=1 PS1="(airflow)" AIRFLOW_VERSION=3.2.2 AIRFLOW_PYTHON_VERSION=3.13.13 \
    AIRFLOW__CORE__LOAD_EXAMPLES=false \
    AIRFLOW_PIP_VERSION=26.1.1 AIRFLOW_UV_VERSION=0.11.16 AIRFLOW_USE_UV=false \
    BUILD_ID="" COMMIT_SHA=cde4885818be51a6cdcfdf9275e100bf070025de
SHELL ["/bin/bash", "-o", "pipefail", "-o", "errexit", "-o", "nounset", "-o", "nolog", "-c"]
WORKDIR /opt/airflow
USER 50000
EXPOSE 8080
ENTRYPOINT ["/usr/bin/dumb-init", "--", "/entrypoint"]
LABEL org.apache.airflow.version="3.2.2" \
      org.apache.airflow.python.version="3.13.13" \
      org.opencontainers.image.licenses="Apache-2.0"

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

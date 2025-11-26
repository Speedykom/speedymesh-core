FROM apache/superset:4.1.1

RUN pip install --upgrade pip
RUN pip install clickhouse-connect

RUN pip --no-cache-dir install \
    Authlib==1.2.1 \
    python-keycloak==3.12.0 \
    python-jose==3.3.0 \
    'apache-superset[druid]' \
    'apache-superset[excel]' \
    'apache-superset[postgres]' \
    'apache-superset[prophet]' \
    'apache-superset[thumbnails]'

RUN pip install flask-session redis

USER root

RUN apt-get update \
    && apt-get install -y chromium-driver chromium-l10n \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*
COPY . /app/pythonpath/
COPY speedymesh-superset-startup.sh /usr/bin/speedymesh-superset-startup.sh
RUN chmod +x /usr/bin/speedymesh-superset-startup.sh

USER superset

VOLUME ["/app/import"]

CMD ["/usr/bin/speedymesh-superset-startup.sh"]

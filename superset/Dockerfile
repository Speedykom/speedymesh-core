FROM apache/superset:3.0.2

RUN pip --no-cache-dir install Authlib  python-keycloak==4.4.0 python-jose 'apache-superset[druid]' 'apache-superset[excel]' 'apache-superset[postgres]' 'apache-superset[prophet]' 'apache-superset[thumbnails]'

USER root
RUN apt update \
    && apt install -y postgresql chromium-driver chromium-l10n \
    && apt clean
COPY speedymesh-superset-startup.sh /usr/bin/speedymesh-superset-startup.sh
USER superset

VOLUME ["/app/import"]
CMD ["/usr/bin/speedymesh-superset-startup.sh"]

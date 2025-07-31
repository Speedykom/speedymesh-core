FROM apache/airflow:2.10.0

RUN pip install airflow-hop-plugin==0.1.0b4
RUN pip install python-jose
RUN pip install Authlib
RUN pip install python-keycloak==4.4.0 
RUN pip install minio
RUN pip install 'acryl-datahub-airflow-plugin[plugin-v2]'
RUN pip install clickhouse-driver
RUN pip install airflow-clickhouse-plugin
RUN pip install --no-cache-dir "airflow-clickhouse-plugin[common.sql]"
RUN airflow db upgrade

COPY --chmod=755 ./entrypoint.sh /entrypoint.sh
ENTRYPOINT ["/entrypoint.sh"]

CMD ["webserver"]


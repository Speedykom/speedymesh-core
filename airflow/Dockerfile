FROM apache/airflow:2.10.0

# keep the airflow core pinned — unpinned plugins otherwise upgrade it
# to 3.x and break the image (airflow binary vanishes). see SPEED-634.
RUN echo "apache-airflow==2.10.0" > /tmp/airflow-constraint.txt

RUN pip install -c /tmp/airflow-constraint.txt airflow-hop-plugin==0.1.0b4
RUN pip install -c /tmp/airflow-constraint.txt python-jose
RUN pip install -c /tmp/airflow-constraint.txt Authlib
RUN pip install -c /tmp/airflow-constraint.txt python-keycloak==4.4.0
RUN pip install -c /tmp/airflow-constraint.txt minio
RUN pip install -c /tmp/airflow-constraint.txt 'acryl-datahub-airflow-plugin[plugin-v2]'
RUN pip install -c /tmp/airflow-constraint.txt --no-cache-dir \
    clickhouse-driver \
    airflow-clickhouse-plugin \
    "airflow-clickhouse-plugin[common.sql]"

CMD ["webserver"]

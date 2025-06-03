FROM apache/airflow:2.10.0
RUN pip install airflow-hop-plugin==0.1.0b4
RUN pip install python-jose
RUN pip install Authlib
RUN pip install python-keycloak==4.4.0 
RUN pip install minio
RUN pip install prometheus_client
RUN airflow db upgrade

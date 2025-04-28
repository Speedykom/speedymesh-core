FROM python:3.10-slim

RUN pip install --no-cache-dir acryl-datahub

RUN pip install --no-cache-dir 'acryl-datahub[datahub-rest,postgres]'

RUN datahub version

WORKDIR /app
ENTRYPOINT ["sleep", "infinity"]

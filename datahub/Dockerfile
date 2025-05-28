FROM python:3.10-slim

WORKDIR /app

COPY requirements.txt .

RUN pip install --no-cache-dir -r requirements.txt

COPY ingest_all_sources.sh .
COPY datasources/ ./datasources/

RUN chmod +x ingest_all_sources.sh

CMD ["./ingest_all_sources.sh"]

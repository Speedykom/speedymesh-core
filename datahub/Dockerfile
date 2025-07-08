FROM python:3.10-slim


WORKDIR /app

RUN apt-get update && apt-get install -y curl && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .

RUN pip install --no-cache-dir -r requirements.txt

COPY datasources/ ./datasources/
COPY ingest_all_sources.sh .
COPY run_periodic.sh .

RUN chmod +x ingest_all_sources.sh run_periodic.sh

CMD ["./run_periodic.sh"]

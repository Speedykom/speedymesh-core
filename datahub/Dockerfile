FROM python:3.10-slim

RUN apt-get update && apt-get install -y cron && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .

RUN pip install --no-cache-dir -r requirements.txt

COPY ingest_all_sources.sh .
COPY datasources/ ./datasources/

RUN chmod +x ingest_all_sources.sh

RUN echo "0 * * * * cd /app && ./ingest_all_sources.sh" | crontab -

CMD cron && tail -f /dev/null

"""Prepare local pipeline state and render Hop's named MinIO connection."""

import json
import os
from pathlib import Path
from urllib.parse import urlsplit

endpoint = urlsplit("http://" + os.environ["MINIO_URL"])
metadata = Path("/metadata")
metadata.mkdir(parents=True, exist_ok=True)
connection = metadata / "minio.json"
connection.write_text(json.dumps({
    "name": "minio",
    "description": "Local object storage",
    "endPointHostname": endpoint.hostname,
    "endPointPort": str(endpoint.port or 9000),
    "endPointSecure": False,
    "accessKey": os.environ["MINIO_ACCESS_KEY"],
    "secretKey": os.environ["MINIO_SECRET_KEY"],
    "region": "us-east-1",
    "cacheTtlSeconds": "5",
    "partSize": "5242880",
}) + "\n")
os.chown(connection, 501, 501)
connection.chmod(0o600)

# The backend stages uploads. Hop's unprivileged user only needs to read them.
for name in ("/files", "/files/external_files"):
    path = Path(name)
    path.mkdir(parents=True, exist_ok=True)
    os.chown(path, 1000, 1000)
    path.chmod(0o2775)

# Airflow uses gid 0. New files inherit that group so every process can write.
for name in (
    "/opt/airflow/dag_configs",
    "/opt/airflow/logs",
    "/hop/config/projects/default/pipelines",
):
    path = Path(name)
    path.mkdir(parents=True, exist_ok=True)
    os.chown(path, 50000, 0)
    path.chmod(0o2775)

"""Fetches a Hop pipeline from MinIO and prepares it for the Hop server."""

import logging
import os
import xml.etree.ElementTree as ET

from airflow.exceptions import AirflowException
from airflow.models import Variable
from minio import Minio

task_logger = logging.getLogger("airflow.task")

PIPELINES_BUCKET = "pipelines"
HOP_PROJECT_DIR = "/hop/config/projects/default"

# Hop resolves these at run time; they are not Python placeholders.
PARQUET_OUTPUT_TARGET = (
    "ftp://${minio_ftp}/data-products/${user_id}/${dag_display_name}/${dag_id}"
)


def update_parquet_filename_in_content(xml_content: str, new_filename: str) -> str:
    """Point every ParquetFileOutput transform at ``new_filename``."""
    root = ET.fromstring(xml_content)

    for transform in root.findall("transform"):
        transform_type = transform.find("type")
        if transform_type is not None and transform_type.text == "ParquetFileOutput":
            filename_base = transform.find("filename_base")
            if filename_base is not None:
                filename_base.text = new_filename

    return ET.tostring(root, encoding="unicode")


def download_pipeline(user_id: str, pipeline_file: str) -> str:
    """Download the pipeline for ``user_id`` and rewrite it for the Hop server."""
    minio_url = Variable.get("minio_url")
    minio_access_key = Variable.get("minio_access_key")
    minio_secret_key = Variable.get("minio_secret_key")

    pipeline_stem = pipeline_file[: -len(".hpl")]
    object_name = f"pipelines-created/{user_id}/{pipeline_stem}/{pipeline_file}"
    target_dir = os.path.join(HOP_PROJECT_DIR, user_id)
    target_path = os.path.join(target_dir, pipeline_file)

    task_logger.debug("Downloading pipeline %s from MinIO", object_name)
    client = Minio(
        endpoint=minio_url,
        access_key=minio_access_key,
        secret_key=minio_secret_key,
        secure=False,
    )
    client.fget_object(
        bucket_name=PIPELINES_BUCKET,
        object_name=object_name,
        file_path=target_path,
    )
    task_logger.info("Download of pipeline from MinIO completed")

    try:
        with open(target_path, "r+") as handle:
            content = handle.read()
            updated = content.replace("${PROJECT_HOME}", "/files/")
            updated = update_parquet_filename_in_content(updated, PARQUET_OUTPUT_TARGET)
            handle.seek(0)
            handle.write(updated)
            handle.truncate()
    except Exception as exc:
        task_logger.error("Error while modifying the pipeline file: %s", exc)
        raise AirflowException(f"Failed to rewrite pipeline file: {exc}") from exc

    return target_path

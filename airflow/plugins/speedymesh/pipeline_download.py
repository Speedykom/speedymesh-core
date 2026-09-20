"""Fetches a Hop pipeline from MinIO and prepares it for the Hop server."""

import logging
import os

from airflow.exceptions import AirflowException
from airflow.models import Variable
from minio import Minio

from speedymesh.pipeline_rewrite import rewrite_pipeline_content

task_logger = logging.getLogger("airflow.task")

PIPELINES_BUCKET = "pipelines"
HOP_PROJECT_DIR = "/hop/config/projects/default"


def pipeline_target_path(user_id: str, pipeline_file: str) -> str:
    """Where a downloaded pipeline lands on the shared Hop volume.

    Shared with the DAG builder so the lineage extraction reads exactly the file
    the Hop task runs, rather than rebuilding the path from its own assumptions.
    """
    return os.path.join(HOP_PROJECT_DIR, user_id, pipeline_file)


def download_pipeline(user_id: str, pipeline_file: str) -> str:
    """Download the pipeline for ``user_id`` and rewrite it for the Hop server."""
    minio_url = Variable.get("minio_url")
    minio_access_key = Variable.get("minio_access_key")
    minio_secret_key = Variable.get("minio_secret_key")

    pipeline_stem = pipeline_file[: -len(".hpl")]
    object_name = f"pipelines-created/{user_id}/{pipeline_stem}/{pipeline_file}"
    target_path = pipeline_target_path(user_id, pipeline_file)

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
            updated = rewrite_pipeline_content(content, user_id)
            handle.seek(0)
            handle.write(updated)
            handle.truncate()
    except Exception as exc:
        task_logger.error("Error while modifying the pipeline file: %s", exc)
        raise AirflowException(f"Failed to rewrite pipeline file: {exc}") from exc

    return target_path

"""Builds one DAG per stored pipeline config.

Configs are read as data from the config store; no DAG source is generated.
This is the only DAG file in the folder and it is reviewed and version
controlled.
"""

import logging
import os
from datetime import datetime, timedelta

from airflow import DAG
from airflow.operators.python import PythonOperator
from airflow_hop.operators import HopPipelineOperator

import dag_paths
from dag_factory import schema, store
from speedymesh.clickhouse_ingest import ClickHouseIngestOperator
from speedymesh.pipeline_download import download_pipeline
from speedymesh.superset_link import SupersetLinkOperator

logger = logging.getLogger(__name__)


def build_dag(config: dict) -> DAG:
    """Return the DAG described by a validated config."""
    start_date = datetime.fromisoformat(config["start_date"])

    default_args = {
        "owner": config["owner"],
        "depends_on_past": False,
        "email_on_failure": False,
        "email_on_retry": False,
        "retries": 1,
        "retry_delay": timedelta(minutes=5),
    }

    with DAG(
        dag_id=config["dag_id"],
        dag_display_name=config["display_name"],
        description=config["description"],
        default_args=default_args,
        start_date=start_date,
        schedule=config["schedule"],
        catchup=False,
        is_paused_upon_creation=False,
    ) as dag:
        pipeline_minio = PythonOperator(
            task_id="pipeline_minio",
            python_callable=download_pipeline,
            op_kwargs={
                "user_id": config["user_id"],
                "pipeline_file": config["pipeline_file"],
            },
        )

        # task_id is the pipeline file name: the backend reads it back to show
        # which pipeline a process chain runs.
        hop = HopPipelineOperator(
            task_id=config["pipeline_file"],
            task_display_name=config["pipeline_file"],
            pipeline=f"{config['user_id']}/{config['pipeline_file']}",
            pipe_config="remote hop server",
            project_name="default",
            log_level="Basic",
            hop_params={
                "user_id": config["user_id"],
                "minio_ftp": "{{ var.value.minio_access_key }}:"
                "{{ var.value.minio_secret_key }}@"
                "{{ var.value.minio_ftp_server }}",
                "dag_id": config["dag_id"],
                "dag_display_name": config["display_name"],
            },
        )

        clickhouse = ClickHouseIngestOperator(
            table_name=config["table_name"],
            user_id=config["user_id"],
            dag_id=config["dag_id"],
            display_name=config["display_name"],
        )

        # A Superset dataset is named after the physical table it reads, so it
        # follows table_name and not the display name.
        superset = SupersetLinkOperator(
            owner=config["owner"],
            dataset_name=config["table_name"],
        )

        pipeline_minio >> hop >> clickhouse >> superset

    return dag


def report_generated_dag_files(dag_root: str = None) -> int:
    """Log the leftover generated DAG files that still define DAGs of their own."""
    leftovers = dag_paths.generated_dag_files(dag_root or dag_paths.DEFAULT_DAG_ROOT)
    if leftovers:
        logger.error(
            "%d generated DAG file(s) still in the DAG folder: %s. They run the "
            "pre-config code and take precedence over a config with the same "
            "dag_id; run migrate_dags_to_configs.py to convert and remove "
            "them.",
            len(leftovers),
            ", ".join(os.path.basename(path) for path in leftovers),
        )
    return len(leftovers)


def register_dags(namespace: dict, root: str = None) -> int:
    """Validate every stored config and add the resulting DAGs to ``namespace``."""
    registered = 0
    for dag_id, document in store.list_raw(root):
        if document is None:
            logger.error("pipeline config %s is unreadable or not valid JSON", dag_id)
            continue
        try:
            config = schema.validate(document)
        except schema.ConfigError as exc:
            logger.error("pipeline config %s rejected: %s", dag_id, exc)
            continue
        if config["dag_id"] != dag_id:
            logger.error(
                "pipeline config %s declares dag_id %s; skipping",
                dag_id,
                config["dag_id"],
            )
            continue
        try:
            namespace[dag_id] = build_dag(config)
        except Exception:
            logger.exception("building DAG %s failed", dag_id)
            continue
        registered += 1
    return registered


report_generated_dag_files()
register_dags(globals())

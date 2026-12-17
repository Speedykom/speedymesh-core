"""Datahub URN builders for Speedymesh assets:

Datahub URNS are case sensitive and structure sensitive
"""

from __future__ import annotations

# platform identifiers as they appear in DataHub (urn:li:dataPlatform:<platform>).
PLATFORM_CLICKHOUSE = "clickhouse"
PLATFORM_S3 = "s3"
PLATFORM_POSTGRES = "postgres"
PLATFORM_AIRFLOW = "airflow"
# The platform of the logical dataset each product output port gets (ADR 2026-10-06, section 7).
PLATFORM_SPEEDYMESH = "speedymesh"

DEFAULT_ENV = "PROD"

DEFAULT_AIRFLOW_CLUSTER = "prod"


def data_platform_urn(platform: str) -> str:
    return f"urn:li:dataPlatform:{platform}"


def dataset_urn(platform: str, name: str, env: str = DEFAULT_ENV) -> str:
    """Build a dataset URN: urn:li:dataset:(urn:li:dataPlatform:<p>,<name>,<env>)."""
    return f"urn:li:dataset:({data_platform_urn(platform)},{name},{env})"


def clickhouse_dataset_urn(table: str, database: str = "default", env: str = DEFAULT_ENV) -> str:
    """ClickHouse table for a data product. Table name == DataProduct.name."""
    return dataset_urn(PLATFORM_CLICKHOUSE, f"{database}.{table}", env)


def minio_dataset_urn(owner_id: str, name: str, bucket: str = "data-products", env: str = DEFAULT_ENV) -> str:
    """MinIO parquet object for a data product."""
    key = f"{owner_id}/{name}/{name}.parquet"
    return dataset_urn(PLATFORM_S3, f"{bucket}/{key}", env)


def postgres_dataset_urn(
    table: str, schema: str = "public", database: str = "speedymesh", env: str = DEFAULT_ENV
) -> str:
    """Backend Postgres table (3-level name: <db>.<schema>.<table>)."""
    return dataset_urn(PLATFORM_POSTGRES, f"{database}.{schema}.{table}", env)


def airflow_flow_urn(dag_id: str, cluster: str = DEFAULT_AIRFLOW_CLUSTER) -> str:
    """DataFlow URN for a data product's Airflow DAG. DAG id == DataProduct.name."""
    return f"urn:li:dataFlow:({PLATFORM_AIRFLOW},{dag_id},{cluster})"


def airflow_job_urn(dag_id: str, task_id: str, cluster: str = DEFAULT_AIRFLOW_CLUSTER) -> str:
    """DataJob URN for a single Airflow task inside a data product's DAG."""
    return f"urn:li:dataJob:({airflow_flow_urn(dag_id, cluster)},{task_id})"


def hop_job_urn(dag_id: str, pipeline_file: str, cluster: str = DEFAULT_AIRFLOW_CLUSTER) -> str:
    """DataJob URN for the Apache Hop step of a data product's DAG

    Hop is modelled as a dataJob under the DAG's existing Airflow dataFlow
    rather than as a platform of its own: the pipeline only ever runs as an
    Airflow task, and airflow/dags/speedymesh_pipelines.py sets that task's id
    to the pipeline file name. So this is the entity the DataHub Airflow plugin
    already publishes -- no new ingestion source is needed for it to resolve.
    """
    return airflow_job_urn(dag_id, pipeline_file, cluster)


def flow_id(urn: str) -> str:
    """The flow id of a dataFlow urn, or of the flow a dataJob urn belongs to; empty for any other urn.

    For a data product's pipeline the flow id is its DAG id, which is the product's name (``airflow_flow_urn``).
    """
    entity_type = entity_type_from_urn(urn)
    if entity_type == "dataJob":
        urn = urn[len("urn:li:dataJob:(") :]
    elif entity_type != "dataFlow":
        return ""
    marker = "urn:li:dataFlow:("
    if not urn.startswith(marker):
        return ""
    parts = urn[len(marker) :].split(",", 2)
    return parts[1] if len(parts) == 3 else ""


def pipeline_input_urn(object_key: str, bucket: str = "pipelines", env: str = DEFAULT_ENV) -> str:
    """A file staged in MinIO as an input to a Hop pipeline.

    ``object_key`` is the key relative to the bucket, owner segment included:
    pipeline/views.py stages these as ``external_files/<user_id>/<file>``. The
    MinIO ingestion recipe already walks ``s3://pipelines/*`` to four levels, so
    a key of that exact shape is one DataHub has really seen -- which a key
    missing the owner segment would not be.
    """
    return dataset_urn(PLATFORM_S3, f"{bucket}/{object_key}", env)


# A data product has one output port; its dataset keeps the name its unnamed port already had.
OUTPUT_PORT_NAME = "default"


def logical_dataset_urn(product_name: str, port_name: str, env: str = DEFAULT_ENV) -> str:
    """The logical dataset of one output port, on the speedymesh platform."""
    return dataset_urn(PLATFORM_SPEEDYMESH, f"{product_name}.{port_name}", env)


def entity_type_from_urn(urn: str) -> str:
    """Return the DataHub entity type embedded in a URN (e.g. "dataset")."""
    # urn:li:<entityType>:(...)
    try:
        return urn.split(":", 3)[2]
    except IndexError:  # pragma: no cover - defensive
        return ""


def dataset_platform(urn: str) -> str:
    """The platform of a dataset urn, ``urn:li:dataset:(urn:li:dataPlatform:<p>,<name>,<env>)``."""
    marker = "urn:li:dataPlatform:"
    if marker not in urn:
        return ""
    return urn.split(marker, 1)[1].split(",", 1)[0]


def dataset_name(urn: str) -> str:
    """The name part of a dataset urn."""
    parts = urn.rsplit(",", 2)
    return parts[1] if len(parts) == 3 else urn

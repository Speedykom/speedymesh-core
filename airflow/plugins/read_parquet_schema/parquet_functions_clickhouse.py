from airflow.sdk import Variable
from pyarrow import fs, parquet as pq
from typing import Dict, List

def read_parquet_schema(key: str) -> pq.ParquetSchema:
    """Read parquet schema from MinIO"""
    # Read at call time: at import time this runs during DAG parsing.
    s3 = fs.S3FileSystem(
        access_key=Variable.get("minio_access_key"),
        secret_key=Variable.get("minio_secret_key"),
        endpoint_override=Variable.get("minio_url"),
        region="us-east-2",
        scheme="http"
    )
    file = pq.ParquetFile('data-products/{}'.format(key), filesystem=s3)
    return file.schema

def _is_nullable(schema: pq.ParquetSchema, col) -> bool:
    """True when the parquet column may hold nulls.

    Real source data has gaps (a DHIS2 analytics series with no value for a
    period, for example), and a plain Int64 column cannot store one: the load
    fails with "Type mismatch ... Expected Int64 got <class 'float'>: nan" and
    the whole product never reaches ClickHouse (SPEED-1048). The arrow schema's
    nullable flag is the more accurate signal; fall back to the definition
    level (parquet's own way of saying "optional") if it is ever unavailable.
    """
    try:
        return bool(schema.to_arrow_schema().field(col.name).nullable)
    except Exception:  # noqa: BLE001 - never fail schema inference over this
        return getattr(col, "max_definition_level", 0) > 0


def convert_parquet_schema_to_clickhouse_dimensions(schema: pq.ParquetSchema) -> List[Dict[str, str]]:
    """
        Convert parquet schema directly to ClickHouse types.
    """
    dimensions = []

    for col in schema:
        column_def = {"name": col.name}
        base_type = None

        # 1) Check logical type mapping first
        if col.logical_type is not None and hasattr(col.logical_type, "type"):
            logical_type = col.logical_type.type

            if logical_type == "TIMESTAMP":
                # Assume milliseconds precision for ClickHouse DateTime64
                base_type = "DateTime64(3)"
            elif logical_type == "DATE":
                base_type = "Date"

        # 2) Fallback to physical type mapping
        if base_type is None:
            if col.physical_type == "INT32":
                base_type = "Int32"
            elif col.physical_type == "INT64":
                base_type = "Int64"
            elif col.physical_type == "BOOLEAN":
                base_type = "UInt8"
            elif col.physical_type == "FLOAT":
                base_type = "Float32"
            elif col.physical_type == "DOUBLE":
                base_type = "Float64"
            else:
                base_type = "String"

        column_def["type"] = (
            f"Nullable({base_type})" if _is_nullable(schema, col) else base_type
        )
        dimensions.append(column_def)

    return dimensions

def read_parquet_schema_for_clickhouse(file: str, path: str = '') -> List[Dict[str, str]]:
    """
        Read parquet schema straight from MinIO over S3 and convert it.
    """
    full_path = '{}/{}'.format(path, file) if len(path) > 0 else file
    schema = read_parquet_schema(full_path)
    return convert_parquet_schema_to_clickhouse_dimensions(schema)


def read_parquet_schema_for_clickhouse_from_file(local_path: str) -> List[Dict[str, str]]:
    """
        Convert the schema of an already-downloaded parquet file.
    """
    return convert_parquet_schema_to_clickhouse_dimensions(
        pq.ParquetFile(local_path).schema
    )

from airflow.models import Variable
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

def _is_optional(col) -> bool:
    """True when the parquet column may hold nulls.

    A definition level above zero is parquet's way of saying "optional". Real
    source data has gaps (a DHIS2 analytics series with no value for a period,
    for example), and a plain Int64 column cannot store one: the load fails with
    "Type mismatch ... Expected Int64 got <class 'float'>: nan" and the whole
    product never reaches ClickHouse (SPEED-1048).
    """
    return getattr(col, "max_definition_level", 0) > 0


def _nullable(column_def: Dict[str, str], col) -> Dict[str, str]:
    if _is_optional(col) and not column_def["type"].startswith("Nullable("):
        column_def["type"] = "Nullable({})".format(column_def["type"])
    return column_def


def convert_parquet_schema_to_clickhouse_dimensions(schema: pq.ParquetSchema) -> List[Dict[str, str]]:
    """Convert parquet schema directly to ClickHouse types"""
    dimensions = []

    for col in schema:
        column_def = {"name": col.name}

        # 1) Check logical type mapping first
        if col.logical_type is not None and hasattr(col.logical_type, "type"):
            logical_type = col.logical_type.type

            if logical_type == "TIMESTAMP":
                # Assume milliseconds precision for ClickHouse DateTime64
                column_def["type"] = "DateTime64(3)"
                dimensions.append(_nullable(column_def, col))
                continue

            if logical_type == "DATE":
                column_def["type"] = "Date"
                dimensions.append(_nullable(column_def, col))
                continue
        
        # 2) Fallback to physical type mapping
        if col.physical_type == "INT32":
            column_def["type"] = "Int32"
        elif col.physical_type == "INT64":
            column_def["type"] = "Int64"
        elif col.physical_type == "BOOLEAN":
            column_def["type"] = "UInt8"
        elif col.physical_type == "FLOAT":
            column_def["type"] = "Float32"
        elif col.physical_type == "DOUBLE":
            column_def["type"] = "Float64"
        else:
            column_def["type"] = "String"

        dimensions.append(_nullable(column_def, col))

    return dimensions

def read_parquet_schema_for_clickhouse(file: str, path: str = '') -> List[Dict[str, str]]:
    """Read parquet schema and convert to ClickHouse format"""
    full_path = '{}/{}'.format(path, file) if len(path) > 0 else file
    schema = read_parquet_schema(full_path)
    return convert_parquet_schema_to_clickhouse_dimensions(schema)

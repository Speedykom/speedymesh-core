from airflow.models import Variable
from pyarrow import fs, parquet as pq
from typing import Dict, List

minio_url = Variable.get("minio_url")
minio_access_key = Variable.get("minio_access_key")
minio_secret_key = Variable.get("minio_secret_key")

def read_parquet_schema(key: str) -> pq.ParquetSchema:
    """Read parquet schema from MinIO"""
    s3 = fs.S3FileSystem(
        access_key=minio_access_key,
        secret_key=minio_secret_key,
        endpoint_override=minio_url,
        region="us-east-2",
        scheme="http"
    )
    file = pq.ParquetFile('data-products/{}'.format(key), filesystem=s3)
    return file.schema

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
                dimensions.append(column_def)
                continue

            if logical_type == "DATE":
                column_def["type"] = "Date"
                dimensions.append(column_def)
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

        dimensions.append(column_def)

    return dimensions

def read_parquet_schema_for_clickhouse(file: str, path: str = '') -> List[Dict[str, str]]:
    """Read parquet schema and convert to ClickHouse format"""
    full_path = '{}/{}'.format(path, file) if len(path) > 0 else file
    schema = read_parquet_schema(full_path)
    return convert_parquet_schema_to_clickhouse_dimensions(schema)

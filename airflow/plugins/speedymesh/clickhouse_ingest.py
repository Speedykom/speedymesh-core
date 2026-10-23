"""Loads a pipeline's parquet output from MinIO into ClickHouse."""

import logging
import os
from decimal import Decimal
from typing import Dict, List

import pandas as pd
from airflow.models import BaseOperator, Variable
from airflow.utils.context import Context
from clickhouse_driver import Client
from minio import Minio

from read_parquet_schema.parquet_functions_clickhouse import (
    read_parquet_schema_for_clickhouse,
)
from speedymesh.identifiers import quote_ch, quote_ch_column

task_logger = logging.getLogger("airflow.task")

DATA_PRODUCTS_BUCKET = "data-products"
BATCH_SIZE = 10000


class ClickHouseIngestOperator(BaseOperator):
    """Recreates the target table from the parquet schema and loads its rows."""

    def __init__(
        self, table_name: str, user_id: str, dag_id: str, display_name: str, **kwargs
    ):
        super().__init__(task_id="clickhouse_ingestion", **kwargs)
        self.table_name = table_name
        self.user_id = user_id
        self.parquet_dag_id = dag_id
        self.display_name = display_name

    def execute(self, context: Context):
        schema = read_parquet_schema_for_clickhouse(
            file=f"{self.parquet_dag_id}.parquet",
            path=f"{self.user_id}/{self.display_name}",
        )

        client = Client(
            host=Variable.get("clickhouse_host"),
            port=int(Variable.get("clickhouse_tcp_port")),
            user=Variable.get("clickhouse_user"),
            password=Variable.get("clickhouse_password"),
            database=Variable.get("clickhouse_database"),
        )

        quoted_table = quote_ch(self.table_name)
        client.execute(f"DROP TABLE IF EXISTS {quoted_table}")
        client.execute(self.generate_create_table_sql(quoted_table, schema))

        self.load_parquet_data(client, quoted_table, schema)

        task_logger.info("ClickHouse ingestion successfully completed")

    def generate_create_table_sql(self, quoted_table: str, schema: List[dict]) -> str:
        """Build the CREATE TABLE statement for a parquet-derived schema."""
        columns = [
            f"{quote_ch_column(column['name'])} {column.get('type', 'String')}"
            for column in schema
        ]
        columns_sql = ",\n    ".join(columns)
        return f"""
        CREATE TABLE {quoted_table} (
            {columns_sql}
        ) ENGINE = MergeTree()
        ORDER BY tuple()
        """

    def load_parquet_data(self, client: Client, quoted_table: str, schema: List[dict]):
        """Download the parquet output and insert it in batches."""
        minio_client = Minio(
            endpoint=Variable.get("minio_url"),
            access_key=Variable.get("minio_access_key"),
            secret_key=Variable.get("minio_secret_key"),
            secure=False,
        )

        parquet_path = (
            f"{self.user_id}/{self.display_name}/{self.parquet_dag_id}.parquet"
        )
        local_file_path = f"/tmp/{self.parquet_dag_id}.parquet"

        minio_client.fget_object(
            bucket_name=DATA_PRODUCTS_BUCKET,
            object_name=parquet_path,
            file_path=local_file_path,
        )

        try:
            frame = pd.read_parquet(local_file_path)
            frame = self._normalize(frame, schema)
            self._insert(client, quoted_table, frame)
        finally:
            os.remove(local_file_path)

    @staticmethod
    def _normalize(frame: pd.DataFrame, schema: List[dict]) -> pd.DataFrame:
        """Coerce pandas dtypes to the Python types clickhouse_driver expects."""
        ch_types: Dict[str, str] = {c["name"]: c["type"] for c in schema}

        for col in frame.columns:
            ch_type = ch_types.get(col, "String")
            if ch_type.startswith("Nullable(") and ch_type.endswith(")"):
                ch_type = ch_type[len("Nullable(") : -1]

            if ch_type in ("Date", "Date32"):
                frame[col] = pd.to_datetime(frame[col], errors="coerce").dt.date

            elif ch_type.startswith("DateTime"):
                series = pd.to_datetime(frame[col], errors="coerce")
                try:
                    series = series.dt.tz_localize(None)
                except TypeError:
                    pass
                frame[col] = series.dt.to_pydatetime()

            elif ch_type == "UInt8" and frame[col].dtype == "bool":
                frame[col] = frame[col].astype("uint8")

            elif ch_type.startswith(("Int", "UInt")):
                try:
                    numbers = pd.to_numeric(frame[col], errors="coerce")
                    # A gap turns a pandas integer column into floats (13.0),
                    # which clickhouse_driver refuses for an Int column just as
                    # it refuses NaN: hand it Python ints, and None for a gap.
                    frame[col] = pd.Series(
                        [None if pd.isna(x) else int(x) for x in numbers],
                        index=frame.index,
                        dtype=object,
                    )
                except Exception as exc:
                    task_logger.warning(
                        "Could not convert column '%s' to numeric, leaving as is: %s",
                        col,
                        exc,
                    )

            elif ch_type.startswith("Decimal"):
                frame[col] = frame[col].apply(
                    lambda x: Decimal(str(x)) if pd.notnull(x) else None
                )

        # `where(..., None)` puts NaN back into a float column: pandas has no
        # None in a float dtype. Go through object dtype so a missing value
        # reaches clickhouse_driver as None and lands in a Nullable column
        # instead of raising "Expected Int64 got <class 'float'>: nan".
        frame = frame.astype(object)
        return frame.where(frame.notna(), None)

    @staticmethod
    def _insert(client: Client, quoted_table: str, frame: pd.DataFrame):
        total_rows = len(frame)
        task_logger.info(
            "Inserting %d rows into ClickHouse table %s", total_rows, quoted_table
        )

        for start in range(0, total_rows, BATCH_SIZE):
            batch = frame.iloc[start : start + BATCH_SIZE]
            columns = ", ".join(quote_ch_column(col) for col in batch.columns)
            insert_sql = f"INSERT INTO {quoted_table} ({columns}) VALUES"
            rows = (row for row in batch.itertuples(index=False, name=None))
            client.execute(insert_sql, rows, types_check=True)
            task_logger.debug(
                "Inserted rows %d to %d",
                start + 1,
                min(start + BATCH_SIZE, total_rows),
            )

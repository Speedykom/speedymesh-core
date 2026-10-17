"""Read a data product's Parquet file from MinIO and convert it to a download format.

Shared by the exposed-data-product download and the dataspace transfer worker.
"""

import io
import os

import numpy as np
import pandas as pd
from minio.error import S3Error

from utils.minio import client


def get_file_from_minio(dp_owner_id, dp_name):
    try:
        bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
        prefix = f"{dp_owner_id}/{dp_name}/"
        objects = client.list_objects(bucket_name, prefix=prefix, recursive=True)
        for obj in objects:
            if obj.object_name.lower().endswith(".parquet"):
                return obj.object_name
        return None
    except S3Error:
        return None


def convert_parquet_to_format(parquet_data, output_format):
    df = pd.read_parquet(io.BytesIO(parquet_data))

    if output_format == "csv":
        output = io.StringIO()
        df.to_csv(output, index=False)
        return output.getvalue().encode(), "text/csv"
    elif output_format == "excel":
        df_excel = df.copy()

        if hasattr(df_excel.index, "tz") and df_excel.index.tz is not None:
            df_excel.index = df_excel.index.tz_localize(None)

        for col in df_excel.columns:
            col_data = df_excel[col]

            if pd.api.types.is_datetime64_any_dtype(col_data):
                try:
                    if hasattr(col_data, "dt") and hasattr(col_data.dt, "tz") and col_data.dt.tz is not None:
                        df_excel[col] = col_data.dt.tz_localize(None)
                except (AttributeError, TypeError):
                    df_excel[col] = col_data.astype(str)

            elif any(tz_indicator in str(col_data.dtype).lower() for tz_indicator in ["tz", "utc", "+", "timezone"]):
                try:
                    temp_dt = pd.to_datetime(col_data, errors="coerce")
                    if hasattr(temp_dt, "dt") and hasattr(temp_dt.dt, "tz") and temp_dt.dt.tz is not None:
                        df_excel[col] = temp_dt.dt.tz_localize(None)
                    else:
                        df_excel[col] = temp_dt
                except Exception:
                    df_excel[col] = col_data.astype(str)

            elif pd.api.types.is_complex_dtype(col_data):
                df_excel[col] = col_data.astype(str)

            elif pd.api.types.is_numeric_dtype(col_data):
                df_excel[col] = col_data.replace([np.inf, -np.inf], np.nan)

            elif col_data.dtype == "object":
                sample_str = col_data.dropna().astype(str).head(3)
                if not sample_str.empty and any(
                    any(tz_pattern in str(val) for tz_pattern in ["+", "Z", "UTC", "GMT", "EST", "PST"])
                    for val in sample_str
                ):
                    try:
                        temp_dt = pd.to_datetime(col_data, errors="coerce", utc=True)
                        df_excel[col] = temp_dt.dt.tz_localize(None)
                    except Exception:
                        pass

        for col in df_excel.columns:
            dtype_str = str(df_excel[col].dtype)
            if "datetime64[ns," in dtype_str or "+" in dtype_str:
                try:
                    df_excel[col] = pd.to_datetime(df_excel[col]).dt.tz_localize(None)
                except Exception:
                    df_excel[col] = df_excel[col].astype(str)

        output = io.BytesIO()
        try:
            with pd.ExcelWriter(output, engine="openpyxl") as writer:
                df_excel.to_excel(writer, index=False)
        except ValueError as e:
            if "timezone" in str(e).lower():
                for col in df_excel.columns:
                    if pd.api.types.is_datetime64_any_dtype(df_excel[col]):
                        df_excel[col] = df_excel[col].astype(str)
                output = io.BytesIO()
                with pd.ExcelWriter(output, engine="openpyxl") as writer:
                    df_excel.to_excel(writer, index=False)
            else:
                raise e

        return output.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    elif output_format == "json":
        return df.to_json(orient="records", date_format="iso").encode(), "application/json"
    elif output_format == "parquet":
        return parquet_data, "application/octet-stream"
    else:
        raise ValueError(f"Unsupported format: {output_format}")


def list_parquet_files(dp_owner_id, dp_name):
    """Every .parquet object of a data product (the transfer worker refuses products with more than one)."""
    bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
    prefix = f"{dp_owner_id}/{dp_name}/"
    objects = client.list_objects(bucket_name, prefix=prefix, recursive=True)
    return [obj.object_name for obj in objects if obj.object_name.lower().endswith(".parquet")]


def _bucket():
    return os.getenv("DATA_PRODUCTS_BUCKET", "data-products")


def object_size(object_name):
    """Size in bytes of one stored data product object."""
    return client.stat_object(_bucket(), object_name).size


def read_object(object_name):
    """The whole content of one stored data product object."""
    response = client.get_object(_bucket(), object_name)
    try:
        return response.read()
    finally:
        response.close()
        response.release_conn()

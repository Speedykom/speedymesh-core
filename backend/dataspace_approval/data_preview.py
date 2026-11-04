"""What a reviewer sees of the data a publication exposes (SPEED-1666).

Both review stages see the product's domain, where its output lives, its
columns with their types, and, when the output can be read, its number of rows
and its size. The team stage also sees a sample of up to ``SAMPLE_ROW_LIMIT``
rows: the team admin can already read their own team's products, so the sample
gives them nothing new. The organization stage never sees a row value:
``dataspace_manager`` grants no read on data-layer resources, and the structure
is what that stage shares.

The columns come from the product's output (the parquet the product's own
preview reads), so a sample's header matches its rows; a product with no
readable output falls back to its data contract's schema. Whatever cannot be
known is answered as such (``None`` and a ``data_status``), never as an empty
list.

The output is never downloaded whole. It is read through ranged requests: the
organization stage fetches only the parquet footer, where the row count and the
schema live, and the team stage fetches the footer plus the column chunks of
the row groups its sample comes from. A row group is read whole, so a product
written as a single row group is still read almost entirely at the team stage.
"""

import io
import json
import logging
import os
from dataclasses import dataclass
from typing import Optional

import pyarrow as pa
import pyarrow.parquet as pq
import pyarrow.types as pat
from django.core.exceptions import ValidationError

from data_contract.models import DataContract
from data_product.masking import mask_sensitive_dataframe
from utils.minio import client

logger = logging.getLogger(__name__)

SAMPLE_ROW_LIMIT = 10

DATA_AVAILABLE = "available"
# The product has no output yet, or no owner to locate it by.
DATA_MISSING = "no_data"
# The output exists but storage could not be read or the file could not be parsed.
DATA_UNAVAILABLE = "unavailable"

COLUMNS_FROM_DATA = "data"
COLUMNS_FROM_DATA_CONTRACT = "data_contract"

# ODCS logical types as the review screens name them.
_CONTRACT_TYPES = {
    "string": "string",
    "text": "string",
    "integer": "int",
    "int": "int",
    "long": "int",
    "number": "float",
    "float": "float",
    "double": "float",
    "decimal": "decimal",
    "boolean": "bool",
    "bool": "bool",
    "date": "date",
    "timestamp": "datetime",
    "datetime": "datetime",
    "time": "time",
    "object": "object",
    "array": "array",
}


def _bucket_name():
    # The same bucket the product's own preview reads.
    return os.getenv("DATA_PRODUCTS_BUCKET", "data-products")


@dataclass
class _ProductOutput:
    status: str
    location: Optional[str] = None
    size_bytes: Optional[int] = None
    parquet: Optional[pq.ParquetFile] = None


class _RangeReader(io.RawIOBase):
    """A read-only, seekable view of a storage object that fetches only the bytes read.

    pyarrow seeks to the footer and reads the ranges it needs, and each read
    here is one ranged GET, so opening a parquet file costs its footer, not its
    size.
    """

    def __init__(self, bucket, key, size):
        super().__init__()
        self._bucket = bucket
        self._key = key
        self._size = size
        self._position = 0

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self._position

    def seek(self, offset, whence=io.SEEK_SET):
        if whence == io.SEEK_SET:
            position = offset
        elif whence == io.SEEK_CUR:
            position = self._position + offset
        elif whence == io.SEEK_END:
            position = self._size + offset
        else:
            raise ValueError(f"invalid whence: {whence}")
        self._position = max(0, position)
        return self._position

    def readinto(self, buffer):
        length = min(len(buffer), self._size - self._position)
        if length <= 0:
            return 0
        response = client.get_object(self._bucket, self._key, offset=self._position, length=length)
        try:
            data = response.read()
        finally:
            response.close()
            response.release_conn()
        buffer[: len(data)] = data
        self._position += len(data)
        return len(data)


def _locate_output(product):
    """The product's parquet object in storage, as the product preview finds it, or None."""
    try:
        owner_id = product.owner_id
    except ValidationError:
        return None
    prefix = f"{owner_id}/{product.name}/"
    for obj in client.list_objects(_bucket_name(), prefix=prefix, recursive=True):
        if obj.object_name.lower().endswith(".parquet"):
            return obj
    return None


def _read_output(product):
    bucket = _bucket_name()
    try:
        obj = _locate_output(product)
    except Exception:
        logger.exception("review preview: could not list the output of data product %s", product.id)
        return _ProductOutput(DATA_UNAVAILABLE)
    if obj is None:
        return _ProductOutput(DATA_MISSING)

    location = f"s3://{bucket}/{obj.object_name}"
    try:
        size = obj.size if obj.size is not None else client.stat_object(bucket, obj.object_name).size
        parquet = pq.ParquetFile(_RangeReader(bucket, obj.object_name, int(size)))
    except Exception:
        logger.exception("review preview: could not read the output of data product %s", product.id)
        return _ProductOutput(DATA_UNAVAILABLE, location=location)
    return _ProductOutput(DATA_AVAILABLE, location=location, size_bytes=int(size), parquet=parquet)


def _arrow_type_name(arrow_type):
    if pat.is_boolean(arrow_type):
        return "bool"
    if pat.is_integer(arrow_type):
        return "int"
    if pat.is_floating(arrow_type):
        return "float"
    if pat.is_decimal(arrow_type):
        return "decimal"
    if pat.is_timestamp(arrow_type):
        return "datetime"
    if pat.is_date(arrow_type):
        return "date"
    if pat.is_time(arrow_type):
        return "time"
    if pat.is_string(arrow_type) or pat.is_large_string(arrow_type):
        return "string"
    if pat.is_dictionary(arrow_type):
        return _arrow_type_name(arrow_type.value_type)
    return str(arrow_type)


def _columns_from_data(parquet):
    return [{"name": field.name, "type": _arrow_type_name(field.type)} for field in parquet.schema_arrow]


def _contract_schemas(product):
    ports = product.output_ports if isinstance(product.output_ports, list) else []
    for port in ports:
        if not isinstance(port, dict):
            continue
        contract_id = str(port.get("dataContractId") or "").strip()
        if not contract_id:
            continue
        try:
            contract = DataContract.objects.filter(id=contract_id).only("schema").first()
        except (ValueError, ValidationError):
            continue
        if contract is not None:
            yield contract.schema


def _columns_from_contract(product):
    """The first contract-bound output port's declared columns, or None when none declares any."""
    for schema in _contract_schemas(product):
        objects = schema if isinstance(schema, list) else [schema]
        columns = []
        for obj in objects:
            if not isinstance(obj, dict) or not isinstance(obj.get("properties"), list):
                continue
            for prop in obj["properties"]:
                name = str(prop.get("name") or "").strip() if isinstance(prop, dict) else ""
                if not name:
                    continue
                declared = str(prop.get("logicalType") or prop.get("physicalType") or "").strip()
                columns.append({"name": name, "type": _CONTRACT_TYPES.get(declared.lower(), declared)})
        if columns:
            return columns
    return None


def _sample_rows(parquet, product):
    """Up to SAMPLE_ROW_LIMIT rows, masked the way the product's own preview masks them."""
    batches = []
    remaining = SAMPLE_ROW_LIMIT
    for batch in parquet.iter_batches(batch_size=SAMPLE_ROW_LIMIT):
        batches.append(batch.slice(0, remaining))
        remaining -= min(batch.num_rows, remaining)
        if remaining <= 0:
            break
    table = pa.Table.from_batches(batches, schema=parquet.schema_arrow)
    df, masked = mask_sensitive_dataframe(table.to_pandas(), product)
    try:
        rows = json.loads(df.to_json(orient="records", date_format="iso"))
    except Exception:
        rows = json.loads(df.astype(str).to_json(orient="records"))
    return rows, masked


def _overview(product, output):
    columns, source = None, None
    if output.parquet is not None:
        columns, source = _columns_from_data(output.parquet), COLUMNS_FROM_DATA
    else:
        columns = _columns_from_contract(product)
        source = COLUMNS_FROM_DATA_CONTRACT if columns is not None else None
    domain = getattr(product, "domain", None)
    return {
        "data_product_id": str(product.id),
        "domain": domain.name if domain is not None else None,
        "output_port_location": output.location,
        "data_status": output.status,
        "row_count": output.parquet.metadata.num_rows if output.parquet is not None else None,
        "size_bytes": output.size_bytes,
        "columns": columns,
        "columns_source": source,
    }


def organization_stage_preview(publication):
    """Structure and size only. No row is ever read here."""
    product = publication.data_product
    return _overview(product, _read_output(product))


def team_stage_preview(publication):
    """Structure, size and a sample of up to SAMPLE_ROW_LIMIT rows."""
    product = publication.data_product
    output = _read_output(product)
    preview = _overview(product, output)
    rows, masked = None, False
    if output.parquet is not None:
        try:
            rows, masked = _sample_rows(output.parquet, product)
        except Exception:
            logger.exception("review preview: could not read a sample of data product %s", product.id)
            preview["data_status"] = DATA_UNAVAILABLE
    preview.update({"sample_rows": rows, "sample_limit": SAMPLE_ROW_LIMIT, "masked": masked})
    return preview

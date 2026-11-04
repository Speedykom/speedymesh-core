"""One logical dataset per data product output port (ADR 2026-10-06, section 7).

The logical dataset lives on the ``speedymesh`` platform and is what the
catalogue, search and lineage show for a port: its contract schema, and
lineage down to the physical objects ingestion already knows, the parquet
object in MinIO and the ClickHouse table. The physical datasets keep the
schema ingestion infers; the backend never writes to them.

Schema source: the port's own ``dataContractId`` and nothing else. The
creation views write a product-level ``data_contract_id`` into every bare
port, so a port without one here has no contract: it gets no
``schemaMetadata``, and the emitter removes one it may have carried before.

ODCS logical types map onto DataHub's ``SchemaFieldDataType`` as follows;
the original ODCS value is kept verbatim as ``nativeDataType``:

    ODCS logicalType                      DataHub type
    ------------------------------------  ------------
    string                                StringType
    integer, bigint, int, long, smallint  NumberType
    double, number, float, decimal        NumberType
    boolean                               BooleanType
    date                                  DateType
    timestamp, datetime, time             TimeType
    object                                RecordType
    array                                 ArrayType
    missing or anything else              NullType
"""

import logging
import threading
from typing import Dict, List, Optional, Tuple, Union

from django.core.exceptions import ValidationError

from data_contract.models import DataContract
from data_contract.visibility import contract_owner_id, product_owner_id, same_owner
from data_lineage import urns
from data_lineage.urns import logical_dataset_urn, port_names
from data_product.models import DataProduct

from .gms import GmsWriter, with_marker

logger = logging.getLogger(__name__)

PLATFORM = urns.PLATFORM_SPEEDYMESH
PLATFORM_URN = urns.data_platform_urn(PLATFORM)
PLATFORM_INFO = {"name": PLATFORM, "displayName": "SpeedyMesh", "type": "OTHERS", "datasetNameDelimiter": "."}

_TYPE_PREFIX = "com.linkedin.schema."
_ODCS_TO_DATAHUB = {
    "string": "StringType",
    "integer": "NumberType",
    "bigint": "NumberType",
    "int": "NumberType",
    "long": "NumberType",
    "smallint": "NumberType",
    "double": "NumberType",
    "number": "NumberType",
    "float": "NumberType",
    "decimal": "NumberType",
    "boolean": "BooleanType",
    "date": "DateType",
    "timestamp": "TimeType",
    "datetime": "TimeType",
    "time": "TimeType",
    "object": "RecordType",
    "array": "ArrayType",
}

_platform_registered = False
_platform_lock = threading.Lock()


def ensure_platform(writer: GmsWriter) -> None:
    """Register the speedymesh platform once per process; the upsert is idempotent."""
    global _platform_registered
    with _platform_lock:
        if _platform_registered:
            return
        writer.upsert_aspects("dataPlatform", PLATFORM_URN, {"dataPlatformInfo": PLATFORM_INFO})
        _platform_registered = True


def is_logical_dataset_urn(urn: str) -> bool:
    """Whether a urn names a dataset on the speedymesh platform, the only datasets the backend owns."""
    return str(urn or "").startswith(f"urn:li:dataset:({PLATFORM_URN},")


def contract_for_port(contract_id: Optional[str]) -> Optional[DataContract]:
    if not contract_id:
        return None
    try:
        return DataContract.objects.filter(id=contract_id).first()
    except (ValueError, ValidationError):
        return None


def datahub_type(logical_type: Optional[str]) -> str:
    name = _ODCS_TO_DATAHUB.get(str(logical_type or "").strip().lower(), "NullType")
    return f"{_TYPE_PREFIX}{name}"


def schema_fields(schema: Union[dict, List[dict], None]) -> List[dict]:
    """The contract's properties as DataHub schema fields, name, type and description only."""
    objects = schema if isinstance(schema, list) else [schema]
    fields = []
    for obj in objects:
        for prop in (obj or {}).get("properties") or []:
            name = str((prop or {}).get("name") or "").strip()
            if not name:
                continue
            native = str(prop.get("logicalType") or "")
            constraints = prop.get("constraints") or []
            field = {
                "fieldPath": name,
                "type": {"type": {datahub_type(native): {}}},
                "nativeDataType": native,
                "nullable": not (prop.get("required") or "REQUIRED" in constraints),
            }
            if prop.get("description"):
                field["description"] = str(prop["description"])
            fields.append(field)
    return fields


def schema_metadata(contract: DataContract) -> dict:
    return {
        "schemaName": contract.name,
        "platform": PLATFORM_URN,
        "version": 0,
        "hash": "",
        "platformSchema": {f"{_TYPE_PREFIX}OtherSchema": {"rawSchema": ""}},
        "fields": schema_fields(contract.schema),
    }


def upstream_lineage(product: DataProduct) -> dict:
    """The physical objects behind the port: the parquet in MinIO and the ClickHouse table."""
    upstreams = [{"dataset": urns.clickhouse_dataset_urn(product.name), "type": "COPY"}]
    try:
        parquet = urns.minio_dataset_urn(product.owner_id, product.name)
    except ValidationError:
        logger.warning("Data product %s records no owner; its parquet lineage is left out", product.id)
    else:
        upstreams.insert(0, {"dataset": parquet, "type": "COPY"})
    return {"upstreams": upstreams}


def logical_datasets(
    product: DataProduct, description: str, external_url: Optional[str]
) -> List[Tuple[str, Dict[str, dict]]]:
    """(urn, aspects) for every output port of the product."""
    return [(urn, aspects) for urn, aspects, _, _ in logical_dataset_entries(product, description, external_url)]


def logical_dataset_entries(
    product: DataProduct, description: str, external_url: Optional[str]
) -> List[Tuple[str, Dict[str, dict], Optional[DataContract], str]]:
    """(urn, aspects, contract, port name) for every output port of the product.

    A port's contract counts only when its owner is the product's owner, the rule search applies: a product
    made before SPEED-920 may name another owner's contract, whose columns are not the product's to show.
    """
    ports = product.output_ports or []
    names = port_names(ports)
    lineage = upstream_lineage(product)
    owner = product_owner_id(product)
    datasets = []
    for port, name in zip(ports, names, strict=True):
        properties = {
            "name": f"{product.name}.{name}",
            "description": str((port or {}).get("description") or "").strip() or description,
            "customProperties": with_marker(),
        }
        if external_url:
            properties["externalUrl"] = external_url
        aspects: Dict[str, dict] = {
            "datasetProperties": properties,
            "upstreamLineage": lineage,
            "status": {"removed": False},
        }
        contract = contract_for_port(str((port or {}).get("dataContractId") or "").strip())
        if contract is not None and not same_owner(contract_owner_id(contract), owner):
            logger.warning(
                "Data product %s port %s names contract %s of another owner; no schema is emitted",
                product.id,
                name,
                contract.id,
            )
            contract = None
        if contract is not None:
            aspects["schemaMetadata"] = schema_metadata(contract)
            aspects["deprecation"] = {
                "deprecated": contract.status == "deprecated",
                "note": "The SpeedyMesh contract is deprecated." if contract.status == "deprecated" else "",
                "actor": "urn:li:corpuser:datahub",
            }
        else:
            logger.info("Data product %s port %s has no contract; no schema is emitted", product.id, name)
        datasets.append((logical_dataset_urn(product.name, name), aspects, contract, name))
    return datasets

"""Let the schema type check accept every stored type a contract type allows.

datacontract-cli 0.10.35 maps each logical type to exactly one DuckDB type
(``integer`` to INTEGER, ``date`` to DATE, ``number`` to DECIMAL(None,None),
``timestamp`` to TIMESTAMP WITH TIME ZONE) and fails ``field_type`` on any other
stored type. Hop writes Integer as BIGINT,
Date as TIMESTAMP WITH TIME ZONE and Number as DOUBLE, so correct data failed.

Before a run we read the stored column types of the product's Parquet file.
For every property without its own ``physicalType`` whose logical type allows
the stored type, we write the stored type as the property's ``physicalType`` in
the copy of the contract handed to the CLI, which then checks that type
instead of its own mapping. A stored type outside the family is left alone, so
the CLI still reports the mismatch. A ``physicalType`` set by the author is
kept, so it stays an exact check. The stored contract is never changed.
"""

import copy
import logging
import re

logger = logging.getLogger(__name__)

INTEGER_TYPES = frozenset(
    {
        "TINYINT",
        "SMALLINT",
        "INTEGER",
        "BIGINT",
        "HUGEINT",
        "UTINYINT",
        "USMALLINT",
        "UINTEGER",
        "UBIGINT",
        "UHUGEINT",
    }
)
TIMESTAMP_WITHOUT_TIME_ZONE_TYPES = frozenset({"TIMESTAMP", "TIMESTAMP_S", "TIMESTAMP_MS", "TIMESTAMP_NS"})
TIMESTAMP_WITH_TIME_ZONE = "TIMESTAMP WITH TIME ZONE"
_DECIMAL = re.compile(r"DECIMAL\(\d+,\s*\d+\)")


def _integer(stored_type):
    return stored_type in INTEGER_TYPES


def _number(stored_type):
    return stored_type in INTEGER_TYPES or stored_type in ("FLOAT", "DOUBLE") or bool(_DECIMAL.fullmatch(stored_type))


def _date(stored_type):
    return (
        stored_type == "DATE"
        or stored_type in TIMESTAMP_WITHOUT_TIME_ZONE_TYPES
        or stored_type == TIMESTAMP_WITH_TIME_ZONE
    )


def _timestamp_without_time_zone(stored_type):
    return stored_type in TIMESTAMP_WITHOUT_TIME_ZONE_TYPES


def _timestamp(stored_type):
    # A timestamp stored without a time zone is read as UTC, as the freshness
    # template already does. The Parquet flag that marks a column as UTC is
    # only the writer's claim, so requiring it proved nothing about the values.
    return stored_type == TIMESTAMP_WITH_TIME_ZONE or stored_type in TIMESTAMP_WITHOUT_TIME_ZONE_TYPES


# Contract logical type (lower case) -> whether a DuckDB stored type satisfies it.
# Types not listed keep the CLI's own one-to-one mapping.
COMPATIBLE_STORED_TYPES = {
    "integer": _integer,
    "int": _integer,
    "bigint": _integer,
    "long": _integer,
    "number": _number,
    "numeric": _number,
    "decimal": _number,
    "date": _date,
    "timestamp": _timestamp,
    "timestamp_tz": _timestamp,
    "timestamp_ntz": _timestamp_without_time_zone,
}


def accepts_stored_type(logical_type, stored_type):
    accepts = COMPATIBLE_STORED_TYPES.get(str(logical_type or "").strip().lower())
    return accepts is not None and accepts(str(stored_type or "").strip().upper())


def _schema_objects(contract):
    schema = contract.get("schema")
    if isinstance(schema, dict):
        return [schema]
    if isinstance(schema, list):
        return [item for item in schema if isinstance(item, dict)]
    return []


def _model_name(schema_object):
    # The CLI names a model after the object's physicalName, else its name.
    return schema_object.get("physicalName") or schema_object.get("name")


def _parquet_location(contract):
    servers = contract.get("servers")
    server = servers[0] if isinstance(servers, list) and servers and isinstance(servers[0], dict) else None
    if server is None or str(server.get("format") or "").lower() != "parquet":
        return None, None
    if server.get("type") == "s3":
        return server, server.get("location")
    if server.get("type") == "local":
        return server, server.get("path")
    return None, None


def read_stored_column_types(contract):
    """Return {model: {column: DuckDB type}} for the contract's Parquet file, read like the CLI reads it.

    Answers {} when the file cannot be read; the CLI run that follows reports that itself.
    """
    server, location = _parquet_location(contract)
    if not location:
        return {}

    try:
        import duckdb

        connection = duckdb.connect(database=":memory:")
        try:
            if server.get("type") == "s3":
                # The CLI's own S3 setup, so this read uses the same endpoint and credentials as the run.
                from datacontract.engines.soda.connections.duckdb_connection import setup_s3_connection
                from datacontract.model.data_contract_specification import Server

                setup_s3_connection(connection, Server(endpointUrl=server.get("endpointUrl")))

            stored = {}
            for schema_object in _schema_objects(contract):
                model = _model_name(schema_object)
                if not model or model in stored:
                    continue
                path = location.replace("{model}", str(model))
                relation = connection.read_parquet(path, hive_partitioning=True)
                stored[model] = {
                    name: str(column_type) for name, column_type in zip(relation.columns, relation.types, strict=True)
                }
            return stored
        finally:
            connection.close()
    except Exception:
        logger.warning("Could not read the stored column types of %s", location, exc_info=True)
        return {}


def with_stored_physical_types(contract, stored_types):
    """Return a copy of the contract whose properties name their stored type where their logical type allows it."""
    updated = copy.deepcopy(contract)
    for schema_object in _schema_objects(updated):
        columns = stored_types.get(_model_name(schema_object)) or {}
        properties = schema_object.get("properties")
        if not isinstance(properties, list):
            continue
        for prop in properties:
            if not isinstance(prop, dict) or prop.get("physicalType"):
                continue
            stored_type = columns.get(prop.get("name"))
            if stored_type and accepts_stored_type(prop.get("logicalType"), stored_type):
                prop["physicalType"] = stored_type
    return updated

"""DataHub data contracts and assertions for SpeedyMesh logical datasets.

One DataHub contract belongs to one output port. The entity carries only the
contract metadata allowlist and links to assertion entities; validation
diagnostics, validation logs and ODCS servers never enter an aspect body.
"""

import re
from typing import Dict, Iterable, List, Optional, Tuple, Union
from uuid import UUID

from data_contract.models import DataContract
from data_contract.visibility import contract_owner_id, product_owner_id, same_owner
from data_lineage.datahub_client import DataHubUnavailable
from data_product.models import DataProduct, ValidationResult

from .datasets import port_names, schema_metadata
from .gms import EMITTER_MARKER_KEY, EMITTER_MARKER_VALUE, GmsWriter, with_marker

_SCHEDULE_PRESETS = {
    "@hourly": "0 * * * *",
    "@daily": "0 0 * * *",
    "@weekly": "0 0 * * 0",
    "@monthly": "0 0 1 * *",
    "@yearly": "0 0 1 1 *",
    "@annually": "0 0 1 1 *",
}


class MalformedContractListing(DataHubUnavailable):
    """An OpenAPI contract or assertion listing cannot be used safely."""


def data_contract_urn(contract_id: Union[str, UUID], port_name: str) -> str:
    return f"urn:li:dataContract:{contract_id}-{port_name}"


def assertion_urn(contract_id: Union[str, UUID], port_name: str, kind: str) -> str:
    return f"urn:li:assertion:{contract_id}-{port_name}-{kind}"


def contract_urns_for_product(product: DataProduct, contract_id: Optional[str] = None) -> List[str]:
    """Contract urns named by a product, whether or not the contract row still exists."""
    found = []
    for port, name in zip(product.output_ports or [], port_names(product.output_ports), strict=True):
        bound_id = str((port or {}).get("dataContractId") or "").strip()
        if bound_id and (contract_id is None or bound_id == str(contract_id)):
            found.append(data_contract_urn(bound_id, name))
    return found


def expected_contract_and_assertion_urns(products: Iterable[DataProduct]) -> Tuple[set, set]:
    """Contract and assertion entities backed by the current rows."""
    contracts = {str(contract.id): contract for contract in DataContract.objects.all()}
    expected_contracts = set()
    expected_assertions = set()
    for product in products:
        owner = product_owner_id(product)
        for port, name in zip(product.output_ports or [], port_names(product.output_ports), strict=True):
            contract_id = str((port or {}).get("dataContractId") or "").strip()
            contract = contracts.get(contract_id)
            # Another owner's contract is not emitted on the product (logical_dataset_entries); retire a stale one.
            if contract is None or not same_owner(contract_owner_id(contract), owner):
                continue
            expected_contracts.add(data_contract_urn(contract_id, name))
            expected_assertions.add(assertion_urn(contract_id, name, "schema"))
            if _cron(product):
                expected_assertions.add(assertion_urn(contract_id, name, "freshness"))
            latest = _latest_validation(contract, product)
            for index, _ in enumerate((latest.checks if latest else []) or []):
                expected_assertions.add(assertion_urn(contract_id, name, f"quality-{index}"))
    return expected_contracts, expected_assertions


def _aspect_value(entity: dict, aspect: str, entity_type: str) -> Optional[dict]:
    enveloped = entity.get(aspect)
    if enveloped is None:
        return None
    if not isinstance(enveloped, dict) or not isinstance(enveloped.get("value"), dict):
        raise MalformedContractListing(f"GMS answered the {entity_type} listing with an invalid aspect")
    return enveloped["value"]


def _marked_entities(
    writer: GmsWriter,
    entity_type: str,
    urn_prefix: str,
    marker_aspect: str,
    aspects: List[str],
) -> Dict[str, Dict[str, dict]]:
    """Backend-marked entities and requested aspects from a bounded OpenAPI v3 scroll."""
    found = {}
    scroll_id = None
    cursors = set()
    while True:
        payload = writer.list_entities_page(
            entity_type,
            aspects=aspects,
            count=500,
            scroll_id=scroll_id,
        )
        entities = payload.get("entities")
        if not isinstance(entities, list):
            raise MalformedContractListing(f"GMS answered the {entity_type} listing with an invalid page")
        for entity in entities:
            if not isinstance(entity, dict):
                raise MalformedContractListing(f"GMS answered the {entity_type} listing with an invalid entity")
            urn = entity.get("urn")
            if not isinstance(urn, str) or not urn.startswith(urn_prefix):
                raise MalformedContractListing(f"GMS answered the {entity_type} listing with an invalid urn")
            marker_value = _aspect_value(entity, marker_aspect, entity_type)
            if marker_value is None:
                continue
            marker = marker_value.get("customProperties")
            if marker is None:
                continue
            if not isinstance(marker, dict):
                raise MalformedContractListing(f"GMS answered the {entity_type} listing with invalid custom properties")
            if marker.get(EMITTER_MARKER_KEY) != EMITTER_MARKER_VALUE:
                continue
            values = {marker_aspect: marker_value}
            for aspect in aspects:
                if aspect == marker_aspect:
                    continue
                value = _aspect_value(entity, aspect, entity_type)
                if value is not None:
                    values[aspect] = value
            found[urn] = values
        scroll_id = payload.get("scrollId")
        if scroll_id is not None and not isinstance(scroll_id, str):
            raise MalformedContractListing(f"GMS answered the {entity_type} listing with an invalid cursor")
        if not scroll_id:
            return found
        if scroll_id in cursors:
            raise MalformedContractListing(f"GMS repeated a {entity_type} listing cursor")
        cursors.add(scroll_id)


def marked_data_contracts(writer: GmsWriter) -> Dict[str, dict]:
    """Backend-marked contracts and their properties from the OpenAPI v3 listing."""
    entities = _marked_entities(
        writer,
        "dataContract",
        "urn:li:dataContract:",
        "dataContractStatus",
        ["dataContractStatus", "dataContractProperties"],
    )
    contracts = {}
    for urn, aspects in entities.items():
        properties = aspects.get("dataContractProperties")
        if properties is None or not isinstance(properties.get("entity"), str) or not properties["entity"]:
            raise MalformedContractListing("GMS answered the dataContract listing with invalid properties")
        contracts[urn] = properties
    return contracts


def _assertion_dataset(info: dict) -> str:
    schema = info.get("schemaAssertion") or {}
    freshness = info.get("freshnessAssertion") or {}
    quality = info.get("datasetAssertion") or {}
    if not all(isinstance(assertion, dict) for assertion in (schema, freshness, quality)):
        raise MalformedContractListing("GMS answered the assertion listing with invalid assertionInfo")
    dataset = schema.get("entity") or freshness.get("entity") or quality.get("dataset")
    if not isinstance(dataset, str) or not dataset:
        raise MalformedContractListing("GMS answered the assertion listing with invalid assertionInfo")
    return dataset


def marked_assertions(writer: GmsWriter) -> Dict[str, dict]:
    """Backend-marked assertions and their info from the OpenAPI v3 listing."""
    assertions = {
        urn: aspects["assertionInfo"]
        for urn, aspects in _marked_entities(
            writer,
            "assertion",
            "urn:li:assertion:",
            "assertionInfo",
            ["assertionInfo"],
        ).items()
    }
    for info in assertions.values():
        _assertion_dataset(info)
    return assertions


def retire_contract_entities_for_datasets(writer: GmsWriter, dataset_urns: Iterable[str]) -> None:
    """Retire every backend-marked contract and assertion attached to the datasets."""
    datasets = set(dataset_urns)
    if not datasets:
        return
    assertions = [urn for urn, info in marked_assertions(writer).items() if _assertion_dataset(info) in datasets]
    contracts = [urn for urn, properties in marked_data_contracts(writer).items() if properties["entity"] in datasets]
    for urn in sorted(assertions):
        writer.soft_delete("assertion", urn)
    for urn in sorted(contracts):
        writer.soft_delete("dataContract", urn)


def _belongs_to_contract(assertion: str, contract: str) -> bool:
    if not contract.startswith("urn:li:dataContract:"):
        return False
    prefix = contract.replace("urn:li:dataContract:", "urn:li:assertion:", 1) + "-"
    if not assertion.startswith(prefix):
        return False
    kind = assertion[len(prefix) :]
    return kind in {"schema", "freshness"} or re.fullmatch(r"quality-\d+", kind) is not None


def retire_contract_urns(writer: GmsWriter, contract_urns: Iterable[str]) -> None:
    """Retire named backend contracts and every marked assertion emitted for them."""
    contracts = set(contract_urns)
    if not contracts:
        return
    assertions = {
        assertion
        for assertion in marked_assertions(writer)
        if any(_belongs_to_contract(assertion, contract) for contract in contracts)
    }
    for urn in sorted(assertions):
        writer.soft_delete("assertion", urn)
    for urn in sorted(contracts):
        writer.soft_delete("dataContract", urn)


def _description_value(contract: DataContract, key: str) -> str:
    if not isinstance(contract.description, dict):
        return ""
    return str(contract.description.get(key) or "")


def _cron(product: DataProduct) -> Optional[str]:
    if not str(product.data_pipeline or "").strip():
        return None
    schedule = str((product.metadata or {}).get("schedule_interval") or "").strip()
    if not schedule or schedule == "@once":
        return None
    if schedule in _SCHEDULE_PRESETS:
        return _SCHEDULE_PRESETS[schedule]
    return schedule if len(schedule.split()) == 5 else None


def _latest_validation(contract: DataContract, product: DataProduct) -> Optional[ValidationResult]:
    return (
        ValidationResult.objects.filter(data_contract=contract, data_product=product)
        .order_by("-timestamp_end", "-id")
        .first()
    )


def _quality_assertions(
    contract: DataContract, product: DataProduct, port_name: str, dataset_urn: str
) -> Tuple[List[Tuple[str, Dict[str, dict]]], Optional[ValidationResult]]:
    latest = _latest_validation(contract, product)
    assertions = []
    for index, check in enumerate((latest.checks if latest else []) or []):
        name = str((check or {}).get("name") or "")
        result = str((check or {}).get("result") or "")
        urn = assertion_urn(contract.id, port_name, f"quality-{index}")
        info = {
            "type": "DATASET",
            "datasetAssertion": {
                "dataset": dataset_urn,
                "scope": "UNKNOWN",
                "operator": "_NATIVE_",
                "nativeType": name,
                "nativeParameters": {"result": result},
            },
            "source": {"type": "EXTERNAL"},
            "customProperties": with_marker(),
        }
        assertions.append((urn, {"assertionInfo": info, "status": {"removed": False}}))
    return assertions, latest


def _run_event(validation: ValidationResult, assertion: str, dataset_urn: str, result: str) -> dict:
    outcome = "SUCCESS" if str(result).lower() in {"passed", "success", "succeeded"} else "FAILURE"
    return {
        "timestampMillis": int(validation.timestamp_end.timestamp() * 1000),
        "runId": str(validation.id),
        "assertionUrn": assertion,
        "asserteeUrn": dataset_urn,
        "status": "COMPLETE",
        "result": {"type": outcome},
        "runtimeContext": {
            "timestampStart": validation.timestamp_start.isoformat(),
            "timestampEnd": validation.timestamp_end.isoformat(),
        },
        "messageId": f"{validation.id}:{assertion}",
    }


def emit_data_contract(
    writer: GmsWriter,
    product: DataProduct,
    contract: DataContract,
    port_name: str,
    dataset_urn: str,
) -> str:
    """Emit one port contract, its assertions and the latest validation run."""
    schema_urn = assertion_urn(contract.id, port_name, "schema")
    writer.upsert_aspects(
        "assertion",
        schema_urn,
        {
            "assertionInfo": {
                "type": "DATA_SCHEMA",
                "schemaAssertion": {"entity": dataset_urn, "schema": schema_metadata(contract)},
                "source": {"type": "EXTERNAL"},
                "customProperties": with_marker(),
            },
            "status": {"removed": False},
        },
    )

    freshness = []
    schedule = _cron(product)
    if schedule:
        freshness_urn = assertion_urn(contract.id, port_name, "freshness")
        writer.upsert_aspects(
            "assertion",
            freshness_urn,
            {
                "assertionInfo": {
                    "type": "FRESHNESS",
                    "freshnessAssertion": {
                        "type": "DATASET_CHANGE",
                        "entity": dataset_urn,
                        "schedule": {
                            "type": "CRON",
                            "cron": {"cron": schedule, "timezone": "UTC"},
                        },
                    },
                    "source": {"type": "EXTERNAL"},
                    "customProperties": with_marker(),
                },
                "status": {"removed": False},
            },
        )
        freshness = [{"assertion": freshness_urn}]

    quality, latest = _quality_assertions(contract, product, port_name, dataset_urn)
    for urn, aspects in quality:
        writer.upsert_aspects("assertion", urn, aspects)

    urn = data_contract_urn(contract.id, port_name)
    writer.upsert_aspects(
        "dataContract",
        urn,
        {
            "dataContractProperties": {
                "entity": dataset_urn,
                "schema": [{"assertion": schema_urn}],
                "freshness": freshness,
                "dataQuality": [{"assertion": assertion} for assertion, _ in quality],
            },
            "dataContractStatus": {
                "state": "ACTIVE" if contract.status == "active" else "PENDING",
                "customProperties": with_marker(
                    {
                        "version": str(contract.version),
                        "status": str(contract.status),
                        "limitations": _description_value(contract, "limitations"),
                        "usage": _description_value(contract, "usage"),
                    }
                ),
            },
            "status": {"removed": False},
        },
    )

    if latest:
        writer.upsert_aspects(
            "assertion",
            schema_urn,
            {"assertionRunEvent": _run_event(latest, schema_urn, dataset_urn, latest.result)},
        )
        for (quality_urn, _), check in zip(quality, latest.checks or [], strict=True):
            writer.upsert_aspects(
                "assertion",
                quality_urn,
                {"assertionRunEvent": _run_event(latest, quality_urn, dataset_urn, (check or {}).get("result"))},
            )
    return urn

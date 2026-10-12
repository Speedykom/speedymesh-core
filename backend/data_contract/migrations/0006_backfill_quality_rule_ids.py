import copy
import json
import uuid

from django.db import migrations

RULE_ID_PROPERTY = "speedymesh.ruleId"


def _path_segment(value, fallback):
    segment = str(value).strip() if value is not None else fallback
    return segment.replace("~", "~0").replace("/", "~1")


def _properties(properties, object_path):
    if not isinstance(properties, list):
        return
    for index, prop in enumerate(properties):
        if not isinstance(prop, dict):
            continue
        property_path = f"{object_path}/properties/{_path_segment(prop.get('name'), str(index))}"
        quality = prop.get("quality")
        if isinstance(quality, list):
            for rule in quality:
                if isinstance(rule, dict):
                    yield property_path, rule
        yield from _properties(prop.get("properties"), property_path)
        items = prop.get("items")
        if isinstance(items, dict):
            yield from _properties(items.get("properties"), f"{property_path}/items")


def _rules(schema):
    if isinstance(schema, dict):
        schema_objects = [schema]
    elif isinstance(schema, list):
        schema_objects = [item for item in schema if isinstance(item, dict)]
    else:
        schema_objects = []

    for index, schema_object in enumerate(schema_objects):
        object_path = f"schema/{_path_segment(schema_object.get('name'), str(index))}"
        quality = schema_object.get("quality")
        if isinstance(quality, list):
            for rule in quality:
                if isinstance(rule, dict):
                    yield object_path, rule
        yield from _properties(schema_object.get("properties"), object_path)


def _custom_property(rule, name):
    custom_properties = rule.get("customProperties")
    if isinstance(custom_properties, dict):
        return custom_properties.get(name)
    if isinstance(custom_properties, list):
        for item in custom_properties:
            if isinstance(item, dict) and item.get("property") == name:
                return item.get("value")
    return None


def _set_custom_property(rule, name, value):
    custom_properties = rule.get("customProperties")
    if isinstance(custom_properties, dict):
        custom_properties[name] = value
        return
    if not isinstance(custom_properties, list):
        custom_properties = []
        rule["customProperties"] = custom_properties
    for item in custom_properties:
        if isinstance(item, dict) and item.get("property") == name:
            item["value"] = value
            return
    custom_properties.append({"property": name, "value": value})


def _remove_custom_property(rule, name):
    custom_properties = rule.get("customProperties")
    if isinstance(custom_properties, dict):
        custom_properties.pop(name, None)
        if not custom_properties:
            rule.pop("customProperties", None)
        return
    if isinstance(custom_properties, list):
        remaining = [
            item for item in custom_properties if not (isinstance(item, dict) and item.get("property") == name)
        ]
        if remaining:
            rule["customProperties"] = remaining
        else:
            rule.pop("customProperties", None)


def _normalized_rule(rule):
    normalized = copy.deepcopy(rule)
    _remove_custom_property(normalized, RULE_ID_PROPERTY)
    custom_properties = normalized.get("customProperties")
    if isinstance(custom_properties, list):
        normalized["customProperties"] = sorted(
            custom_properties,
            key=lambda item: json.dumps(item, sort_keys=True, separators=(",", ":"), ensure_ascii=False),
        )
    return json.dumps(normalized, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def _deterministic_rule_id(contract_id, scope_path, rule, occurrence_index=0):
    identity = f"{scope_path}\n{_normalized_rule(rule)}"
    if occurrence_index:
        identity = f"{identity}\noccurrence:{occurrence_index}"
    return str(uuid.uuid5(uuid.UUID(str(contract_id)), identity))


def _canonical_uuid(value):
    try:
        return str(uuid.UUID(str(value)))
    except (TypeError, ValueError, AttributeError):
        return None


def _assign_rule_ids(schema, contract_id):
    updated = copy.deepcopy(schema)
    occurrences = {}
    for scope_path, rule in _rules(updated):
        identity = (scope_path, _normalized_rule(rule))
        occurrence_index = occurrences.get(identity, 0)
        occurrences[identity] = occurrence_index + 1
        rule_id = _canonical_uuid(_custom_property(rule, RULE_ID_PROPERTY))
        if rule_id is None:
            rule_id = _deterministic_rule_id(contract_id, scope_path, rule, occurrence_index)
        _set_custom_property(rule, RULE_ID_PROPERTY, rule_id)
    return updated


def _remove_rule_ids(schema, contract_id):
    updated = copy.deepcopy(schema)
    occurrences = {}
    for scope_path, rule in _rules(updated):
        identity = (scope_path, _normalized_rule(rule))
        occurrence_index = occurrences.get(identity, 0)
        occurrences[identity] = occurrence_index + 1
        current_id = _canonical_uuid(_custom_property(rule, RULE_ID_PROPERTY))
        expected_id = _deterministic_rule_id(contract_id, scope_path, rule, occurrence_index)
        if current_id == expected_id:
            _remove_custom_property(rule, RULE_ID_PROPERTY)
    return updated


def backfill_quality_rule_ids(apps, schema_editor):
    DataContract = apps.get_model("data_contract", "DataContract")
    for contract in DataContract.objects.all().only("id", "schema").iterator():
        schema = _assign_rule_ids(contract.schema, contract.id)
        if schema != contract.schema:
            DataContract.objects.filter(pk=contract.pk).update(schema=schema)


def remove_backfilled_quality_rule_ids(apps, schema_editor):
    DataContract = apps.get_model("data_contract", "DataContract")
    for contract in DataContract.objects.all().only("id", "schema").iterator():
        schema = _remove_rule_ids(contract.schema, contract.id)
        if schema != contract.schema:
            DataContract.objects.filter(pk=contract.pk).update(schema=schema)


class Migration(migrations.Migration):
    dependencies = [
        ("data_contract", "0005_datacontract_custom_properties"),
    ]

    operations = [
        migrations.RunPython(backfill_quality_rule_ids, remove_backfilled_quality_rule_ids),
    ]

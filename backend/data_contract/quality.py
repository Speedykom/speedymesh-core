import copy
import json
import uuid
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from enum import Enum

RULE_ID_PROPERTY = "speedymesh.ruleId"
TEMPLATE_PROPERTY = "speedymesh.template"
PORTAL_DIMENSION_PROPERTY = "speedymesh.dimension"

PORTAL_DIMENSIONS = (
    "schema",
    "completeness",
    "uniqueness",
    "validity",
    "freshness",
    "volume",
)

PORTAL_TO_ODCS_DIMENSION = {
    "schema": "schema",
    "completeness": "completeness",
    "uniqueness": "uniqueness",
    "validity": "conformity",
    "freshness": "timeliness",
    "volume": "coverage",
}
ODCS_TO_PORTAL_DIMENSION = {value: key for key, value in PORTAL_TO_ODCS_DIMENSION.items()}

RESULT_STATUSES = ("passed", "failed", "warning", "error", "skipped", "unknown")
STATUS_PRIORITY = ("error", "failed", "warning", "passed", "skipped", "unknown")
# The checks that really ran, and so count towards the compliance score. An
# error (the tool could not run the check), a skipped or an unknown check is
# left out, so a platform problem never shows as a low score (RFC 0007).
SCORED_STATUSES = ("passed", "failed", "warning")

CHECK_TYPE_DIMENSIONS = {
    "schema": "schema",
    "field_is_present": "schema",
    "field_type": "schema",
    "field_required": "schema",
    "field_unique": "schema",
    "field_min_length": "schema",
    "field_max_length": "schema",
    "field_minimum": "schema",
    "field_maximum": "schema",
    "field_not_equal": "schema",
    "field_regex": "schema",
    "field_enum": "schema",
}

_MISSING = object()


class QualityRuleValidationError(ValueError):
    pass


@dataclass(frozen=True)
class RuleLocation:
    scope_path: str
    scope: str
    model: str | None
    field: str | None
    quality_index: int
    rule: dict


def _path_segment(value, fallback):
    segment = str(value).strip() if value is not None else fallback
    return segment.replace("~", "~0").replace("/", "~1")


def _schema_objects(schema):
    if isinstance(schema, dict):
        return [schema]
    if isinstance(schema, list):
        return [item for item in schema if isinstance(item, dict)]
    return []


def _walk_properties(properties, object_path, model, parent_field=None):
    if not isinstance(properties, list):
        return

    for index, prop in enumerate(properties):
        if not isinstance(prop, dict):
            continue
        property_name = str(prop.get("name") or index)
        field = f"{parent_field}.{property_name}" if parent_field else property_name
        property_path = f"{object_path}/properties/{_path_segment(prop.get('name'), str(index))}"
        quality = prop.get("quality")
        if isinstance(quality, list):
            for quality_index, rule in enumerate(quality):
                if isinstance(rule, dict):
                    yield RuleLocation(property_path, "field", model, field, quality_index, rule)

        yield from _walk_properties(prop.get("properties"), property_path, model, field)
        items = prop.get("items")
        if isinstance(items, dict):
            yield from _walk_properties(items.get("properties"), f"{property_path}/items", model, field)


def iter_quality_rules(schema):
    for index, schema_object in enumerate(_schema_objects(schema)):
        model = str(schema_object.get("name") or index)
        object_path = f"schema/{_path_segment(schema_object.get('name'), str(index))}"
        quality = schema_object.get("quality")
        if isinstance(quality, list):
            for quality_index, rule in enumerate(quality):
                if isinstance(rule, dict):
                    yield RuleLocation(object_path, "model", model, None, quality_index, rule)
        yield from _walk_properties(schema_object.get("properties"), object_path, model)


def get_custom_property(rule, name, default=None):
    custom_properties = rule.get("customProperties") if isinstance(rule, dict) else None
    if isinstance(custom_properties, dict):
        return custom_properties.get(name, default)
    if isinstance(custom_properties, list):
        for item in custom_properties:
            if isinstance(item, dict) and item.get("property") == name:
                return item.get("value", default)
    return default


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


def _normalized_custom_properties(value):
    if not isinstance(value, list):
        return value
    return sorted(
        value,
        key=lambda item: json.dumps(item, sort_keys=True, separators=(",", ":"), ensure_ascii=False),
    )


def normalized_rule(rule):
    normalized = copy.deepcopy(rule)
    _remove_custom_property(normalized, RULE_ID_PROPERTY)
    if "customProperties" in normalized:
        normalized["customProperties"] = _normalized_custom_properties(normalized["customProperties"])
    return json.dumps(normalized, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def deterministic_rule_id(contract_id, scope_path, rule, occurrence_index=0):
    namespace = uuid.UUID(str(contract_id))
    identity = f"{scope_path}\n{normalized_rule(rule)}"
    if occurrence_index:
        identity = f"{identity}\noccurrence:{occurrence_index}"
    return str(uuid.uuid5(namespace, identity))


def _canonical_uuid(value):
    try:
        return str(uuid.UUID(str(value)))
    except (TypeError, ValueError, AttributeError):
        return None


def _rule_identity(location):
    name = location.rule.get("name")
    if name is not None and str(name).strip():
        return location.scope_path, str(name).strip()
    return location.scope_path, normalized_rule(location.rule)


def _indexed_quality_rules(schema):
    deterministic_occurrences = {}
    identity_occurrences = {}
    for location in iter_quality_rules(schema):
        deterministic_identity = (location.scope_path, normalized_rule(location.rule))
        deterministic_index = deterministic_occurrences.get(deterministic_identity, 0)
        deterministic_occurrences[deterministic_identity] = deterministic_index + 1

        identity = _rule_identity(location)
        identity_index = identity_occurrences.get(identity, 0)
        identity_occurrences[identity] = identity_index + 1
        yield location, deterministic_index, (identity, identity_index)


def _rule_description(location):
    name = location.rule.get("name")
    if name is not None and str(name).strip():
        return f"quality rule '{str(name).strip()}' at {location.scope_path}"
    return f"unnamed quality rule at {location.scope_path}"


def _managed_metadata(rule):
    return {name: get_custom_property(rule, name, _MISSING) for name in (TEMPLATE_PROPERTY, PORTAL_DIMENSION_PROPERTY)}


def assign_rule_ids(schema, contract_id, existing_schema=None, deterministic_missing=False):
    """Return a copy of schema with stable IDs on every quality rule.

    A supplied ID that belongs to a stored rule identifies that rule even when
    its scope or name changes. Rules without IDs fall back to matching by scope
    and name, except when that stored rule was already claimed by an ID. A
    legacy existing rule receives the same UUIDv5 used by the data migration.
    New rules normally receive UUIDv4 IDs; migrations request UUIDv5 for every
    missing ID by passing ``deterministic_missing=True``.
    """

    updated_schema = copy.deepcopy(schema)
    existing_locations = {
        identity: (location, occurrence_index)
        for location, occurrence_index, identity in _indexed_quality_rules(existing_schema)
    }
    updated_locations = list(_indexed_quality_rules(updated_schema))
    existing_id_owners = {}
    for identity, existing_record in existing_locations.items():
        location, _occurrence_index = existing_record
        rule_id = _canonical_uuid(get_custom_property(location.rule, RULE_ID_PROPERTY))
        if rule_id is not None:
            existing_id_owners.setdefault(rule_id, []).append((identity, existing_record))

    supplied_ids = {}
    existing_matches_by_id = {}
    claimed_existing_identities = set()
    # Reserve stored rules claimed by ID before applying name-based fallback,
    # so payload order cannot change which rule keeps an existing ID.
    for location, _occurrence_index, identity in updated_locations:
        supplied_id = get_custom_property(location.rule, RULE_ID_PROPERTY, _MISSING)
        if supplied_id is _MISSING:
            continue

        canonical_id = _canonical_uuid(supplied_id)
        if canonical_id is None:
            raise QualityRuleValidationError(f"{_rule_description(location).capitalize()} has an invalid rule ID.")
        supplied_ids[identity] = canonical_id

        existing_owners = existing_id_owners.get(canonical_id, [])
        if existing_owners:
            existing_identity, existing_record = existing_owners[0]
            existing_matches_by_id[identity] = existing_record
            claimed_existing_identities.add(existing_identity)

    assigned_id_owners = {}

    for location, occurrence_index, identity in updated_locations:
        supplied_id = supplied_ids.get(identity, _MISSING)
        if supplied_id is not _MISSING:
            existing_record = existing_matches_by_id.get(identity)
        elif identity not in claimed_existing_identities:
            existing_record = existing_locations.get(identity)
        else:
            existing_record = None

        if existing_record is not None:
            existing, existing_occurrence_index = existing_record
            existing_id = _canonical_uuid(get_custom_property(existing.rule, RULE_ID_PROPERTY))
            if existing_id is None:
                existing_id = deterministic_rule_id(
                    contract_id,
                    existing.scope_path,
                    existing.rule,
                    existing_occurrence_index,
                )
            canonical_id = supplied_id if supplied_id is not _MISSING else existing_id

            for property_name, value in _managed_metadata(existing.rule).items():
                if value is not _MISSING and get_custom_property(location.rule, property_name, _MISSING) is _MISSING:
                    _set_custom_property(location.rule, property_name, copy.deepcopy(value))
            if "dimension" in existing.rule and "dimension" not in location.rule:
                location.rule["dimension"] = copy.deepcopy(existing.rule["dimension"])
        else:
            if supplied_id is not _MISSING:
                canonical_id = supplied_id
            elif deterministic_missing:
                canonical_id = deterministic_rule_id(
                    contract_id,
                    location.scope_path,
                    location.rule,
                    occurrence_index,
                )
            else:
                canonical_id = str(uuid.uuid4())

        previous_owner = assigned_id_owners.get(canonical_id)
        if previous_owner is not None:
            previous_identity, previous_location = previous_owner
            existing_owners = existing_id_owners.get(canonical_id, [])
            if existing_owners:
                existing_identity, (existing_owner, _existing_occurrence_index) = existing_owners[0]
                if identity == existing_identity and previous_identity != existing_identity:
                    claimant = previous_location
                else:
                    claimant = location
                raise QualityRuleValidationError(
                    f"{_rule_description(claimant).capitalize()} cannot reuse rule ID '{canonical_id}' "
                    f"from {_rule_description(existing_owner)}."
                )
            raise QualityRuleValidationError(
                f"Quality rule IDs must be unique within a data contract: '{canonical_id}' is used by "
                f"{_rule_description(previous_location)} and {_rule_description(location)}."
            )
        assigned_id_owners[canonical_id] = (identity, location)
        _set_custom_property(location.rule, RULE_ID_PROPERTY, canonical_id)

    return updated_schema


def remove_deterministic_rule_ids(schema, contract_id):
    """Remove only IDs that match the UUIDv5 produced by the backfill."""

    updated_schema = copy.deepcopy(schema)
    for location, occurrence_index, _identity in _indexed_quality_rules(updated_schema):
        current_id = _canonical_uuid(get_custom_property(location.rule, RULE_ID_PROPERTY))
        expected_id = deterministic_rule_id(contract_id, location.scope_path, location.rule, occurrence_index)
        if current_id == expected_id:
            _remove_custom_property(location.rule, RULE_ID_PROPERTY)
    return updated_schema


def validate_unique_rule_names(schema):
    names_by_scope = {}
    duplicates = set()
    for location in iter_quality_rules(schema):
        name = location.rule.get("name")
        if name is None or not str(name).strip():
            continue
        normalized_name = str(name).strip()
        scope_names = names_by_scope.setdefault(location.scope_path, set())
        if normalized_name in scope_names:
            duplicates.add((location.scope_path, normalized_name))
        scope_names.add(normalized_name)

    if duplicates:
        rendered = ", ".join(f"'{name}' at {scope}" for scope, name in sorted(duplicates))
        raise QualityRuleValidationError(f"Quality rule names must be unique within a scope: {rendered}.")


def portal_dimension_for_rule(rule):
    portal_dimension = get_custom_property(rule, PORTAL_DIMENSION_PROPERTY)
    if portal_dimension is not None:
        normalized = str(portal_dimension).strip().lower()
        if normalized in PORTAL_DIMENSIONS:
            return normalized

    odcs_dimension = rule.get("dimension") if isinstance(rule, dict) else None
    if odcs_dimension is None:
        return None
    normalized = str(odcs_dimension).strip().lower()
    if normalized in PORTAL_DIMENSIONS:
        return normalized
    return ODCS_TO_PORTAL_DIMENSION.get(normalized)


def _has_cli_threshold(rule):
    for property_name in (
        "mustBe",
        "mustNotBe",
        "mustBeGreaterThan",
        "mustBeGreaterOrEqualTo",
        "mustBeLessThan",
        "mustBeLessOrEqualTo",
    ):
        if rule.get(property_name) is not None:
            return True

    for property_name in ("mustBeBetween", "mustNotBeBetween"):
        value = rule.get(property_name)
        if value is None:
            continue
        try:
            return len(value) == 2
        except TypeError:
            return False
    return False


def _cli_skips_quality_rule(rule):
    # datacontract-cli 0.10.35 advances its per-list counter at the end of
    # each loop pass, so only its early continues for sql rules (no query, no
    # valid threshold) do not consume an index. Every other rule type, metric
    # rules included, consumes one.
    if rule.get("type") == "sql":
        query = rule.get("query")
        return query is None or query == "" or not _has_cli_threshold(rule)
    return False


def _cli_sql_check_name(rule):
    description = rule.get("description")
    return description if description is not None else "Quality Check"


def build_rule_index(schema):
    index = {}
    cli_indices = {}
    for location in iter_quality_rules(schema):
        cli_index = cli_indices.get(location.scope_path, 0)
        metadata = {
            "ruleId": _canonical_uuid(get_custom_property(location.rule, RULE_ID_PROPERTY)),
            "dimension": portal_dimension_for_rule(location.rule),
            "template": get_custom_property(location.rule, TEMPLATE_PROPERTY),
            "scope": location.scope,
            "field": location.field,
            "checkName": _cli_sql_check_name(location.rule),
        }
        skipped_by_cli = _cli_skips_quality_rule(location.rule)
        if location.rule.get("type") == "sql" and not skipped_by_cli:
            if location.scope == "field":
                cli_key = f"{location.model}__{location.field}__quality_sql_{cli_index}"
            else:
                cli_key = f"{location.model}__quality_sql_{cli_index}"
            index[("key", cli_key)] = metadata

        name = location.rule.get("name")
        if name is not None and str(name).strip():
            index[("name", location.model, location.field, str(name).strip())] = metadata

        if not skipped_by_cli:
            cli_indices[location.scope_path] = cli_index + 1
    return index


def _enum_value(value):
    return value.value if isinstance(value, Enum) else value


def _result_value(value):
    if isinstance(value, Enum):
        return value.value
    try:
        enum_value = value.value
    except (AttributeError, TypeError):
        return value
    return enum_value


def _object_value(value, name, default=None):
    if isinstance(value, dict):
        return value.get(name, default)
    attributes = getattr(value, "__dict__", {})
    if name in attributes:
        return attributes[name]
    try:
        return getattr(value, name)
    except (AttributeError, TypeError):
        return default


def _mapping(value):
    if isinstance(value, dict):
        return value
    for method_name in ("model_dump", "dict"):
        method = getattr(value, method_name, None)
        if callable(method):
            try:
                mapped = method()
            except TypeError:
                continue
            if isinstance(mapped, dict):
                return mapped
    return None


def _json_value(value):
    value = _enum_value(value)
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    if isinstance(value, dict):
        return {str(key): _json_value(item) for key, item in value.items()}
    if isinstance(value, (list, tuple, set)):
        return [_json_value(item) for item in value]
    mapped = _mapping(value)
    if mapped is not None:
        return _json_value(mapped)
    return str(value)


def _observed_value(check, diagnostics):
    candidates = (
        "observedValue",
        "observed_value",
        "actualValue",
        "actual_value",
        "actual",
        "metricValue",
        "metric_value",
        "value",
    )
    for name in candidates:
        value = _object_value(check, name, _MISSING)
        if value is not _MISSING and value is not None:
            return _json_value(value)

    mapped_diagnostics = _mapping(diagnostics)
    if mapped_diagnostics is not None:
        for name in candidates:
            if name in mapped_diagnostics and mapped_diagnostics[name] is not None:
                return _json_value(mapped_diagnostics[name])
    return _MISSING


def _find_rule(rule_index, check_key, model, field, name):
    if check_key is not None:
        by_key = rule_index.get(("key", str(check_key).strip()))
        if by_key is not None and name == by_key["checkName"]:
            return by_key

    if name is None:
        return None
    normalized_name = str(name).strip()
    exact = rule_index.get(("name", model, field, normalized_name))
    if exact is not None:
        return exact

    candidates = [
        metadata
        for index_key, metadata in rule_index.items()
        if len(index_key) == 4
        for key_kind, candidate_model, candidate_field, candidate_name in (index_key,)
        if key_kind == "name"
        if candidate_name == normalized_name
        and (model is None or candidate_model == model)
        and (field is None or candidate_field == field)
    ]
    return candidates[0] if len(candidates) == 1 else None


def dimension_for_check_type(check_type):
    normalized = str(check_type or "").strip().lower().replace("-", "_")
    if normalized.startswith("schema_") or normalized.endswith("_schema"):
        return "schema"
    return CHECK_TYPE_DIMENSIONS.get(normalized)


def _legacy_cli_check(check):
    return {
        "type": _json_value(_enum_value(_object_value(check, "type"))),
        "name": _json_value(_object_value(check, "name")),
        "result": _json_value(_result_value(_object_value(check, "result"))),
        "reason": _json_value(_object_value(check, "reason")),
        "details": {
            "model": _json_value(_object_value(check, "model")),
            "field": _json_value(_object_value(check, "field")),
            "diagnostics": _json_value(_object_value(check, "diagnostics")),
        },
    }


def _minimal_legacy_check(check):
    def safe_string(name, default):
        try:
            value = _object_value(check, name)
            if name == "result":
                value = _result_value(value)
            return default if value is None else str(value)
        except Exception:
            return default

    return {
        "name": safe_string("name", ""),
        "result": safe_string("result", "unknown"),
    }


def _enrich_cli_check(check, legacy_check, rule_index):
    check_type = legacy_check["type"]
    name = legacy_check["name"]
    model = legacy_check["details"]["model"]
    field = legacy_check["details"]["field"]
    diagnostics = _object_value(check, "diagnostics")
    check_key = _object_value(check, "key")
    metadata = _find_rule(rule_index, check_key, model, field, name)

    if metadata is None:
        scope = "field" if field else "model" if model else "contract"
        dimension = dimension_for_check_type(check_type)
        metadata = {
            "ruleId": None,
            "dimension": dimension,
            "template": "schema" if dimension == "schema" else None,
            "scope": scope,
            "field": field,
        }

    enriched_check = {
        **legacy_check,
        "ruleId": metadata["ruleId"],
        "dimension": metadata["dimension"],
        "template": metadata["template"],
        "scope": metadata["scope"],
        "field": metadata["field"] if metadata["field"] is not None else field,
    }
    observed_value = _observed_value(check, diagnostics)
    if observed_value is not _MISSING:
        enriched_check["observedValue"] = observed_value
    return enriched_check


def format_cli_checks(run_checks, schema):
    try:
        rule_index = build_rule_index(schema)
    except Exception:
        rule_index = None

    formatted = []
    for check in run_checks:
        legacy_check = None
        try:
            legacy_check = _legacy_cli_check(check)
            if rule_index is None:
                formatted.append(legacy_check)
            else:
                formatted.append(_enrich_cli_check(check, legacy_check, rule_index))
        except Exception:
            if legacy_check is not None:
                formatted.append(legacy_check)
            else:
                formatted.append(_minimal_legacy_check(check))
    return formatted


def empty_dimension_summary():
    return {
        dimension: {
            "status": "not_run",
            "counts": {"total": 0, **{status: 0 for status in RESULT_STATUSES}},
        }
        for dimension in PORTAL_DIMENSIONS
    }


def build_dimension_summary(checks):
    summary = empty_dimension_summary()
    for check in checks:
        dimension = str(check.get("dimension") or "").strip().lower()
        if dimension not in summary:
            continue
        result = str(check.get("result") or "unknown").strip().lower()
        if result not in RESULT_STATUSES:
            result = "unknown"
        counts = summary[dimension]["counts"]
        counts["total"] += 1
        counts[result] += 1

    for dimension_summary in summary.values():
        counts = dimension_summary["counts"]
        if not counts["total"]:
            continue
        dimension_summary["status"] = next(status for status in STATUS_PRIORITY if counts[status])
    return summary


def compliance(checks):
    """A run's compliance: how many checks ran, how many of those passed, how
    many could not run, and the percentage that passed (None when none ran).

    Every check counts, with or without a portal dimension. A warning counts
    as not passed, so a product with warnings never reads 100. The keys are
    the ValidationResult fields they are stored in.
    """
    ran = passed = not_run = 0
    for check in checks if isinstance(checks, list) else []:
        if not isinstance(check, dict):
            continue
        result = str(check.get("result") or "unknown").strip().lower()
        if result not in SCORED_STATUSES:
            not_run += 1
            continue
        ran += 1
        passed += result == "passed"
    return {
        "compliance_score": round(passed * 100 / ran, 2) if ran else None,
        "passed_checks": passed,
        "ran_checks": ran,
        "not_run_checks": not_run,
    }


def public_dimension_summary(summary):
    """Return the fixed, non-identifying summary shape exposed to VIEW callers."""

    sanitized = empty_dimension_summary()
    if not isinstance(summary, dict):
        return sanitized

    for dimension in PORTAL_DIMENSIONS:
        source = summary.get(dimension)
        if not isinstance(source, dict):
            continue
        counts = source.get("counts")
        if isinstance(counts, dict):
            for name in ("total", *RESULT_STATUSES):
                value = counts.get(name)
                if isinstance(value, int) and not isinstance(value, bool) and value >= 0:
                    sanitized[dimension]["counts"][name] = value
        sanitized_counts = sanitized[dimension]["counts"]
        if sanitized_counts["total"]:
            sanitized[dimension]["status"] = next(
                (status for status in STATUS_PRIORITY if sanitized_counts[status]),
                "unknown",
            )
    return sanitized

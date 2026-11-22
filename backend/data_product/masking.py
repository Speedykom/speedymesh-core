"""Masking of sensitive columns in product and dataspace-review previews.

The shared masking function ensures every preview reader applies the same
contract-driven policy.

- Mask any column marked sensitive in the linked data contract, including property
  tags and custom properties, regardless of column name.
- Fail closed: when the contract is missing, unreadable, or a column isn't
  explicitly allowed, mask every column.
- Recursively walk nested schema objects/arrays (items.properties) to find
  personal columns at any depth.
- Treat any classification other than ``public`` or ``internal`` as sensitive.
- Mask output columns not declared in the pinned contract.
- Name-pattern fallback remains a secondary safety net.
"""

import logging
import re
import unicodedata

import yaml

logger = logging.getLogger(__name__)

# Classification values used to identify sensitive tags and custom properties.
_SENSITIVE_MARKERS = {
    "restricted",
    "confidential",
    "classified",
    "personal",
    "personal data",
    "sensitive",
    "private",
    "protected",
    "pii",
    "phi",
    "health",
}

_PUBLIC_CLASSIFICATIONS = {
    "public",
    "internal",
}

_SENSITIVE_PROPERTY_KEYS = {
    "personal",
    "sensitive",
    "sensitivity",
    "privacy",
    "classification",
    "critical",
}

# Keep as a secondary safety net for obvious personal-data column names.
SENSITIVE_COLUMN_PATTERNS = (
    "name",
    "email",
    "phone",
    "ssn",
    "address",
    "dob",
    "birth",
    "national",
    "passport",
)


def _get_contract_schema(product):
    """Return the schema from the product's pinned contract version."""
    version = product.data_contract_version
    if version is None:
        return None
    try:
        document = yaml.safe_load(version.document)
    except Exception as exc:
        logger.error(
            "Failed to read data contract document for product %s (%s)",
            getattr(product, "id", None),
            type(exc).__name__,
        )
        return None
    if not isinstance(document, dict):
        return None
    return document.get("schema")


def _is_sensitive_classification(classification):
    """Return whether a declared classification is outside the public allowlist."""
    return str(classification).strip().casefold() not in _PUBLIC_CLASSIFICATIONS


def _normalized_marker(value):
    return str(value).strip().casefold().replace("_", " ").replace("-", " ")


def _normalized_name(value):
    text = unicodedata.normalize("NFKC", str(value)).strip().casefold()
    text = re.sub(r"[\W_]+", " ", text, flags=re.UNICODE)
    return " ".join(text.split())


def _matches_sensitive_name(value):
    normalized = _normalized_name(value)
    if not normalized:
        return False
    for pattern in SENSITIVE_COLUMN_PATTERNS:
        normalized_pattern = _normalized_name(pattern)
        if not normalized_pattern:
            continue
        if normalized == normalized_pattern or normalized_pattern in normalized.split():
            return True
        compact = normalized.replace(" ", "")
        compact_pattern = normalized_pattern.replace(" ", "")
        if compact == compact_pattern or compact_pattern in compact:
            return True
    return False


def _is_sensitive_tag(tags):
    if isinstance(tags, str):
        tags = [tags]
    elif isinstance(tags, dict):
        tags = [tags]
    if not isinstance(tags, (list, tuple, set)):
        return False
    for tag in tags:
        if isinstance(tag, dict):
            tag = tag.get("name") or tag.get("tag") or tag.get("value")
        if tag is not None:
            normalized = _normalized_marker(tag)
            if any(f" {marker} " in f" {normalized} " for marker in _SENSITIVE_MARKERS):
                return True
    return False


def _custom_property_items(custom_properties):
    if isinstance(custom_properties, dict):
        return custom_properties.items()
    if isinstance(custom_properties, list):
        return (
            (item.get("property"), item.get("value"))
            for item in custom_properties
            if isinstance(item, dict) and item.get("property") is not None
        )
    return ()


_NEGATIVE_STRING_VALUES = {
    "",
    "false",
    "no",
    "none",
    "null",
    "nil",
    "off",
    "0",
    "disabled",
    "low",
    "not sensitive",
    "not personal",
}


def _is_sensitive_marker_value(key, value):
    normalized_key = _normalized_marker(key)
    if normalized_key == "classification":
        return _is_sensitive_classification(value)
    if normalized_key not in _SENSITIVE_PROPERTY_KEYS:
        return False
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    if isinstance(value, str):
        normalized = _normalized_marker(value)
        if normalized in _NEGATIVE_STRING_VALUES:
            return False
        return True  # Any non-empty string on a sensitive key is treated as sensitive
    if isinstance(value, (list, tuple, set)):
        return any(_is_sensitive_marker_value(normalized_key, item) for item in value)
    return False


def _is_column_personal(property_def, _depth=0):
    """Return whether a property or any of its nested properties is sensitive."""
    if not isinstance(property_def, dict):
        return False
    if _depth > 10:
        return True

    for key, value in property_def.items():
        normalized_key = _normalized_marker(key)
        if normalized_key == "classification" and _is_sensitive_classification(value):
            return True
        if normalized_key in _SENSITIVE_PROPERTY_KEYS and _is_sensitive_marker_value(key, value):
            return True
        if normalized_key == "tags" and _is_sensitive_tag(value):
            return True
        if normalized_key == "customproperties" and any(
            _is_sensitive_marker_value(name, item) for name, item in _custom_property_items(value)
        ):
            return True

    for key in ("properties", "items"):
        nested = property_def.get(key)
        if isinstance(nested, dict):
            if _is_column_personal(nested, _depth + 1):
                return True
        elif isinstance(nested, list):
            for item in nested:
                if isinstance(item, dict) and _is_column_personal(item, _depth + 1):
                    return True

    return False


def _schema_objects(schema):
    if isinstance(schema, dict):
        return [schema]
    if isinstance(schema, list) and schema:
        return schema
    raise ValueError("Contract schema must contain at least one schema object")


def _property_definitions(properties):
    if properties is None:
        return []
    if not isinstance(properties, list):
        raise ValueError("Contract schema properties must be a list")
    if any(not isinstance(prop, dict) for prop in properties):
        raise ValueError("Contract schema contains an invalid property")
    return properties


def _subtree_name_sensitive(property_def, _depth=0):
    """Return whether this property or any nested property name is sensitive.

    The name-pattern safety net must apply to nested fields too: an object
    column whose child is ``email`` (or a variant such as ``e-mail``) is itself
    personal data and must be masked as a whole.
    """
    if not isinstance(property_def, dict):
        return False
    if _depth > 10:
        return True
    if _matches_sensitive_name(str(property_def.get("name") or "")):
        return True

    for key in ("properties", "items"):
        nested = property_def.get(key)
        if isinstance(nested, dict):
            if _subtree_name_sensitive(nested, _depth + 1):
                return True
        elif isinstance(nested, list):
            for item in nested:
                if isinstance(item, dict) and _subtree_name_sensitive(item, _depth + 1):
                    return True
    return False


def _extract_contract_columns(schema):
    """Return known contract column paths and whether each path is sensitive."""
    columns = {}

    def add_properties(properties, parent_path="", depth=0, inherited_sensitive=False):
        if depth > 10:
            raise ValueError("Contract schema nesting exceeds the supported depth")
        for prop in _property_definitions(properties):
            name = str(prop.get("name") or "").strip()
            if not name:
                raise ValueError("Contract schema contains an unnamed property")
            path = f"{parent_path}.{name}" if parent_path else name
            normalized_path = path.casefold()
            # Sensitive if declared so, inherited from a sensitive parent, or if
            # this property (or a nested one) carries a sensitive name.
            sensitive = inherited_sensitive or _is_column_personal(prop) or _subtree_name_sensitive(prop)
            columns[normalized_path] = columns.get(normalized_path, False) or sensitive

            child_inherited_sensitive = sensitive
            if "properties" in prop:
                if inherited_sensitive and not isinstance(prop.get("properties"), list):
                    continue
                add_properties(prop["properties"], path, depth + 1, child_inherited_sensitive)

            items = prop.get("items")
            if isinstance(items, dict):
                if "properties" in items:
                    if inherited_sensitive and not isinstance(items.get("properties"), list):
                        continue
                    add_properties(items["properties"], path, depth + 1, child_inherited_sensitive)
                elif _is_column_personal(items):
                    columns[normalized_path] = True
            elif isinstance(items, list):
                for item in items:
                    if not isinstance(item, dict):
                        raise ValueError("Contract array items contain an invalid schema")
                    if "properties" in item:
                        add_properties(item["properties"], path, depth + 1, child_inherited_sensitive)
                    elif _is_column_personal(item):
                        columns[normalized_path] = True

    for schema_object in _schema_objects(schema):
        if not isinstance(schema_object, dict):
            raise ValueError("Contract schema contains an invalid schema object")
        add_properties(schema_object.get("properties"))

    if not columns:
        raise ValueError("Contract schema contains no properties")
    return columns


def _mask_all_columns(df):
    """Mask every column in the dataframe."""
    masked_df = df.copy()
    for col in masked_df.columns:
        masked_df[col] = "****"
    return masked_df, True


def mask_sensitive_dataframe(df, data_product):
    """Return a masked dataframe copy and whether any masking was applied.

    Contract markings are matched to columns regardless of their names. Name
    patterns remain a secondary safety net. A missing, unreadable, or malformed
    pinned contract fails closed by masking every column.

    - Any column marked personal (classification != public/internal) is masked.
    - Columns not in the contract at all are also masked (fail closed).
    - Nested schema objects/arrays (items.properties) are walked recursively.
    - Name-pattern fallback masks obvious personal-data column names.
    """
    masked_df = df.copy()

    try:
        contract_schema = _get_contract_schema(data_product)
    except Exception as exc:
        logger.error(
            "Failed to read data contract version for product %s (%s); masking all columns",
            getattr(data_product, "id", None),
            type(exc).__name__,
        )
        return _mask_all_columns(masked_df)

    # Fail closed: if no readable schema, mask every column.
    if contract_schema is None:
        logger.warning(
            "Product %s has no readable pinned contract schema; masking all columns",
            getattr(data_product, "id", None),
        )
        return _mask_all_columns(masked_df)

    try:
        contract_columns = _extract_contract_columns(contract_schema)
    except Exception as exc:
        logger.error(
            "Failed to read data contract schema for product %s (%s); masking all columns",
            getattr(data_product, "id", None),
            type(exc).__name__,
        )
        return _mask_all_columns(masked_df)

    mask_applied = False
    for col in masked_df.columns:
        normalized_name = str(col).strip().casefold()
        if normalized_name not in contract_columns:
            masked_df[col] = "****"
            mask_applied = True
        elif (
            contract_columns[normalized_name]
            or _matches_sensitive_name(normalized_name)
            or _matches_sensitive_name(normalized_name.rsplit(".", 1)[-1])
        ):
            masked_df[col] = "****"
            mask_applied = True

    return masked_df, mask_applied

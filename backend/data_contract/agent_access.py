import json
from typing import Literal

AGENT_ACCESS_PROPERTY = "speedymesh.agentAccess"


def validate_custom_properties(custom_properties: object) -> None:
    if not isinstance(custom_properties, list):
        raise ValueError("customProperties must be a list.")

    property_names = set()
    for item in custom_properties:
        if not isinstance(item, dict) or set(item) != {"property", "value"}:
            raise ValueError("Each customProperties entry must contain exactly property and value.")
        property_name = item["property"]
        if not isinstance(property_name, str) or not property_name.strip():
            raise ValueError("Each customProperties property must be a non-empty string.")
        if property_name in property_names:
            raise ValueError(f"customProperties property names must be unique: {property_name}.")
        property_names.add(property_name)
        try:
            json.dumps(item["value"], allow_nan=False)
        except (TypeError, ValueError) as exc:
            raise ValueError(f"customProperties value for {property_name} must be valid JSON.") from exc
        if property_name == AGENT_ACCESS_PROPERTY and item["value"] not in ("allowed", "denied"):
            raise ValueError('speedymesh.agentAccess must be exactly "allowed" or "denied".')


def agent_access_value(custom_properties: object) -> Literal["allowed", "denied"]:
    try:
        validate_custom_properties(custom_properties)
    except ValueError:
        return "denied"

    for item in custom_properties:
        if item["property"] == AGENT_ACCESS_PROPERTY:
            return "allowed" if item["value"] == "allowed" else "denied"
    return "denied"

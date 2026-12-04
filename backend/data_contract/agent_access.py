import json
import logging
from typing import TYPE_CHECKING, Literal

from .agent_query import AGENT_MIN_GROUP_SIZE_PROPERTY, AGENT_QUERY_PROPERTY, validate_property

if TYPE_CHECKING:
    from .models import DataContract

AGENT_ACCESS_PROPERTY = "speedymesh.agentAccess"

logger = logging.getLogger(__name__)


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
        validate_property(property_name, item["value"])


def agent_access_value(custom_properties: object) -> Literal["allowed", "denied"]:
    try:
        validate_custom_properties(custom_properties)
    except ValueError:
        return "denied"

    for item in custom_properties:
        if item["property"] == AGENT_ACCESS_PROPERTY:
            return "allowed" if item["value"] == "allowed" else "denied"
    return "denied"


#: The properties whose change needs the owner of every governed product (SPEED-1357, SPEED-1992).
OWNER_ONLY_PROPERTIES = (AGENT_ACCESS_PROPERTY, AGENT_QUERY_PROPERTY, AGENT_MIN_GROUP_SIZE_PROPERTY)


def _agent_access_entries(custom_properties: object) -> object:
    # Raw values, not the normalized one: malformed or duplicate entries count too.
    if not isinstance(custom_properties, list):
        return ("not-a-list", repr(custom_properties))
    return sorted(
        (item.get("property"), json.dumps(item.get("value"), sort_keys=True, default=repr))
        for item in custom_properties
        if isinstance(item, dict) and item.get("property") in OWNER_ONLY_PROPERTIES
    )


def agent_access_changed(current: object, candidate: object) -> bool:
    return _agent_access_entries(current) != _agent_access_entries(candidate)


def owns_all_governed_products(data_contract: "DataContract", subject: object) -> bool:
    if not subject:
        return False
    try:
        for binding in data_contract.governing_data_products.select_related("product").select_for_update(of=("self",)):
            if binding.product.owner_id != str(subject):
                return False
    except Exception:
        logger.exception("Could not resolve every governed product owner for contract %s", data_contract.pk)
        return False
    return True

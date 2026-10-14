import logging

from data_contract.agent_access import agent_access_value

from .models import AgentAccessContractBinding

logger = logging.getLogger(__name__)


def _single_owner(members: object, id_key: str) -> str | None:
    """The one owner's id, or None unless there is exactly one owner with a string id."""
    if not isinstance(members, list):
        return None
    owners = [m for m in members if isinstance(m, dict) and m.get("role") == "owner"]
    if len(owners) != 1:
        return None
    owner_id = owners[0].get(id_key)
    return owner_id if isinstance(owner_id, str) and owner_id else None


def agent_access_allowed(product_id: object) -> bool:
    """Return current contract-governed agent access; Data Space publication never grants it.

    Stricter than the ownership helpers used for editing: an agent call needs
    exactly one owner with a string id on both sides, and they must match.
    """
    try:
        binding = AgentAccessContractBinding.objects.select_related("product", "contract").get(product_id=product_id)
        product_team = binding.product.team
        contract_owner = _single_owner(binding.contract.team, "userID")
        product_owner = _single_owner(product_team.get("members") if isinstance(product_team, dict) else None, "id")
    except Exception:
        logger.warning("Agent access policy evaluation failed; access denied.")
        return False

    if not contract_owner or not product_owner:
        logger.warning("Agent access policy owner could not be resolved; access denied.")
        return False

    return (
        binding.contract.status == "active"
        and agent_access_value(binding.contract.custom_properties) == "allowed"
        and contract_owner == product_owner
    )

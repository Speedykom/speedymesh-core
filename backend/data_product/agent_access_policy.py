import logging

from django.db.models import Exists, OuterRef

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
    """Return current contract- and publication-governed agent access.

    The governing data contract must allow agents (SPEED-1357). Any approved
    Data Space publication of the product must also carry the agent-access term
    set to ``allowed`` (SPEED-1362): a publication can restrict access further,
    never grant it, and a publication without the term counts as denied. A
    product with no approved publication is governed by its contract alone.

    The term is chosen per publication but applies per product, on purpose: an
    agent call names a product, never a Data Space publication, so Core cannot
    tell which publication's contract a call falls under. One approved
    publication that is not ``allowed`` therefore denies agents for the whole
    product, in every Data Space, until that publication is revoked. An
    approved publication cannot be edited, so revoking is the only way.

    Stricter than the ownership helpers used for editing: an agent call needs
    exactly one owner with a string id on both sides, and they must match.
    """
    try:
        from dataspace.models import DataspacePublication

        denying_publications = DataspacePublication.objects.filter(
            data_product_id=OuterRef("product_id"),
            status=DataspacePublication.Status.APPROVED,
        ).exclude(agent_access=DataspacePublication.AgentAccess.ALLOWED)
        binding = (
            AgentAccessContractBinding.objects.select_related("product", "contract")
            .annotate(publication_denies=Exists(denying_publications))
            .get(product_id=product_id)
        )
        product_team = binding.product.team
        contract_owner = _single_owner(binding.contract.team, "userID")
        product_owner = _single_owner(product_team.get("members") if isinstance(product_team, dict) else None, "id")
    except Exception:
        logger.warning("Agent access policy evaluation failed; access denied.")
        return False

    if not contract_owner or not product_owner:
        logger.warning("Agent access policy owner could not be resolved; access denied.")
        return False

    if binding.publication_denies:
        return False

    return (
        binding.contract.status == "active"
        and agent_access_value(binding.contract.custom_properties) == "allowed"
        and contract_owner == product_owner
    )

import logging
from collections.abc import Iterable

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


def _loaded_binding_allows(binding: AgentAccessContractBinding, *, publication_denies: bool) -> bool:
    """Whether one binding, loaded with its product and contract, allows agents.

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
    if publication_denies:
        return False

    product_team = binding.product.team
    contract_owner = _single_owner(binding.contract.team, "userID")
    product_owner = _single_owner(product_team.get("members") if isinstance(product_team, dict) else None, "id")
    if not contract_owner or not product_owner:
        logger.warning("Agent access policy owner could not be resolved; access denied.")
        return False

    return (
        binding.contract.status == "active"
        and agent_access_value(binding.contract.custom_properties) == "allowed"
        and contract_owner == product_owner
    )


def agent_access_allowed(product_id: object) -> bool:
    """Return current contract- and publication-governed agent access for one product."""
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
    except Exception:
        logger.warning("Agent access policy evaluation failed; access denied.")
        return False

    return _loaded_binding_allows(binding, publication_denies=binding.publication_denies)


def agent_access_allowed_ids(product_ids: Iterable[object]) -> set[str]:
    """Return the subset of ``product_ids`` that agents may reach.

    Batch form of :func:`agent_access_allowed` for the product listings, which
    need the allowed set before they paginate and count (SPEED-1711 review).
    Reads the bindings and the denying publications in two queries and fails
    closed: an evaluation error allows no product at all.
    """
    try:
        ids = {str(product_id) for product_id in product_ids}
        if not ids:
            return set()

        from dataspace.models import DataspacePublication

        denying = {
            str(product_id)
            for product_id in (
                DataspacePublication.objects.filter(
                    data_product_id__in=ids,
                    status=DataspacePublication.Status.APPROVED,
                )
                .exclude(agent_access=DataspacePublication.AgentAccess.ALLOWED)
                .values_list("data_product_id", flat=True)
            )
        }
        bindings = AgentAccessContractBinding.objects.select_related("product", "contract").filter(product_id__in=ids)
        return {
            str(binding.product_id)
            for binding in bindings
            if _loaded_binding_allows(binding, publication_denies=str(binding.product_id) in denying)
        }
    except Exception:
        logger.warning("Agent access policy evaluation failed; access denied.")
        return set()


def contract_agent_access_allowed(contract_id: object) -> bool:
    """Return whether agents may read one data contract (SPEED-1711 review).

    A contract is readable by agents when it governs at least one product and
    every product it governs passes :func:`agent_access_allowed_ids`, i.e. the
    contract allows agents and no approved publication of those products says
    otherwise. A contract that governs no product has no binding to prove the
    owner's choice, so it is denied. Fails closed on any error.
    """
    try:
        bound = {
            str(product_id)
            for product_id in AgentAccessContractBinding.objects.filter(contract_id=contract_id).values_list(
                "product_id", flat=True
            )
        }
        return bool(bound) and agent_access_allowed_ids(bound) == bound
    except Exception:
        logger.warning("Agent access policy evaluation failed; access denied.")
        return False

"""Who may read a data contract.

The owner always may, in any status. Anyone else may only while it is active,
and only through a data product they can consume (own, edit or consume scope)
that names the data contract on any output port and has the same owner, so a
reference to someone else's data contract grants nothing. A check that cannot
be completed grants nothing.
"""

import logging
import uuid
from typing import Dict, Optional

from django.core.exceptions import ValidationError

from data_contract.models import DataContract
from data_product.models import DataProduct
from utils.keycloak_auth import DataProductScope, get_user_dp_permissions, retrieve_current_user_id

logger = logging.getLogger(__name__)

# The product scopes that open the data contracts behind a product.
READ_SCOPES = frozenset({DataProductScope.OWN, DataProductScope.EDIT, DataProductScope.CONSUME})
# Of those, the ones the product's creator, team admin and team members hold; consume alone is a granted request.
TEAM_SCOPES = frozenset({DataProductScope.OWN, DataProductScope.EDIT})

# Why the caller may read a data contract.
OWNER = "owner"
TEAM = "team"
GRANTED = "granted"


def contract_owner_id(data_contract):
    """The contract's owner, as the secure mutation paths already define it.

    Ownership lives in the ``team`` property, on the member whose role is
    ``owner``. Shared by the read and mutation paths so they cannot drift
    into two subtly different notions of who owns a contract.

    Returns ``None`` when the team data is missing or malformed, which callers
    must treat as "cannot establish ownership", not as "no owner, so anyone".
    An entry that is not a member record is skipped rather than hiding the
    owner listed after it.
    """
    try:
        return next(
            member.get("userID")
            for member in data_contract.team
            if isinstance(member, dict) and member.get("role") == "owner"
        )
    except (StopIteration, TypeError):
        return None


def _is_uuid(value) -> bool:
    try:
        uuid.UUID(str(value))
    except ValueError:
        return False
    return True


def _same_id(first, second) -> bool:
    return bool(first) and bool(second) and str(first).strip().lower() == str(second).strip().lower()


def same_owner(first, second) -> bool:
    """Whether two owner ids name the same owner. Ids compare case-insensitively; a missing id matches nothing."""
    return _same_id(first, second)


def product_owner_id(product) -> Optional[str]:
    """The product's owner id, ``None`` when its team names no owner."""
    try:
        return str(product.owner_id).strip()
    except ValidationError:
        return None


def contract_owners(contract_ids) -> Dict[str, str]:
    """Data contract id to its owner's id; a contract whose owner cannot be read, or an id that is no uuid, is left out.

    With ``same_owner`` against ``product_owner_id`` this is the rule for a data contract's columns on a
    product: a product made before SPEED-920 may name another owner's data contract, and its columns are
    then not the product's, in search or in DataHub.
    """
    ids = [str(contract_id).strip() for contract_id in contract_ids if _is_uuid(str(contract_id).strip())]
    owners = {}
    for contract in DataContract.objects.filter(id__in=ids).only("id", "team"):
        owner = contract_owner_id(contract)
        if owner:
            owners[str(contract.id)] = str(owner).strip()
    return owners


def is_owner(data_contract, user_id) -> bool:
    """Whether ``user_id`` owns the data contract. Ids compare case-insensitively; no owner means no."""
    return _same_id(contract_owner_id(data_contract), user_id)


def _owned_contract_ids(user_id) -> set:
    # Ids are compared case-insensitively, as on the product side
    candidates = DataContract.objects.filter(team__icontains=str(user_id)).only("id", "team")
    return {str(contract.id) for contract in candidates if _same_id(contract_owner_id(contract), user_id)}


def _contract_ids_through_products(request, only=None) -> dict:
    """The data contracts the caller reaches through a product they may consume, each with ``TEAM`` or ``GRANTED``.

    ``only`` limits the answer to these data contract ids. ``TEAM`` wins when both apply.
    """
    return contract_ids_through_products(
        {permission.id: permission.scopes for permission in get_user_dp_permissions(request)}, only=only
    )


def contract_ids_through_products(product_scopes, only=None) -> dict:
    """The same, from the scopes the caller holds per product (product id to scopes).

    For callers that already hold those scopes, such as global search, so they
    apply this rule rather than a copy of it.
    """
    held = {
        str(product_id).lower(): set(scopes)
        for product_id, scopes in product_scopes.items()
        if set(scopes) & READ_SCOPES and _is_uuid(product_id)
    }
    if not held:
        return {}
    if only is not None:
        only = {str(contract_id).strip().lower() for contract_id in only}

    # Data contract id to {product owner: access}, for the products that name it.
    references = {}
    for product in DataProduct.objects.filter(id__in=list(held)).only("output_ports", "team"):
        try:
            product_owner = str(product.owner_id).lower()
        except Exception:
            # A product whose team cannot be read grants nothing, but does not
            # take the caller's other products down with it.
            logger.warning("Skipping data product %s: its owner cannot be read", product.id)
            continue
        access = TEAM if held.get(str(product.id), set()) & TEAM_SCOPES else GRANTED
        ports = product.output_ports if isinstance(product.output_ports, list) else []
        for port in ports:
            contract_id = str(port.get("dataContractId") or "").strip().lower() if isinstance(port, dict) else ""
            if _is_uuid(contract_id) and (only is None or contract_id in only):
                owners = references.setdefault(contract_id, {})
                if owners.get(product_owner) != TEAM:
                    owners[product_owner] = access
    if not references:
        return {}

    readable = {}
    # Only the owner sees a draft or deprecated data contract
    for contract in DataContract.objects.filter(id__in=list(references), status="active").only("id", "team"):
        owner_id = contract_owner_id(contract)
        access = references[str(contract.id)].get(str(owner_id).lower()) if owner_id else None
        if access:
            readable[str(contract.id)] = access
    return readable


def contract_access(request, owned_only=False) -> dict:
    """The data contracts the caller may read, by id, each with ``OWNER``, ``TEAM`` or ``GRANTED``.

    When the product lookup fails the caller still gets their own data contracts.
    """
    user_id = retrieve_current_user_id(request)
    if not user_id:
        return {}

    access = {}
    if not owned_only:
        try:
            access = _contract_ids_through_products(request)
        except Exception:
            logger.exception("Could not resolve the data contracts behind the caller's products; owner only")
    access.update(dict.fromkeys(_owned_contract_ids(user_id), OWNER))
    return access


def may_read_contract(request, data_contract) -> bool:
    """Whether the caller may read this data contract. Any failure denies."""
    try:
        user_id = retrieve_current_user_id(request)
        owner_id = contract_owner_id(data_contract)
        if not user_id or not owner_id:
            return False
        if _same_id(owner_id, user_id):
            return True
        contract_id = str(data_contract.id)
        return contract_id in _contract_ids_through_products(request, only={contract_id})
    except Exception:
        logger.exception("Data contract read check failed for %s; denying", getattr(data_contract, "id", None))
        return False

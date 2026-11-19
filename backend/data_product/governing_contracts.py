import logging

from django.core.exceptions import ValidationError
from django.db import transaction

from data_contract.models import DataContract
from data_contract.views import contract_owner_id

from .models import AgentAccessContractBinding, DataProduct

logger = logging.getLogger(__name__)


def create_governing_contract_binding(product: DataProduct, set_by: str) -> AgentAccessContractBinding | None:
    """Bind a newly created product when the data contract it is pinned to is owned by the product owner."""
    try:
        # A savepoint around every query, so a failure never breaks the caller's transaction.
        with transaction.atomic():
            contract = product.data_contract
            if contract is None:
                return None
            owner_id = contract_owner_id(contract)
            if not owner_id or str(owner_id) != product.owner_key():
                return None
            return AgentAccessContractBinding.objects.create(product=product, contract=contract, set_by=str(set_by))
    except (DataContract.DoesNotExist, ValidationError, AttributeError, TypeError, ValueError):
        return None
    except Exception:
        logger.warning(
            "Could not set governing contract for data product %s",
            getattr(product, "pk", None),
            exc_info=True,
        )
        return None

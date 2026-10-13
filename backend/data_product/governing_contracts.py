import logging
import uuid

from django.core.exceptions import ValidationError
from django.db import transaction

from data_contract.models import DataContract
from data_contract.views import contract_owner_id

from .models import AgentAccessContractBinding, DataProduct

logger = logging.getLogger(__name__)


def create_governing_contract_binding(product: DataProduct, set_by: str) -> AgentAccessContractBinding | None:
    """Bind a newly created product when one owned output contract governs it."""
    try:
        if not isinstance(product.output_ports, list):
            return None
        contract_ids = {
            uuid.UUID(str(port["dataContractId"]))
            for port in (product.output_ports or [])
            if isinstance(port, dict) and port.get("dataContractId")
        }
        if len(contract_ids) != 1:
            return None
        # A savepoint around every query, so a failure never breaks the caller's transaction.
        with transaction.atomic():
            contract = DataContract.objects.get(pk=contract_ids.pop())
            owner_id = contract_owner_id(contract)
            if not owner_id or str(owner_id) != product.owner_id:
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

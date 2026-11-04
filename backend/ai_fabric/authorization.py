"""Batch authorization of products for a governed DataLens workspace session (SPEED-1349).

All or nothing, from the live check made as the session's subject. A batch fails as a
whole when any product is unknown or unusable, and the failure says only that: it
names no product, so ids cannot be probed one at a time. What was refused is in the
audit record. Failing to decide is a different thing and keeps its retriable error.
"""

from uuid import uuid4

from django.utils import timezone

from data_product.datalens_catalogue import data_product_contract_context, datalens_organization_context
from data_product.models import DataProduct

from .audit import audit_event
from .client import AIGovernanceError
from .product_policy import current_product_scopes
from .workspace_session import VerifiedWorkspaceSession


def _batch_not_authorized() -> AIGovernanceError:
    return AIGovernanceError(
        code="DATALENS_BATCH_NOT_AUTHORIZED",
        message="The batch could not be authorized.",
        status_code=403,
        retryable=False,
    )


def authorize_batch(
    *, verified: VerifiedWorkspaceSession, product_ids: list[str], client_request_id: str, request_id: str
) -> dict:
    decision_id = str(uuid4())
    decided_at = timezone.now()
    audit = {
        "decision_id": decision_id,
        "request_id": request_id,
        "client_request_id": client_request_id,
        "ai_session_id": verified.ai_session_id,
        "workspace_id": str(verified.workspace.id),
        "subject": verified.subject,
        "product_ids": product_ids,
    }

    by_id = {str(product.id): product for product in DataProduct.objects.filter(id__in=product_ids)}
    unknown = [product_id for product_id in product_ids if product_id not in by_id]
    scopes = {} if unknown else current_product_scopes(subject=verified.subject, product_ids=product_ids)
    refused = unknown or [product_id for product_id in product_ids if not scopes.get(product_id)]
    if refused:
        audit_event("datalens_batch_authorization", outcome="denied", refused_product_ids=refused, **audit)
        raise _batch_not_authorized()

    audit_event("datalens_batch_authorization", outcome="authorized", **audit)
    return {
        "decision_id": decision_id,
        "decided_at": decided_at.isoformat(),
        "products": [
            {
                "id": product_id,
                "name": by_id[product_id].name,
                "organization": datalens_organization_context(by_id[product_id]),
                "access_scope": scopes[product_id],
                "data_contract": data_product_contract_context(by_id[product_id], product_scopes=scopes),
            }
            for product_id in product_ids
        ],
    }

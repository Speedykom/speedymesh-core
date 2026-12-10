import uuid
from uuid import UUID

from audit_log.models import AuditLog

EMBED_TOKEN_ISSUANCE = "GIS_EMBED_TOKEN_ISSUANCE"
PRODUCT_DECISION_CALL = "GIS_PRODUCT_DECISION_CALL"
RESOURCE_TYPE = "gis_embed_grant"

_NAMESPACE = uuid.UUID("b3114444-9605-4962-9d80-c78f7b175a0d")


def audit_gis_call(
    *,
    event_type: str,
    grant_id: UUID,
    sub_hash: str | None,
    product_count: int,
    outcome: str,
    request,
) -> None:
    AuditLog.objects.create(
        event_type=event_type,
        user_id=uuid.uuid5(_NAMESPACE, f"subject:{sub_hash or 'unknown'}"),
        resource_type=RESOURCE_TYPE,
        resource_id=grant_id,
        metadata={
            "grant_id": str(grant_id),
            "sub_hash": sub_hash,
            "product_count": product_count,
            "outcome": outcome,
            "service_client": getattr(getattr(request, "user", None), "principal_id", None),
            "request_id": getattr(request, "request_id", None),
        },
    )

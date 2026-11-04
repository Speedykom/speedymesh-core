"""The catalogue a governed DataLens workspace session may open from (SPEED-1349).

Products the session's subject can use right now (live permission check, every
organization), that have something to exchange. Names and metadata only: no URL,
no token, no storage detail. Exchange is the one place a product becomes data.
"""

import logging

from django.conf import settings

from data_product.datalens_catalogue import (
    data_product_contract_context,
    datalens_organization_context,
    datalens_product_object_ready,
)
from data_product.datalens_superset import DataLensPublishError
from data_product.models import DataProduct
from utils.minio import client as minio_client

from .client import AIGovernanceError
from .product_policy import current_product_scopes

logger = logging.getLogger(__name__)


def build_workspace_catalogue(*, subject: str, page: int, page_size: int, search: str) -> dict:
    products = DataProduct.objects.all()
    if search:
        products = products.filter(name__icontains=search)
    candidates = list(products.order_by("name", "id"))

    scopes = current_product_scopes(subject=subject, product_ids=[str(product.id) for product in candidates])
    permitted = [product for product in candidates if scopes.get(str(product.id))]

    bucket_name = settings.AI_GOVERNANCE.get("DATA_PRODUCTS_BUCKET", "data-products")
    try:
        offered = [
            product
            for product in permitted
            if datalens_product_object_ready(product, storage_client=minio_client, bucket_name=bucket_name)
        ]
    except DataLensPublishError as error:
        raise AIGovernanceError(
            code=error.code,
            message=error.message,
            status_code=error.status_code,
            retryable=error.status_code >= 500,
        ) from error

    start = (page - 1) * page_size
    window = offered[start : start + page_size]
    return {
        "page": page,
        "page_size": page_size,
        "total": len(offered),
        "has_more": start + page_size < len(offered),
        "products": [
            {
                "id": str(product.id),
                "name": product.name,
                "organization": datalens_organization_context(product),
                "access_scope": scopes[str(product.id)],
                "data_contract": data_product_contract_context(
                    product, product_scopes={pid: [scopes[pid]] for pid in scopes}
                ),
            }
            for product in window
        ],
    }

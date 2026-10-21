"""What a governed subject may do with a product, right now (SPEED-1349).

The one policy launch, catalogue, authorization and exchange share: the live UMA
scope calculation (data_product.datalens_catalogue), never a copy of it and never
attributes reconstructed from Keycloak. OWN, EDIT and CONSUME are accepted; VIEW
alone is not. The check is made as the stable subject the session names, and it
fails closed: when Keycloak cannot decide, the caller gets a retriable service
error, not a denial and not a shorter list.
"""

import logging
from collections.abc import Iterable

from data_product.datalens_catalogue import datalens_subject_access_scopes
from data_product.datalens_superset import DataLensPublishError

from .client import AIGovernanceError

logger = logging.getLogger(__name__)


def current_product_scopes(*, subject: str, product_ids: Iterable[str]) -> dict[str, str | None]:
    """Each product id mapped to the subject's current OWN/EDIT/CONSUME scope, or None."""
    try:
        return datalens_subject_access_scopes(subject, product_ids)
    except DataLensPublishError as error:
        raise AIGovernanceError(
            code=error.code,
            message=error.message,
            status_code=error.status_code,
            retryable=error.status_code >= 500,
        ) from error
    except Exception as error:
        logger.exception("The product access check failed unexpectedly")
        raise AIGovernanceError(
            code="DATALENS_AUTHORIZATION_UNAVAILABLE",
            message="SpeedyMesh could not verify the user's current data product access.",
            status_code=503,
            retryable=True,
        ) from error

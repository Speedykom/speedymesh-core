"""The scopes a service principal presents to Core's AI Fabric APIs (SPEED-1403).

Declared once: the views and deployment configuration use the same scope names. None of these names is a user
scope: ``data-product:read`` and ``pipeline:*`` belong to the UMA scopes
Keycloak grants to people, so a service token never carries them.
"""

DATA_PRODUCT_EXCHANGE = "data-product:exchange"
DATA_PRODUCT_SESSION_BINDING = "data-product:session-binding"
DATA_PRODUCT_CATALOGUE = "data-product:catalogue"
DATA_PRODUCT_AUTHORIZE = "data-product:authorize"

#: What the DataLens service may call on Core, and nothing else.
DATALENS_SERVICE_SCOPES = frozenset(
    {
        DATA_PRODUCT_EXCHANGE,
        DATA_PRODUCT_SESSION_BINDING,
        DATA_PRODUCT_CATALOGUE,
        DATA_PRODUCT_AUTHORIZE,
    }
)

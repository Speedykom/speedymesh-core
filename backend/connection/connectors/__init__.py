"""Registry of connector types. Each type is one class; see base.Connector."""

from .adhmat import ADHMATConnector
from .base import Connector, ConnectorValidationError, Field, TestResult
from .dhis2 import DHIS2Connector
from .fhir import FHIRConnector
from .rest_api import RestApiConnector
from .web_file import WebFileConnector

REGISTRY = {
    connector.type: connector
    for connector in (ADHMATConnector(), DHIS2Connector(), FHIRConnector(), RestApiConnector(), WebFileConnector())
}


def get_connector(connector_type):
    """The connector for ``connector_type``, or None for an unknown type."""
    return REGISTRY.get(connector_type)


def all_connectors():
    return list(REGISTRY.values())


__all__ = [
    "Connector",
    "ConnectorValidationError",
    "Field",
    "REGISTRY",
    "TestResult",
    "all_connectors",
    "get_connector",
]

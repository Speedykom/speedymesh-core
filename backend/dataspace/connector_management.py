"""How SpeedyMesh tells the tenant's connector about a decision on an outgoing request.

When a person sends a request, accepts an agreement, refuses it or cancels the request, or when the request
expires or fails because nobody answered in time, the status changes and the matching hook runs. The shipped implementation does nothing more: the connector claims requests from the
queue and reads the current status from the Adapter API.

An implementation that calls the EDC (Eclipse Dataspace Components) Management API would replace it. It is
selected with DATASPACE_CONNECTOR_MANAGEMENT.
"""

from abc import ABC, abstractmethod

from django.conf import settings
from django.utils.module_loading import import_string


class ConnectorManagement(ABC):
    @abstractmethod
    def on_sent(self, request):
        """A dataspace_manager sent the request."""

    @abstractmethod
    def on_accepted(self, request):
        """A dataspace_manager accepted the agreement."""

    @abstractmethod
    def on_refused(self, request):
        """A dataspace_manager refused the agreement."""

    @abstractmethod
    def on_cancelled(self, request):
        """A dataspace_manager cancelled the request."""

    @abstractmethod
    def on_expired(self, request):
        """Nobody accepted or refused the agreement in time, so the request expired."""

    @abstractmethod
    def on_failed(self, request):
        """The connector went silent on a request it claimed, so the request failed."""


class QueueConnectorManagement(ConnectorManagement):
    """Does nothing beyond the status change: the connector picks the request up from the queue."""

    def on_sent(self, request):
        pass

    def on_accepted(self, request):
        pass

    def on_refused(self, request):
        pass

    def on_cancelled(self, request):
        pass

    def on_expired(self, request):
        pass

    def on_failed(self, request):
        pass


def get_connector_management():
    return import_string(settings.DATASPACE_CONNECTOR_MANAGEMENT)()

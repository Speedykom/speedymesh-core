"""What a transfer request may ask for. Shared by the request checks and the worker."""

from django.conf import settings

from .models import DataspaceTransfer

DEFAULT_FORMAT = "application/vnd.apache.parquet"

# format_hint -> the export format `data_product.exports` converts to (None: the file is sent as it is).
FORMATS = {
    DEFAULT_FORMAT: None,
    "text/csv": "csv",
    "application/json": "json",
}

SUPPORTED_TARGET_AUTH_TYPES = ("none", "bearer")

# DATASPACE_TRANSFER_PSEUDONYMIZATION: refuse a request that asks for pseudonymization (default), or accept it
# and record that it was not applied. Any other value counts as "refuse".
PSEUDONYMIZATION_RECORD_ONLY = "record_only"

# The data planes the worker can actually deliver. A request is only accepted for one of these, so the
# worker never leaves an accepted transfer waiting for a plane it does not handle.
HANDLED_DATA_PLANES = (DataspaceTransfer.DataPlane.HTTP_PUSH,)


def supported_data_planes():
    """The planes the API accepts: the configured ones (DATASPACE_TRANSFER_DATA_PLANES) that the worker handles."""
    return [plane for plane in settings.DATASPACE_TRANSFER_DATA_PLANES if plane in HANDLED_DATA_PLANES]

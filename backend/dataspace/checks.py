from django.conf import settings
from django.core.checks import Warning, register

from .transfer_options import HANDLED_DATA_PLANES


@register()
def check_transfer_data_planes(app_configs, **kwargs):
    """Warn when DATASPACE_TRANSFER_DATA_PLANES names a plane the transfer worker cannot deliver.

    The API ignores such a plane (it refuses requests for it), so nothing is accepted and then left waiting,
    but whoever set it should know it has no effect.
    """
    unhandled = [plane for plane in settings.DATASPACE_TRANSFER_DATA_PLANES if plane not in HANDLED_DATA_PLANES]
    if not unhandled:
        return []
    return [
        Warning(
            f"DATASPACE_TRANSFER_DATA_PLANES lists {', '.join(unhandled)}, which the transfer worker cannot deliver.",
            hint=f"Only {', '.join(HANDLED_DATA_PLANES)} is delivered today; requests for the others are refused.",
            id="dataspace.W001",
        )
    ]

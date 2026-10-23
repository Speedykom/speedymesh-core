"""The dataspaces this organization is part of (SPEED-1298)."""

import logging

from django.conf import settings

logger = logging.getLogger(__name__)


def configured_dataspaces():
    """The dataspaces from ``DATASPACE_IDS`` as a list of ``{"id", "label"}``.

    An entry that is not an object with a non-empty string ``id`` is skipped, so a typo in one entry cannot
    open the list to anything else. A missing label falls back to the id.
    """
    dataspaces = []
    for entry in settings.DATASPACE_IDS or []:
        if not isinstance(entry, dict):
            logger.warning("DATASPACE_IDS entry skipped: not an object")
            continue
        dataspace_id = entry.get("id")
        if not isinstance(dataspace_id, str) or not dataspace_id.strip():
            logger.warning("DATASPACE_IDS entry skipped: no id")
            continue
        label = entry.get("label")
        dataspaces.append(
            {
                "id": dataspace_id.strip(),
                "label": label.strip() if isinstance(label, str) and label.strip() else dataspace_id.strip(),
            }
        )
    return dataspaces


def is_known_dataspace(dataspace_id):
    return any(dataspace["id"] == dataspace_id for dataspace in configured_dataspaces())

"""Write every Superset dashboard and chart into DataHub and retire the ones Superset no longer has, once.

The same pass the reconcile runs (``datahub.superset_emitter``), on its
own: for a first fill, or after a dashboard change that should not wait
for the next reconcile. Superset is read in full before anything is
written. A run that cannot read Superset, or meets a GMS outage or a
refused credential, stops with one line and no counts, since a count of
the writes before the failure would read as work done.
"""

import logging
from typing import Any

from django.core.management.base import BaseCommand, CommandError

from data_lineage.datahub_client import DataHubAuthError, DataHubError
from datahub import superset_emitter
from datahub.gms import GmsWriter
from datahub.reconcile import (
    GMS_NOT_CONFIGURED,
    GMS_REJECTED,
    GMS_UNAVAILABLE,
    SUPERSET_UNREADABLE,
    ReconcileError,
    owned_superset_urns,
)

logger = logging.getLogger(__name__)

SUPERSET_NOT_CONFIGURED = "Superset is off, or SUPERSET_BASE_URL or SUPERSET_USER is not set"


class Command(BaseCommand):
    help = "Write every Superset dashboard and chart into DataHub and retire the ones Superset no longer has."

    def handle(self, *args: Any, **options: Any) -> None:
        writer = GmsWriter()
        if not writer.is_configured:
            raise CommandError(f"superset emission failed: {GMS_NOT_CONFIGURED}")
        try:
            snapshot = superset_emitter.read()
            if snapshot is None:
                raise CommandError(f"superset emission failed: {SUPERSET_NOT_CONFIGURED}")
            failures = superset_emitter.sync(writer, snapshot, owned_superset_urns(writer))
        except superset_emitter.SupersetUnreadable as exc:
            logger.warning("Superset could not be read: %s", exc)
            raise CommandError(f"superset emission failed: {SUPERSET_UNREADABLE}") from exc
        except ReconcileError as exc:
            raise CommandError(f"superset emission failed: {exc}") from exc
        except DataHubError as exc:
            reason = GMS_REJECTED if isinstance(exc, DataHubAuthError) else GMS_UNAVAILABLE
            raise CommandError(f"superset emission failed: {reason}") from exc
        counts = {
            (entity_type, removed): sum(
                1 for write in writer.written if write.entity_type == entity_type and write.removed == removed
            )
            for entity_type in ("dashboard", "chart")
            for removed in (False, True)
        }
        line = (
            f"{counts['dashboard', False]} dashboards and {counts['chart', False]} charts written, "
            f"{counts['dashboard', True]} dashboards and {counts['chart', True]} charts retired"
        )
        if failures:
            raise CommandError(f"superset emission failed: {failures} entities refused by GMS; {line}")
        self.stdout.write(f"superset emission ok: {line}")

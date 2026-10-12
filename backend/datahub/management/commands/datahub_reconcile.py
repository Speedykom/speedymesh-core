"""Re-emit the backend's DataHub entities and retire the orphans, once or forever."""

import json
import logging
import os
import tempfile
import time
from typing import Any

from django.core.management.base import BaseCommand, CommandError, CommandParser

from datahub.reconcile import ReconcileResult, run

logger = logging.getLogger(__name__)

DEFAULT_STATUS_FILE = "/tmp/datahub-reconcile-status.json"
# A failed loop run is tried again this soon, not a whole cycle later: a
# nightly that met a GMS still booting would otherwise wait a day.
FAILED_RUN_RETRY_SECONDS = 300


def write_status(path: str, result: ReconcileResult) -> None:
    """Record the run next to the audit event, for a healthcheck or a glance.

    A file of its own next to the target, then one rename: a reader never
    sees a half-written file, and a --once run by hand and the loop never
    write through the same temporary name.
    """
    payload = {
        "run_id": result.run_id,
        "started": result.started,
        "finished": result.finished,
        "ok": result.ok,
        "counts": {
            "emitted": result.emitted,
            "retired": result.retired,
            "skipped": result.skipped,
            "failures": result.failures,
        },
        "error": result.error,
    }
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path) or ".", prefix=f"{os.path.basename(path)}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(payload, fh)
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


class Command(BaseCommand):
    help = "Re-emit every domain, tag and product into DataHub and retire what has no row."

    def add_arguments(self, parser: CommandParser) -> None:
        mode = parser.add_mutually_exclusive_group()
        mode.add_argument(
            "--once", action="store_true", help="Run one reconcile and exit non-zero if it failed (the default)."
        )
        mode.add_argument(
            "--loop",
            type=int,
            metavar="SECONDS",
            help="Run forever, one reconcile every SECONDS; a failed run is retried after at most five minutes.",
        )

    def handle(self, *args: Any, **options: Any) -> None:
        interval = options["loop"]
        if interval is not None and interval <= 0:
            raise CommandError("--loop needs a positive number of seconds")
        status_file = os.environ.get("DATAHUB_RECONCILE_STATUS_FILE") or DEFAULT_STATUS_FILE

        while True:
            result = run()
            write_status(status_file, result)
            if result.ok:
                logger.info(
                    "datahub reconcile ok (run %s): emitted %s, retired %s",
                    result.run_id,
                    result.emitted,
                    result.retired,
                )
            if interval is None:
                # One line for a failed run: the CommandError is it, nothing is logged first.
                if not result.ok:
                    raise CommandError(f"datahub reconcile failed (run {result.run_id}): {result.error}")
                return
            if not result.ok:
                logger.error("datahub reconcile failed (run %s): %s", result.run_id, result.error)
            time.sleep(interval if result.ok else min(interval, FAILED_RUN_RETRY_SECONDS))

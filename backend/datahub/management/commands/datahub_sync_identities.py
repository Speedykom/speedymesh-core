"""Mirror the Keycloak realm's users and groups into DataHub, once or forever."""

import json
import logging
import os
import tempfile
import time
from typing import Any

from django.core.management.base import BaseCommand, CommandError, CommandParser

from datahub.identity_sync import SyncResult, run

logger = logging.getLogger(__name__)

DEFAULT_STATUS_FILE = "/tmp/datahub-identity-sync-status.json"
# A failed loop run is tried again this soon, not a whole cycle later: the
# first run after a cold start often meets a Keycloak that is still booting.
FAILED_RUN_RETRY_SECONDS = 300


def write_status(path: str, result: SyncResult) -> None:
    """Record the run for the container healthcheck.

    A file of its own next to the target, then one rename: the healthcheck
    never reads a half-written file, and a --once run by hand and the loop
    never write through the same temporary name.
    """
    payload = {
        "started": result.started,
        "finished": result.finished,
        "ok": result.ok,
        "counts": {"users": result.users, "groups": result.groups, "removed": result.removed},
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
    help = "Mirror the Keycloak realm's users and groups into DataHub."

    def add_arguments(self, parser: CommandParser) -> None:
        mode = parser.add_mutually_exclusive_group()
        mode.add_argument(
            "--once", action="store_true", help="Run one sync and exit non-zero if it failed (the default)."
        )
        mode.add_argument(
            "--loop",
            type=int,
            metavar="SECONDS",
            help="Run forever, one sync every SECONDS; a failed run is retried after five minutes.",
        )

    def handle(self, *args: Any, **options: Any) -> None:
        interval = options["loop"]
        if interval is not None and interval <= 0:
            raise CommandError("--loop needs a positive number of seconds")
        client_id = os.environ.get("DATAHUB_IDENTITY_SYNC_CLIENT_ID") or ""
        client_secret = os.environ.get("DATAHUB_IDENTITY_SYNC_CLIENT_SECRET") or ""
        status_file = os.environ.get("DATAHUB_IDENTITY_SYNC_STATUS_FILE") or DEFAULT_STATUS_FILE

        while True:
            result = run(client_id, client_secret)
            write_status(status_file, result)
            if result.ok:
                logger.info(
                    "identity sync ok: %d users, %d groups, %d removed", result.users, result.groups, result.removed
                )
            if interval is None:
                # One line for a failed run: the CommandError is it, nothing is logged first.
                if not result.ok:
                    raise CommandError(f"identity sync failed: {result.error}")
                return
            if not result.ok:
                logger.error("identity sync failed: %s", result.error)
            time.sleep(interval if result.ok else min(interval, FAILED_RUN_RETRY_SECONDS))

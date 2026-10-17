"""
run the dataspace transfer worker: deliver accepted HTTP-PUSH transfers and record their outcome

Lives in `api` because that app is always installed; the dataspace app is only installed when
DATASPACE_ENABLED is on. Without it the command logs once and idles, so deployments that don't ship the
dataspace feature can run the same service harmlessly.
"""

import logging
import signal
import threading
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand

logger = logging.getLogger(__name__)

# The container health check looks at the age of this file.
HEARTBEAT_PATH = Path("/tmp/dataspace_transfer_worker.heartbeat")


def _heartbeat():
    try:
        HEARTBEAT_PATH.touch()
    except OSError:
        pass


class Command(BaseCommand):
    help = "Deliver accepted dataspace HTTP-PUSH transfers to their targets and record the outcome."

    def handle(self, *args, **options):
        stop = threading.Event()
        for signum in (signal.SIGTERM, signal.SIGINT):
            signal.signal(signum, lambda *_: stop.set())

        if "dataspace" not in settings.ENABLED_APPS:
            logger.info("dataspace transfer worker: the dataspace feature is off, nothing to do")
            while not stop.is_set():
                _heartbeat()
                stop.wait(30)
            return

        from dataspace import transfer_worker

        logger.info("dataspace transfer worker started")
        poll_seconds = settings.DATASPACE_TRANSFER_POLL_SECONDS
        while not stop.is_set():
            _heartbeat()
            try:
                worked = transfer_worker.run_once(heartbeat=_heartbeat)
            except Exception as exc:
                # One bad pass never stops the loop. Only the type is logged: the text can carry sensitive values.
                logger.error("dataspace transfer worker pass failed exception_type=%s", exc.__class__.__name__)
                worked = False
            if not worked:
                stop.wait(poll_seconds)
        logger.info("dataspace transfer worker stopped")

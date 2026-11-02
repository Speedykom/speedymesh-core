"""
end the dataspace requests a tenant sent that nobody answered in time

Lives in `api` because that app is always installed; the dataspace app is only installed when
DATASPACE_ENABLED is on. Without it the command says so and exits, so a deployment that does not ship the
dataspace feature can run it harmlessly.

By default it makes one pass and exits, which suits a scheduler. With --loop it keeps going, so it can run as its
own service next to the transfer worker.
"""

import logging
import signal
import threading

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.core.management.base import BaseCommand, CommandError

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Expire requests whose agreement was not accepted in time, and fail requests whose connector went silent."

    def add_arguments(self, parser):
        parser.add_argument("--loop", action="store_true", help="Keep running, one pass every poll interval.")

    def handle(self, *args, **options):
        if "dataspace" not in settings.ENABLED_APPS:
            self.stdout.write("The dataspace feature is off, nothing to do.")
            return

        from dataspace import outgoing_expiry

        # Refused before the first pass, so `--loop` stops with a clear message and does not log the same error
        # every few minutes, and a mistyped setting never ends a request.
        try:
            outgoing_expiry.check_settings()
        except ImproperlyConfigured as exc:
            raise CommandError(str(exc)) from None

        if not options["loop"]:
            self._pass(outgoing_expiry)
            return

        stop = threading.Event()
        for signum in (signal.SIGTERM, signal.SIGINT):
            signal.signal(signum, lambda *_: stop.set())
        while not stop.is_set():
            try:
                self._pass(outgoing_expiry)
            except Exception as exc:
                # One bad pass never stops the loop. Only the type is logged: the text can carry sensitive values.
                logger.error("outgoing request expiry pass failed exception_type=%s", exc.__class__.__name__)
            stop.wait(settings.DATASPACE_EXPIRY_POLL_SECONDS)

    def _pass(self, outgoing_expiry):
        result = outgoing_expiry.expire_overdue_requests()
        self.stdout.write(f"expired={result['expired']} failed={result['failed']}")

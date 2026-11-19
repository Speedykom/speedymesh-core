"""Check the membership credential of every organization still waiting for it (SPEED-1829).

The backend checks a new organization's credential in a background thread, which a restart loses. This makes one pass
over the organizations still waiting, so they turn active or, past the time limit, show an error. By default it makes
one pass and exits, which suits a scheduler; --loop keeps going, and says something only when it checked someone.
"""

import signal
import threading

from django.conf import settings
from django.core.management.base import BaseCommand

from tenant_mgmt import credential_settlement


class Command(BaseCommand):
    help = "Settle organizations waiting for their membership credential: activate them, or fail them past the limit."

    def add_arguments(self, parser):
        parser.add_argument("--loop", action="store_true", help="Keep running, one pass every interval.")
        parser.add_argument(
            "--interval",
            type=int,
            default=None,
            help="Seconds between passes with --loop (default: CREDENTIAL_POLL_SECONDS).",
        )

    def handle(self, *args, **options):
        if not options["loop"]:
            self.stdout.write(f"checked={credential_settlement.settle_all()}")
            return
        interval = options["interval"] or settings.CREDENTIAL_POLL_SECONDS
        stop = threading.Event()
        for signum in (signal.SIGTERM, signal.SIGINT):
            signal.signal(signum, lambda *_: stop.set())
        # Organizations that were active before SPEED-1829 are checked on this first pass only: they are not waiting, and
        # one that never gets its credential must not be asked about every few seconds for good.
        legacy = True
        while not stop.is_set():
            checked = credential_settlement.settle_all(include_legacy=legacy)
            legacy = False
            if checked:
                self.stdout.write(f"checked={checked}")
            stop.wait(interval)

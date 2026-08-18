"""
Startup gate for mandatory virus scanning
"""

from django.core.management.base import BaseCommand, CommandError

from utils.clamav import ClamAVScanError, ping_clamav


class Command(BaseCommand):
    help = "Fail if the required ClamAV virus scanner is not reachable."

    def handle(self, *args, **options):
        try:
            ping_clamav()
        except ClamAVScanError as exc:
            raise CommandError(f"ClamAV is not reachable: {exc}") from exc
        self.stdout.write(self.style.SUCCESS("ClamAV is reachable."))

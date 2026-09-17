from django.core.management.base import BaseCommand, CommandError

from data_product.cleanup import cleanup_data_product
from data_product.models import DataProductCleanup


class Command(BaseCommand):
    help = "Retry pending external cleanup for deleted data products."

    def handle(self, *args, **options):
        failures = 0
        for product_id in list(DataProductCleanup.objects.values_list("pk", flat=True)):
            try:
                cleanup_data_product(product_id)
            except Exception as exc:
                failures += 1
                self.stderr.write(f"{product_id}: {exc}")
        if failures:
            raise CommandError(f"{failures} cleanup(s) remain pending")
        self.stdout.write("All pending data product cleanups completed.")

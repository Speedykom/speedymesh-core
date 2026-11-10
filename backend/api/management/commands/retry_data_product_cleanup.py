from django.core.management.base import BaseCommand, CommandError

from data_product.cleanup import cleanup_data_product
from data_product.models import DataProductCleanup
from utils.keycloak_auth import get_keycloak_admin


class Command(BaseCommand):
    help = "Retry pending external cleanup for deleted data products."

    def add_arguments(self, parser):
        parser.add_argument(
            "--superset-user",
            help="Account whose Superset rights remove the objects of products whose owner no longer exists",
        )

    def handle(self, *args, **options):
        fallback = None
        if options.get("superset_user"):
            user_id = get_keycloak_admin().get_user_id(options["superset_user"])
            if not user_id:
                raise CommandError(f"No Keycloak user {options['superset_user']}")
            fallback = (options["superset_user"], user_id)
        failures = 0
        for product_id in list(DataProductCleanup.objects.values_list("pk", flat=True)):
            try:
                cleanup_data_product(product_id, fallback)
            except Exception as exc:
                failures += 1
                self.stderr.write(f"{product_id}: {exc}")
        if failures:
            raise CommandError(f"{failures} cleanup(s) remain pending")
        self.stdout.write("All pending data product cleanups completed.")

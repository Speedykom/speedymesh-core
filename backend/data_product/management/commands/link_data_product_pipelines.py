from django.core.management.base import BaseCommand
from django.db import transaction

from data_product.models import DataProduct
from data_product.pipeline_links import resolve_all


class Command(BaseCommand):
    help = (
        "Link data products that have no pipeline link yet to the pipeline their data_pipeline names, as the "
        "0032 migration did, for products the previous release created. Safe to run again: products that are "
        "already linked are left alone, and names that resolve to nothing stay unlinked. Pipelines named by "
        "several products are listed and skipped. A dry run unless --apply is supplied."
    )

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true", help="Write the links. Without this flag, only report.")

    def handle(self, *args, **options):
        resolved, findings = resolve_all()
        # Products already linked resolve to the pipeline they have; only the empty ones are written.
        linked = set(DataProduct.objects.filter(pipeline__isnull=False).values_list("pk", flat=True))
        plan = {product: pipeline for product, pipeline in resolved.items() if product not in linked}
        shared = sorted({f.product for f in findings if f.blocking})
        for name in shared:
            self.stdout.write(self.style.WARNING(f"{name}: names a pipeline other products name too, skipped"))
        if options["apply"]:
            with transaction.atomic():
                for product, pipeline in plan.items():
                    DataProduct.objects.filter(pk=product, pipeline__isnull=True).update(pipeline_id=pipeline)
        mode = "applied" if options["apply"] else "dry run"
        self.stdout.write(
            f"data product pipelines ({mode}): {len(plan)} {'linked' if options['apply'] else 'to link'}, "
            f"{len(shared)} skipped for sharing a pipeline"
        )

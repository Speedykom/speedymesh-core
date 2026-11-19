from collections import Counter

from django.core.management.base import BaseCommand, CommandError

from data_product.pipeline_links import EMPTY, audit_products


class Command(BaseCommand):
    help = (
        "Report Data Products whose data_pipeline name does not resolve to one of their owner's pipelines. "
        "Read-only. Exits with an error when two products name the same pipeline: a pipeline can belong "
        "to one product only, so the link migration would abort on them."
    )

    def handle(self, *args, **options):
        findings = audit_products()
        blocking = [f for f in findings if f.blocking]
        for finding in findings:
            if finding.code == EMPTY:
                continue
            style = self.style.ERROR if finding.blocking else self.style.WARNING
            self.stdout.write(style(f"{finding.product}: {finding.code} {finding.detail}".rstrip()))
        counts = Counter(f.code for f in findings)
        self.stdout.write(
            "data product pipelines: " + ", ".join(f"{counts[code]} {code}" for code in sorted(counts))
            if counts
            else "data product pipelines: nothing to report"
        )
        if blocking:
            raise CommandError(
                f"{len({f.product for f in blocking})} data product(s) share a pipeline; see the list above."
            )

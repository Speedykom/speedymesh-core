from django.core.management.base import BaseCommand, CommandError

from data_product.directory_links import audit_products


class Command(BaseCommand):
    help = (
        "Report Data Products whose stored team or owner does not match a Team or User row. "
        "Read-only. Exits with an error when any product cannot be linked."
    )

    def handle(self, *args, **options):
        findings = audit_products()
        blocking = [f for f in findings if f.blocking]
        warnings = [f for f in findings if not f.blocking]

        for finding in warnings:
            self.stdout.write(self.style.WARNING(f"{finding.product}: {finding.code} {finding.detail}".rstrip()))
        for finding in blocking:
            self.stdout.write(self.style.ERROR(f"{finding.product}: {finding.code} {finding.detail}".rstrip()))

        self.stdout.write(f"data product links: {len(blocking)} blocking, {len(warnings)} warnings")
        if blocking:
            unlinkable = len({f.product for f in blocking})
            raise CommandError(f"{unlinkable} data product(s) cannot be linked; see the list above.")

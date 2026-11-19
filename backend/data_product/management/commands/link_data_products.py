from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from data_product.directory_links import plan_links
from data_product.models import DataProduct


class Command(BaseCommand):
    help = (
        "Link data products that have no team or owner link yet to the Team and User their stored team "
        "names, as the 0029 migration did. Safe to run again: products that are already linked are left "
        "alone. Aborts without writing anything if any of them cannot be resolved. "
        "A dry run unless --apply is supplied."
    )

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true", help="Write the links. Without this flag, only report.")

    def handle(self, *args, **options):
        plan, findings = plan_links()
        blocking = [f for f in findings if f.blocking]
        for finding in blocking:
            self.stdout.write(self.style.ERROR(f"{finding.product}: {finding.code} {finding.detail}".rstrip()))
        if blocking:
            unlinkable = len({f.product for f in blocking})
            raise CommandError(
                f"{unlinkable} data product(s) cannot be linked and nothing was written; "
                "run manage.py sync_keycloak_directory and try again, or fix the list above."
            )

        mode = "applied" if options["apply"] else "dry run"
        if options["apply"]:
            with transaction.atomic():
                for pk, team, owner in plan:
                    DataProduct.objects.filter(pk=pk).update(
                        **({"team": team} if team is not None else {}),
                        **({"owner": owner} if owner is not None else {}),
                    )
        self.stdout.write(f"data product links ({mode}): {len(plan)} {'linked' if options['apply'] else 'to link'}")

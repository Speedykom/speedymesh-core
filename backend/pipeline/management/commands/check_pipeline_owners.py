from django.core.management.base import BaseCommand, CommandError

from pipeline.owner_links import owners_missing_from_the_mirror


class Command(BaseCommand):
    help = (
        "Report pipeline owners that have no User row. Read-only. "
        "Exits with an error when any exist: the pipeline owner migration would abort on them."
    )

    def handle(self, *args, **options):
        missing = owners_missing_from_the_mirror()
        for owner_id, names in missing.items():
            self.stdout.write(self.style.ERROR(f"{owner_id}: {len(names)} pipeline(s): {', '.join(names)}"))
        self.stdout.write(f"pipeline owners: {len(missing)} missing from the user mirror")
        if missing:
            raise CommandError(
                f"{len(missing)} pipeline owner(s) have no User row; run sync_keycloak_directory or fix the owners."
            )

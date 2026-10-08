import logging

from django.core.management.base import BaseCommand, CommandError

from utils.keycloak_auth import get_all_orgs
from utils.keycloak_directory_sync import (
    EmptyDirectoryError,
    SyncAlreadyRunning,
    directory_sync_lock,
    sync_organizations,
)

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = (
        "Copy the Keycloak directory into the application database and repair drift. "
        "Keycloak stays the source of truth: local rows are created or renamed to match, "
        "and rows whose Keycloak object no longer exists are removed.\n\n"
        "Today this covers organizations (top-level Keycloak groups, Governance Group "
        "excluded). Idempotent, so it doubles as the backfill for organizations that "
        "existed before the local table did. Nothing runs it on a schedule yet; run it by "
        "hand after deploy.\n\n"
        "Only one run works at a time: a run that finds another in progress reports it "
        "and exits successfully without doing anything. Exits non-zero when Keycloak "
        "cannot be reached, or when it returns no organizations while some are mirrored "
        "locally (nothing is removed in that case)."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Report what would change without writing to the database.",
        )

    def handle(self, *args, **options):
        dry_run = options["dry_run"]
        try:
            # Keycloak is read under the lock, so the snapshot is never older
            # than what another run already wrote.
            with directory_sync_lock():
                try:
                    organizations = get_all_orgs()
                except Exception as error:
                    logger.exception("sync_keycloak_directory could not read organizations from Keycloak")
                    raise CommandError(f"Keycloak could not be reached: {error}") from error

                report = sync_organizations(organizations, dry_run=dry_run)
        except SyncAlreadyRunning:
            self.stdout.write("skipped: another sync_keycloak_directory run is in progress")
            return
        except EmptyDirectoryError as error:
            logger.error("sync_keycloak_directory stopped: %s", error)
            raise CommandError(str(error)) from error

        self.stdout.write(f"organizations{' (dry run)' if dry_run else ''}: {report.summary()}")

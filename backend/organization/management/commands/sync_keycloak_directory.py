import functools
import logging

from django.core.management.base import BaseCommand, CommandError

from utils.keycloak_auth import (
    IncompleteUserReadError,
    UserConfirmationError,
    confirm_users_gone,
    get_all_orgs,
    get_all_users,
)
from utils.keycloak_directory_sync import (
    EmptyDirectoryError,
    SyncAlreadyRunning,
    directory_sync_lock,
    sync_organizations,
    sync_users,
)

logger = logging.getLogger(__name__)

# name -> (read from Keycloak, write to the database). Run in this order.
PASSES = {
    "organizations": (get_all_orgs, sync_organizations),
    "users": (get_all_users, functools.partial(sync_users, confirm_gone=confirm_users_gone)),
}


class Command(BaseCommand):
    help = (
        "Copy the Keycloak directory into the application database and repair drift. "
        "Keycloak stays the source of truth: local rows are created or updated to match, "
        "and rows whose Keycloak object no longer exists are removed.\n\n"
        "Covers organizations (top-level Keycloak groups, Governance Group excluded) and "
        "users (client service accounts excluded). Idempotent, so it doubles as the backfill "
        "for objects that existed before the local tables did. Nothing runs it on a schedule "
        "yet; run it by hand after deploy.\n\n"
        "Only one run works at a time: a run that finds another in progress reports it "
        "and exits successfully without doing anything. All passes run in one transaction, "
        "so a run that stops writes nothing. Exits non-zero when Keycloak cannot be reached, "
        "or when it returns no organizations or no users while some are mirrored locally "
        "(nothing is removed in that case), or when the users it returns do not match its "
        "own user count before and after the read, or when a user missing from the read still "
        "exists in Keycloak (users were added or removed during it; nothing is changed, run it "
        "again). Each user about to be removed is checked with Keycloak first, also in a dry run, "
        "and a Keycloak that cannot answer that check stops the run too."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Report what would change without writing to the database.",
        )
        parser.add_argument(
            "--only",
            choices=sorted(PASSES),
            help="Run a single pass instead of all of them.",
        )

    def handle(self, *args, **options):
        dry_run = options["dry_run"]
        names = [options["only"]] if options["only"] else list(PASSES)
        reports = []
        try:
            # Keycloak is read under the lock, so the snapshot is never older
            # than what another run already wrote. Every pass shares the lock and
            # its transaction, so a pass that stops the run rolls back the others.
            with directory_sync_lock():
                for name in names:
                    fetch, sync = PASSES[name]
                    try:
                        records = fetch()
                    except IncompleteUserReadError as error:
                        logger.error("sync_keycloak_directory stopped: %s", error)
                        raise CommandError(
                            f"The read of {name} from Keycloak was incomplete, so nothing was changed: {error}"
                        ) from error
                    except Exception as error:
                        logger.exception("sync_keycloak_directory could not read %s from Keycloak", name)
                        raise CommandError(f"Keycloak could not be reached while reading {name}: {error}") from error
                    try:
                        reports.append((name, sync(records, dry_run=dry_run)))
                    except IncompleteUserReadError as error:
                        logger.error("sync_keycloak_directory stopped: %s", error)
                        raise CommandError(
                            f"The read of {name} from Keycloak was incomplete, so nothing was changed: {error}"
                        ) from error
                    except UserConfirmationError as error:
                        logger.exception("sync_keycloak_directory could not confirm removals of %s", name)
                        raise CommandError(
                            f"Keycloak could not be reached while confirming removals of {name}: {error}"
                        ) from error
        except SyncAlreadyRunning:
            self.stdout.write("skipped: another sync_keycloak_directory run is in progress")
            return
        except EmptyDirectoryError as error:
            logger.error("sync_keycloak_directory stopped: %s", error)
            raise CommandError(str(error)) from error

        # Printed only after the transaction commits, so the output never
        # reports writes that a later pass rolled back.
        for name, report in reports:
            self.stdout.write(f"{name}{' (dry run)' if dry_run else ''}: {report.summary()}")

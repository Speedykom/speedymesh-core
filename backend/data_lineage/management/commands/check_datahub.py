"""
Verify the backend's DataHub credential.
"""

import os

from django.core.management.base import BaseCommand, CommandError

from data_lineage.datahub_client import (
    DataHubAuthError,
    DataHubClient,
    DataHubNotConfigured,
    DataHubUnavailable,
    reset_token_cache,
)


def _enabled() -> bool:
    return (os.environ.get("DATAHUB_ENABLED") or "0").strip().lower() in ("1", "true", "yes", "on")


class Command(BaseCommand):
    help = "Check that the backend can authenticate against DataHub GMS."

    def add_arguments(self, parser):
        parser.add_argument(
            "--require-enabled",
            action="store_true",
            help="Fail when DATAHUB_ENABLED is off instead of skipping the check.",
        )

    def handle(self, *args, **options):
        if not _enabled() and not options["require_enabled"]:
            self.stdout.write("DataHub is disabled (DATAHUB_ENABLED=0); skipping credential check.")
            return

        reset_token_cache()
        client = DataHubClient()

        try:
            username = client.whoami()
        except DataHubNotConfigured as exc:
            raise CommandError(f"DATAHUB_CREDENTIAL_NOT_CONFIGURED: {exc}") from exc
        except DataHubAuthError as exc:
            raise CommandError(
                "DATAHUB_CREDENTIAL_REJECTED: DataHub GMS refused the backend's credential. "
                "DATAHUB_TOKEN_GMS is issued by, and validated against, one DataHub instance, so "
                "it does not survive a rebuild from empty volumes. Either clear it and set "
                "DATAHUB_SYSTEM_CLIENT_ID / DATAHUB_SYSTEM_CLIENT_SECRET so the backend mints its "
                f"own the way the ingestion container does, or paste a token from this instance. ({exc})"
            ) from exc
        except DataHubUnavailable as exc:
            raise CommandError(
                f"DATAHUB_UNREACHABLE: could not reach GMS at {client.base_url or '(unset)'}: {exc}"
            ) from exc

        if not username:
            raise CommandError(
                "DATAHUB_CREDENTIAL_UNVERIFIED: GMS answered without naming the authenticated user; "
                "the credential cannot be confirmed."
            )

        self.stdout.write(f"DataHub credential OK: GMS resolves it to '{username}'.")

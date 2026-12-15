"""Daily check that Core's audit rows and AI Governance's call events cover the same assistant calls.

    python manage.py mcp_check_call_ledger --ledger-file counts.json [--date 2026-11-11] [--threshold 0.005]

Exit 0 when within the threshold, 2 when over it, 1 when the check could not run.
See ``mcp.ledger_check`` for the comparison contract.
"""

import json
from datetime import datetime, timezone

from django.core.management.base import BaseCommand, CommandError

from mcp import ledger_check


class Command(BaseCommand):
    help = "Compare Core's MCP audit rows with AI Governance's call events, per parent request id."

    def add_arguments(self, parser):
        parser.add_argument("--date", help="UTC day to check as YYYY-MM-DD (default: yesterday).")
        parser.add_argument("--ledger-file", required=True, help="JSON {parent request id: call event count}.")
        parser.add_argument("--threshold", type=float, default=ledger_check.THRESHOLD)

    def handle(self, *args, **options):
        day = None
        if options["date"]:
            try:
                day = datetime.strptime(options["date"], "%Y-%m-%d").replace(tzinfo=timezone.utc)
            except ValueError as exc:
                raise CommandError("--date must be YYYY-MM-DD") from exc
        if not 0 <= options["threshold"] <= 1:
            raise CommandError("--threshold must be between 0 and 1")
        start, end = ledger_check.day_window(day)
        try:
            report = ledger_check.check(
                ledger_check.JsonLedgerSource(options["ledger_file"]),
                start=start,
                end=end,
                threshold=options["threshold"],
            )
        except (OSError, ValueError) as exc:
            raise CommandError(f"the check could not run: {exc}") from exc
        self.stdout.write(json.dumps(report.as_dict(), indent=2))
        if not report.ok:
            raise SystemExit(2)

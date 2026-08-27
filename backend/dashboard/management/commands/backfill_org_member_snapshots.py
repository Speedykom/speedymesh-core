import logging
from datetime import date

from django.core.management.base import BaseCommand

from utils.keycloak_auth import get_keycloak_admin
from dashboard.models import MonthlyOrgSnapshot

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = (
        "Backfill MonthlyOrgSnapshot.member_count for snapshots taken before "
        "SPEED-570, which changed the live count to exclude disabled users. "
        "Without this, the member trend shows an artificial drop at the "
        "deployment month: older snapshots counted every member, newer ones "
        "count active members only. Keycloak keeps no history of past "
        "enabled/disabled status, so this approximates each snapshot by "
        "subtracting the org's CURRENTLY disabled members from every one of "
        "its historical snapshots. This is imperfect for a member disabled "
        "or added partway through the snapshotted period, but removes the "
        "false cliff for the common case.\n\n"
        "Idempotent: it only touches rows still flagged counts_disabled_users="
        "True, and clears that flag on every row it corrects, so re-running "
        "it is a safe no-op. Use --dry-run first, then --yes to apply."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            '--dry-run',
            action='store_true',
            help="Print what would change without writing to the database.",
        )
        parser.add_argument(
            '--yes',
            action='store_true',
            help="Confirm you understand this is not idempotent and want to write changes.",
        )

    def handle(self, *args, **options):
        dry_run = options['dry_run']
        if not dry_run and not options['yes']:
            self.stderr.write(self.style.ERROR(
                "Refusing to run without --dry-run or --yes. Preview first "
                "with --dry-run, then re-run with --yes to apply."
            ))
            return
        keycloak_admin = get_keycloak_admin()

        # order_by() clears the model's default ordering (org_id, year, month) —
        # otherwise Postgres keeps year/month in the query alongside DISTINCT,
        # and this returns one "distinct" org_id per (org_id, year, month)
        # combination instead of truly distinct org_ids.
        org_ids = list(
            MonthlyOrgSnapshot.objects.order_by().values_list('org_id', flat=True).distinct()
        )
        if not org_ids:
            self.stdout.write("No MonthlyOrgSnapshot rows found; nothing to backfill.")
            return

        changed = 0
        for org_id in org_ids:
            try:
                disabled_count = self._count_disabled_members(keycloak_admin, org_id)
            except Exception as e:
                logger.warning(f"Skipping org {org_id}: could not resolve Keycloak members ({e})")
                continue

            if disabled_count == 0:
                continue

            # The current month's row is re-computed with the new active-only
            # logic on every dashboard load (see OrgDashboardMonthlyStatsView)
            # and already has counts_disabled_users=False, so this filter
            # naturally skips it — as well as any row a previous run of this
            # command already corrected, which is what makes re-running safe.
            today = date.today()
            historical = MonthlyOrgSnapshot.objects.filter(
                org_id=org_id, counts_disabled_users=True
            ).exclude(year=today.year, month=today.month)
            for snap in historical:
                adjusted = max(0, snap.member_count - disabled_count)
                self.stdout.write(
                    f"org={org_id} {snap.year}-{snap.month:02d}: "
                    f"member_count {snap.member_count} -> {adjusted}"
                )
                changed += 1
                if not dry_run:
                    snap.member_count = adjusted
                    snap.counts_disabled_users = False
                    snap.save(update_fields=['member_count', 'counts_disabled_users'])

        if dry_run:
            self.stdout.write(self.style.WARNING(f"Dry run — {changed} row(s) would change, none written."))
        else:
            self.stdout.write(self.style.SUCCESS(f"Backfill complete — {changed} row(s) updated."))

    def _count_disabled_members(self, keycloak_admin, org_id):
        disabled_ids = set()

        def _track(m):
            if not m.get('enabled', False):
                disabled_ids.add(str(m['id']))

        for m in keycloak_admin.get_group_members(org_id):
            _track(m)

        full_org = keycloak_admin.get_group(org_id)
        for stub in full_org.get('subGroups', []):
            for m in keycloak_admin.get_group_members(stub['id']):
                _track(m)

        return len(disabled_ids)

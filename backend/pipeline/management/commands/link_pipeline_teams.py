from django.core.management.base import BaseCommand
from django.db import transaction

from pipeline.models import Pipeline
from pipeline.team_links import plan_team_links


class Command(BaseCommand):
    help = (
        "Set the team of pipelines that have none to their owner's team, as the 0006 migration did, for "
        "pipelines the previous release created. Safe to run again: pipelines that have a team are left "
        "alone, and so are owners with no team. Owners with several teams are listed and skipped, never "
        "guessed. A dry run unless --apply is supplied."
    )

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true", help="Write the teams. Without this flag, only report.")

    def handle(self, *args, **options):
        plan, several = plan_team_links()
        for owner_id, names in several:
            self.stdout.write(
                self.style.WARNING(f"{owner_id}: several teams, skipped: {len(names)} pipeline(s): {', '.join(names)}")
            )
        if options["apply"]:
            with transaction.atomic():
                for pk, team in plan:
                    Pipeline.objects.filter(pk=pk, team__isnull=True).update(team=team)
        mode = "applied" if options["apply"] else "dry run"
        self.stdout.write(
            f"pipeline teams ({mode}): {len(plan)} {'linked' if options['apply'] else 'to link'}, "
            f"{sum(len(names) for _, names in several)} skipped for several teams"
        )

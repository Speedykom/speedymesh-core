from django.core.management.base import BaseCommand, CommandError

from pipeline.team_links import audit_owners


class Command(BaseCommand):
    help = (
        "Report pipeline owners that have no team or several teams. Read-only. Exits with an error "
        "when an owner has several teams: the pipeline team migration would abort on them."
    )

    def handle(self, *args, **options):
        findings = audit_owners()
        blocking = [f for f in findings if f.blocking]
        for finding in findings:
            style = self.style.ERROR if finding.blocking else self.style.WARNING
            self.stdout.write(
                style(
                    f"{finding.owner_id}: {finding.code}: {len(finding.pipelines)} pipeline(s): {', '.join(finding.pipelines)}"
                )
            )
        self.stdout.write(f"pipeline teams: {len(blocking)} blocking, {len(findings) - len(blocking)} warnings")
        if blocking:
            raise CommandError(f"{len(blocking)} pipeline owner(s) have several teams; see the list above.")

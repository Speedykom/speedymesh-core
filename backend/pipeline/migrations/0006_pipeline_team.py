"""Add ``Pipeline.team``, the owner's team, and fill it for the existing pipelines.

An owner with exactly one current team (a ``TeamMembership`` in a ``Team``, both
not marked ``missing_since`` by the sync) gives that team to all their pipelines. An owner with no team (an
organization admin, a removed team admin) leaves them empty. An owner with several teams
cannot be resolved without guessing, so the migration aborts with the list and writes nothing
(``manage.py check_pipeline_teams`` reports the same list ahead of time).

The column is nullable and has no default, so the previous release can still insert
pipelines during a deploy overlap; ``manage.py link_pipeline_teams`` fills the ones it makes.
"""

import django.db.models.deletion
from django.db import migrations, models


def link_teams(apps, schema_editor):
    Pipeline = apps.get_model("pipeline", "Pipeline")
    Membership = apps.get_model("team", "TeamMembership")
    Team = apps.get_model("team", "Team")

    owners = {}
    for owner_id in Pipeline.objects.values_list("owner_id", flat=True).distinct():
        owners[owner_id] = []
    for user_id, team_id in Membership.objects.filter(
        user_id__in=list(owners), missing_since__isnull=True, team__missing_since__isnull=True
    ).values_list("user_id", "team_id"):
        owners[user_id].append(team_id)

    several = {owner: teams for owner, teams in owners.items() if len(teams) > 1}
    if several:
        lines = []
        for owner in sorted(several, key=str):
            names = ", ".join(Team.objects.filter(pk__in=several[owner]).order_by("name").values_list("name", flat=True))
            lines.append(f"{owner}: {len(several[owner])} teams: {names}")
        raise RuntimeError(
            f"{len(several)} pipeline owner(s) have several teams, so no team can be chosen for their pipelines; "
            "fix their membership in Keycloak and run the migration again "
            "(see manage.py check_pipeline_teams):\n" + "\n".join(lines)
        )

    for owner, teams in owners.items():
        if teams:
            Pipeline.objects.filter(owner_id=owner).update(team_id=teams[0])


class Migration(migrations.Migration):
    dependencies = [
        ("team", "0002_directory_missing_since"),
        ("pipeline", "0005_pipeline_owner_link"),
    ]

    operations = [
        migrations.AddField(
            model_name="pipeline",
            name="team",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="pipelines",
                to="team.team",
            ),
        ),
        migrations.RunPython(link_teams, migrations.RunPython.noop),
    ]

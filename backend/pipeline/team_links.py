"""A pipeline's team is its owner's team, read from the local ``TeamMembership`` rows.

Users have one team in practice but nothing enforces it: the team admin reassignment adds a
user to a team without taking them out of another, and Keycloak can be edited directly. So a
lookup says how many teams there are instead of picking one.
"""

import logging
from collections import defaultdict
from dataclasses import dataclass

from django.db import connection
from django.db.models import Count

from team.models import Team, TeamMembership

logger = logging.getLogger(__name__)

NO_TEAM = "no_team"
SEVERAL_TEAMS = "several_teams"

SEVERAL_TEAMS_MESSAGE = (
    "Your account belongs to several teams, so the pipeline cannot be given a team. "
    "Ask an administrator to remove you from the extra teams."
)


@dataclass(frozen=True)
class TeamLookup:
    team: Team | None
    count: int

    @property
    def resolved(self) -> bool:
        return self.team is not None


def team_for_user(user_id) -> TeamLookup:
    """The team ``user_id`` belongs to: ``team`` is set only when there is exactly one.

    Memberships and teams the sync has marked ``missing_since`` are ignored, like the sync's own
    readers: a team Keycloak no longer has is not one the owner can be put in."""
    memberships = list(
        TeamMembership.objects.filter(
            user_id=user_id, missing_since__isnull=True, team__missing_since__isnull=True
        ).select_related("team")[:2]
    )
    if len(memberships) == 1:
        return TeamLookup(memberships[0].team, 1)
    return TeamLookup(None, len(memberships))


@dataclass(frozen=True)
class OwnerFinding:
    owner_id: object
    code: str
    pipelines: tuple

    @property
    def blocking(self) -> bool:
        return self.code == SEVERAL_TEAMS


def audit_owners():
    """One finding per pipeline owner that has no team or several teams.

    Reads ``owner_id`` directly, so it works before and after ``Pipeline.team`` exists. An owner
    with several teams blocks the ``pipeline`` team migration. One with none leaves their
    pipelines without a team, which does not block until the column is made required."""
    with connection.cursor() as cursor:
        cursor.execute("SELECT owner_id, name FROM pipeline_pipeline ORDER BY owner_id, name")
        names = defaultdict(list)
        for owner_id, name in cursor.fetchall():
            names[owner_id].append(name)
    counts = {
        owner_id: count
        for owner_id, count in TeamMembership.objects.filter(
            user_id__in=list(names), missing_since__isnull=True, team__missing_since__isnull=True
        )
        .values_list("user_id")
        .annotate(count=Count("team_id"))
    }
    findings = []
    for owner_id, pipelines in names.items():
        count = counts.get(owner_id, 0)
        if count != 1:
            findings.append(OwnerFinding(owner_id, NO_TEAM if count == 0 else SEVERAL_TEAMS, tuple(pipelines)))
    return findings


def plan_team_links():
    """``[(pipeline_pk, team)]`` for pipelines with no team whose owner has exactly one, and the
    owners with several teams (``[(owner_id, [pipeline names])]``) that cannot be linked."""
    from .models import Pipeline

    plan, several = [], {}
    resolved = {}
    for pipeline in (
        Pipeline.objects.filter(team__isnull=True).order_by("owner_id", "name").only("id", "name", "owner_id")
    ):
        if pipeline.owner_id not in resolved:
            resolved[pipeline.owner_id] = team_for_user(pipeline.owner_id)
        lookup = resolved[pipeline.owner_id]
        if lookup.resolved:
            plan.append((pipeline.pk, lookup.team))
        elif lookup.count > 1:
            several.setdefault(pipeline.owner_id, []).append(pipeline.name)
    return plan, sorted(several.items(), key=lambda item: str(item[0]))

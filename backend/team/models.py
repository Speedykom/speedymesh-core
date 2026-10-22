from django.db import models
from django.utils import timezone


class Team(models.Model):
    """Local copy of a Keycloak team (a subgroup of an organization group).

    Keycloak stays the source of truth. Rows are written by
    ``utils.keycloak_directory_sync`` when the app creates or changes a team
    and by ``manage.py sync_keycloak_directory`` for everything else, never
    edited by hand. The primary key is the Keycloak group id, so anything that
    already carries a team id (the ``team`` JSON on Data Products) can point
    here later without a data rewrite.

    Deleting an organization deletes its teams, as Keycloak does with the
    subgroups of a group.
    """

    id = models.UUIDField(primary_key=True, editable=False)
    organization = models.ForeignKey("organization.Organization", on_delete=models.CASCADE, related_name="teams")
    name = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    synced_at = models.DateTimeField(default=timezone.now)
    missing_since = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["organization", "name"], name="team_unique_name_per_organization"),
        ]

    def __str__(self):
        return self.name


class TeamMembership(models.Model):
    """A user's membership of a team, with their role on that team.

    The role is per team, unlike Keycloak's realm roles, which are global to the
    user: ``team_admin`` when the team's ``team_admin`` group attribute names this
    user, otherwise ``member``.
    """

    ROLE_TEAM_ADMIN = "team_admin"
    ROLE_MEMBER = "member"
    ROLE_CHOICES = [
        (ROLE_TEAM_ADMIN, "Team admin"),
        (ROLE_MEMBER, "Member"),
    ]

    team = models.ForeignKey(Team, on_delete=models.CASCADE, related_name="memberships")
    user = models.ForeignKey("users.User", on_delete=models.CASCADE, related_name="team_memberships")
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default=ROLE_MEMBER)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    synced_at = models.DateTimeField(default=timezone.now)
    missing_since = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["team_id", "user_id"]
        constraints = [
            models.UniqueConstraint(fields=["team", "user"], name="team_membership_unique_user_per_team"),
        ]

    def __str__(self):
        return f"{self.user_id} in {self.team_id} as {self.role}"

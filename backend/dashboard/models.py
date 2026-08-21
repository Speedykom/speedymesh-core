from django.db import models


class MonthlyPlatformSnapshot(models.Model):
    """
    Stores monthly snapshots of platform-wide org and user counts.
    Updated live each time the monthly-stats endpoint is called for the current month.
    Products are derived from audit logs, so not stored here.
    """

    year = models.PositiveSmallIntegerField()
    month = models.PositiveSmallIntegerField()  # 1-12
    org_count = models.PositiveIntegerField(default=0)
    user_count = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "monthly_platform_snapshot"
        unique_together = ("year", "month")
        ordering = ["year", "month"]

    def __str__(self):
        return f"{self.year}-{self.month:02d}: orgs={self.org_count}, users={self.user_count}"


class MonthlyOrgSnapshot(models.Model):
    org_id = models.CharField(max_length=255)
    year = models.PositiveSmallIntegerField()
    month = models.PositiveSmallIntegerField()
    team_count = models.PositiveIntegerField(default=0)
    member_count = models.PositiveIntegerField(default=0)
    invitation_count = models.PositiveIntegerField(default=0)
    # False once member_count is computed/backfilled to exclude disabled users
    # (SPEED-570). Defaults True so every pre-existing row is honestly marked
    # as "counted everyone" — lets the API flag the exact month the member
    # trend's definition changed, instead of presenting old and new counts as
    # if they were always measured the same way.
    counts_disabled_users = models.BooleanField(default=True)

    class Meta:
        db_table = "monthly_org_snapshot"
        unique_together = ("org_id", "year", "month")
        ordering = ["org_id", "year", "month"]

    def __str__(self):
        return f"{self.org_id} {self.year}-{self.month:02d}: teams={self.team_count}, members={self.member_count}"

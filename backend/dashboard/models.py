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
        db_table = 'monthly_platform_snapshot'
        unique_together = ('year', 'month')
        ordering = ['year', 'month']

    def __str__(self):
        return f"{self.year}-{self.month:02d}: orgs={self.org_count}, users={self.user_count}"

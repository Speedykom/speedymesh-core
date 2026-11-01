"""Whether a tenant's submitted publications go through team review first.

The tenant's organization admin switches it on or off (SPEED-1259); the
team-review endpoint (SPEED-1274) reads it only through
``team_review_enabled``, whose name and signature were agreed with that
ticket.
"""

from .models import TEAM_REVIEW_ENABLED_BY_DEFAULT, TenantTeamReviewSetting


def team_review_enabled(tenant) -> bool:
    """True when ``tenant``'s submitted drafts go to the owning team's admin first.

    False sends a submitted draft straight to organization review.
    Organization review itself can never be switched off (ADR 2026-09-24 §4).
    A tenant with no stored setting reads as on.
    """
    enabled = (
        TenantTeamReviewSetting.objects.filter(tenant=tenant).values_list("team_review_enabled", flat=True).first()
    )
    return TEAM_REVIEW_ENABLED_BY_DEFAULT if enabled is None else enabled

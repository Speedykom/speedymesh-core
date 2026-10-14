"""Whether a tenant's submitted publications go through team review first.

SPEED-1259 stores the tenant's choice and owns this function. Until that lands,
no tenant has stored one, and a tenant with no stored choice has team review ON
(the default the ADR and both tickets agree on), so every tenant is reported as
on. SPEED-1259 replaces this body with the lookup; the name, the signature and
the call site in ``views._next_status_after_submit`` stay as they are.
"""


def team_review_enabled(tenant) -> bool:
    """True when ``tenant``'s submitted drafts go to the owning team's admin first.

    False sends a submitted draft straight to organization review. Organization
    review itself can never be switched off (ADR 2026-09-24 §4).
    """
    return True

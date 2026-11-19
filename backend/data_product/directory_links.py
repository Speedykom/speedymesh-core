"""Check that each Data Product's stored team and owner match the Keycloak mirror.

A product's team is stored as JSON (``{id, name, members}``) and its organization
as the organization's name, in the columns ``legacy_columns`` reads. Every product
has to resolve to a ``Team`` and a ``User`` row to be linked. ``audit_products``
reports the ones that don't; nothing here writes.
"""

from dataclasses import dataclass
from uuid import UUID

from team.models import Team
from users.models import User

from . import legacy_columns

# The product cannot be linked until these are fixed.
NO_TEAM_ID = "no_team_id"
INVALID_TEAM_ID = "invalid_team_id"
TEAM_NOT_FOUND = "team_not_found"
NO_OWNER = "no_owner"
INVALID_OWNER_ID = "invalid_owner_id"
OWNER_NOT_FOUND = "owner_not_found"

# The product can be linked, but the stored JSON holds something the link drops.
EXTRA_MEMBERS = "extra_members"
ORGANIZATION_MISMATCH = "organization_mismatch"

BLOCKING = (NO_TEAM_ID, INVALID_TEAM_ID, TEAM_NOT_FOUND, NO_OWNER, INVALID_OWNER_ID, OWNER_NOT_FOUND)


@dataclass(frozen=True)
class Finding:
    product: str
    code: str
    detail: str = ""

    @property
    def blocking(self) -> bool:
        return self.code in BLOCKING


def _uuid(value):
    try:
        return UUID(str(value))
    except (ValueError, AttributeError, TypeError):
        return None


def _resolve(product, teams, users):
    """The Team and User the product's stored JSON names (``None`` where it does not
    resolve), and a finding for each problem with it."""
    stored = product.team if isinstance(product.team, dict) else {}
    members = [m for m in stored.get("members") or [] if isinstance(m, dict)]
    owners = [m for m in members if m.get("role") == "owner" and m.get("id")]
    findings: list[Finding] = []

    raw_team_id = stored.get("id")
    team = None
    if not raw_team_id:
        findings.append(Finding(product.name, NO_TEAM_ID))
    elif _uuid(raw_team_id) is None:
        findings.append(Finding(product.name, INVALID_TEAM_ID, str(raw_team_id)))
    else:
        team = teams.get(_uuid(raw_team_id))
        if team is None:
            findings.append(Finding(product.name, TEAM_NOT_FOUND, str(raw_team_id)))

    owner = None
    if not owners:
        findings.append(Finding(product.name, NO_OWNER))
    else:
        raw_owner_id = owners[0]["id"]
        if _uuid(raw_owner_id) is None:
            findings.append(Finding(product.name, INVALID_OWNER_ID, str(raw_owner_id)))
        else:
            owner = users.get(_uuid(raw_owner_id))
            if owner is None:
                findings.append(Finding(product.name, OWNER_NOT_FOUND, str(raw_owner_id)))

    if len(members) > 1:
        findings.append(Finding(product.name, EXTRA_MEMBERS, f"{len(members)} members stored"))
    if team is not None and product.organization != team.organization.name:
        detail = f"stored {product.organization!r}, team's is {team.organization.name!r}"
        findings.append(Finding(product.name, ORGANIZATION_MISMATCH, detail))
    return team, owner, findings


def _directory():
    teams = {team.id: team for team in Team.objects.select_related("organization")}
    # Only the id: the check also runs before the migration that adds users_user.missing_since.
    users = {user.id: user for user in User.objects.only("id")}
    return teams, users


def audit_products() -> list[Finding]:
    """Return one finding per problem, across every Data Product."""
    teams, users = _directory()
    findings: list[Finding] = []
    for product in legacy_columns.rows():
        findings.extend(_resolve(product, teams, users)[2])
    return findings


def plan_links():
    """What linking would write, for the products whose team or owner link is still empty.

    Returns ``(plan, findings)``: ``plan`` is ``[(product id, Team or None, User or None)]``
    with only the links that are empty, and ``findings`` are the problems of those products.
    Products that are already linked are not looked at."""
    teams, users = _directory()
    plan = []
    findings: list[Finding] = []
    for product in legacy_columns.rows():
        if product.team_id is not None and product.owner_id is not None:
            continue
        team, owner, found = _resolve(product, teams, users)
        findings.extend(found)
        plan.append(
            (product.pk, team if product.team_id is None else None, owner if product.owner_id is None else None)
        )
    return plan, findings

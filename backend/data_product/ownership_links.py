"""The Team and User rows a new Data Product points at.

The create views have already checked against Keycloak that the caller belongs to
the team. The local rows normally exist already; when the directory sync has not
caught up (a team or account created in Keycloak since its last run) the team is
mirrored first, which also creates its members, the owner included. A product whose
team or owner row still cannot be found is not created: without the links its owner
is denied on it and it drops out of "My products", so the create views answer 503
(``UNLINKED_MESSAGE``) and the caller retries once the directory is reachable.
"""

import logging
from uuid import UUID

from team.models import Team
from users.models import User
from utils.keycloak_directory_sync import mirror_team

logger = logging.getLogger(__name__)

UNLINKED_MESSAGE = "Your team or account could not be verified. Try again shortly."


def _uuid(value):
    try:
        return UUID(str(value))
    except ValueError:
        return None


def link_kwargs(team_id, owner_id, get_admin) -> dict:
    """``team`` and ``owner`` for a new product; ``None`` for a row that cannot be found.

    ``get_admin`` returns the Keycloak admin client, called only if a row is missing."""
    team_pk, owner_pk = _uuid(team_id), _uuid(owner_id)
    if team_pk is None or owner_pk is None:
        return {"team": None, "owner": None}
    team = Team.objects.filter(pk=team_pk).first()
    owner = User.objects.filter(pk=owner_pk).first()
    if team is None or owner is None:
        try:
            mirror_team(get_admin(), team_id)
        except Exception as error:
            logger.warning("Could not mirror team %s for a new data product: %s", team_id, type(error).__name__)
        team = team or Team.objects.filter(pk=team_pk).first()
        owner = owner or User.objects.filter(pk=owner_pk).first()
    return {"team": team, "owner": owner}


def is_unlinked(links) -> bool:
    """True when ``link_kwargs`` could not find the team or the owner."""
    return links["team"] is None or links["owner"] is None

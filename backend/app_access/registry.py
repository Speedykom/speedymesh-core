"""The apps whose roles the portal can grant: a fixed list from configuration.

An entry names the one destination the relay may call, the relay client it
exchanges for, the audience that token is limited to, and the exact routes it
may use. None of it comes from a request: a request names an app by its id and
nothing else.
"""

from dataclasses import dataclass
from types import MappingProxyType

from django.conf import settings


@dataclass(frozen=True)
class Route:
    method: str
    path: str  # relative to the app's address; "{id}" is the only placeholder


@dataclass(frozen=True)
class AppEntry:
    app_id: str
    label: str
    base_url: str
    relay_client_id: str
    relay_client_secret: str
    audience: str
    routes: "MappingProxyType[str, Route]"


# The app-access contract ADHMAT accepts the relay client on (ADHMAT ADR 0007
# section 9): the role catalogue (api/v1/app/roles), the grants of the caller's tenant, grant
# create and revoke, and the list of tenant admins. Nothing else is reachable.
ADHMAT_ROUTES = MappingProxyType(
    {
        "catalogue": Route("GET", "api/v1/app/roles"),
        "grants": Route("GET", "api/role-grants"),
        "grant": Route("POST", "api/role-grants"),
        "revoke": Route("DELETE", "api/role-grants/{id}"),
        "tenant_admins": Route("GET", "api/v1/app/tenant-admins"),
    }
)


def configured_apps():
    """The apps the relay is configured for, by id. Empty while it is off."""
    apps = {}
    if (
        settings.APP_ACCESS_ADHMAT_URL
        and settings.APP_ACCESS_ADHMAT_RELAY_CLIENT_SECRET
        and settings.APP_ACCESS_ADHMAT_RELAY_CLIENT_ID
        and settings.APP_ACCESS_ADHMAT_AUDIENCE
    ):
        apps["adhmat"] = AppEntry(
            app_id="adhmat",
            label="ADHMAT",
            base_url=settings.APP_ACCESS_ADHMAT_URL,
            relay_client_id=settings.APP_ACCESS_ADHMAT_RELAY_CLIENT_ID,
            relay_client_secret=settings.APP_ACCESS_ADHMAT_RELAY_CLIENT_SECRET,
            audience=settings.APP_ACCESS_ADHMAT_AUDIENCE,
            routes=ADHMAT_ROUTES,
        )
    return apps

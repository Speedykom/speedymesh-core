"""Mirror the Keycloak realm's users and groups into DataHub.

The sync is the only writer of people in DataHub (ADR 2026-10-06, section 5).
It reads the realm through the `datahub-identity-sync` service account, which
can list users and groups and nothing else, and writes corpusers, corpGroups
and memberships through the GMS writer. A user that left Keycloak is marked
removed, never erased; a group that left Keycloak stays. Only the username,
the name, the email, the group names, the memberships and the active flag
leave Keycloak: no subject id, no attributes, no credentials.
"""

import logging
import re
import unicodedata
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Dict, List, Optional, Set, Tuple

from django.conf import settings
from keycloak import KeycloakAdmin, KeycloakOpenIDConnection
from keycloak.exceptions import KeycloakAuthenticationError, KeycloakConnectionError, KeycloakError

from data_lineage.datahub_client import DataHubAuthError, DataHubError
from datahub.gms import EMITTER_MARKER_KEY, EMITTER_MARKER_VALUE, GmsWriter, with_marker
from utils.usernames import is_reserved_username

logger = logging.getLogger(__name__)

# The realm role (keycloak/realm/features/datahub.json) that lets a person into DataHub.
DATAHUB_ROLE = "datahub_user"

USER_ENTITY = "corpuser"
GROUP_ENTITY = "corpGroup"

# Every corpuser the sync wrote carries the emitter marker in corpUserInfo, and
# the marker is what finds them again: DataHub indexes custom properties as
# "key=value" terms, so one filtered scroll lists the users this sync owns and
# nothing else (not the root user, not accounts a steward made by hand). The
# sort order is what makes the page boundaries stable from one page to the next.
_OWNED_USERS_QUERY = """query owned($scrollId: String) {
  scrollAcrossEntities(input: {types: [CORP_USER], query: "*", count: 500, scrollId: $scrollId,
      sortInput: {sortCriteria: [{field: "urn", sortOrder: ASCENDING}]},
      orFilters: [{and: [{field: "customProperties", values: ["%s=%s"], condition: EQUAL}]}]}) {
    nextScrollId
    searchResults { entity { urn } }
  }
}""" % (EMITTER_MARKER_KEY, EMITTER_MARKER_VALUE)


# What a failed run says, by failure class. Fixed text, so nothing an upstream
# exception carries reaches the status file, the command's line or a log:
# python-keycloak quotes the server's answer, and the GMS client's mint error
# embeds the GMS body, which can reflect DATAHUB_SYSTEM_CLIENT_SECRET. The log
# names the type of an exception run() did not expect, nothing else of it.
# IdentitySyncError carries this module's own text and nothing upstream.
CREDENTIALS_MISSING = "DATAHUB_IDENTITY_SYNC_CLIENT_ID and DATAHUB_IDENTITY_SYNC_CLIENT_SECRET must both be set"
GMS_NOT_CONFIGURED = (
    "GMS is not configured: set DATAHUB_BASE_URL_GMS and DATAHUB_TOKEN_GMS or "
    "DATAHUB_SYSTEM_CLIENT_ID / DATAHUB_SYSTEM_CLIENT_SECRET"
)
GMS_MALFORMED = "GMS answered the owned-user search with a page the sync cannot read"
KEYCLOAK_UNREACHABLE = "Keycloak unreachable"
KEYCLOAK_REJECTED = "Keycloak refused the identity sync client credentials"
KEYCLOAK_ERROR = "Keycloak answered an error to the identity sync"
GMS_REJECTED = "GMS rejected the identity sync credentials"
GMS_UNAVAILABLE = "GMS unreachable or answering an error"
UNEXPECTED_ERROR = "unexpected error; the service log names the exception type"


class IdentitySyncError(Exception):
    """One clear reason the run could not complete. Never carries a secret."""


@dataclass
class User:
    username: str
    enabled: bool
    first_name: str
    last_name: str
    email: str


@dataclass
class Group:
    path: str
    name: str
    members: List[str]


@dataclass
class Realm:
    users: List[User]
    groups: List[Group]


@dataclass
class SyncResult:
    """What one run did.

    The counts are those of a run that succeeded. A failed run reports zero:
    a count of the writes before the failure would read as work done.
    """

    started: str = ""
    finished: str = ""
    ok: bool = False
    users: int = 0
    groups: int = 0
    removed: int = 0
    error: Optional[str] = None


# -- naming ----------------------------------------------------------------


def user_urn(username: str) -> str:
    """DataHub's OIDC login resolves preferred_username verbatim, so the urn must too.

    A reserved name would be DataHub's own root actor: refused here, for every caller.
    """
    if is_reserved_username(username):
        raise IdentitySyncError("A reserved DataHub username cannot be mapped to a user urn")
    return f"urn:li:corpuser:{username}"


def _is_reserved_user_urn(urn: str) -> bool:
    prefix = "urn:li:corpuser:"
    return urn.startswith(prefix) and is_reserved_username(urn[len(prefix) :])


def group_slug(path: str) -> str:
    """The corpGroup name for a Keycloak group path.

    Each segment of the path is NFKD-normalised with its combining marks
    dropped, casefolded, every run of characters that are not letters or
    digits becomes one hyphen, and leading or trailing hyphens go; the
    segments are joined with a dot. "/Ministry of Health/Épidémiologie Team"
    becomes "ministry-of-health.epidemiologie-team". A segment with no letter
    or digit at all cannot be named and fails the run.
    """
    segments = [segment for segment in path.split("/") if segment]
    slugs = []
    for segment in segments:
        text = unicodedata.normalize("NFKD", segment)
        text = "".join(ch for ch in text if not unicodedata.combining(ch)).casefold()
        slug = re.sub(r"[\W_]+", "-", text).strip("-")
        if not slug:
            raise IdentitySyncError(
                f"Keycloak group {path!r} has a segment with no letter or digit; cannot name it in DataHub"
            )
        slugs.append(slug)
    if not slugs:
        raise IdentitySyncError("Keycloak returned a group with an empty path")
    return ".".join(slugs)


def group_urn(path: str) -> str:
    return f"urn:li:corpGroup:{group_slug(path)}"


def _unique(pairs: List[Tuple[str, str]], what: str) -> None:
    """Fail when two different sources would write the same urn ("/R&D" and "/R D" both slug to r-d)."""
    sources: Dict[str, str] = {}
    for urn, source in pairs:
        if urn in sources and sources[urn] != source:
            raise IdentitySyncError(
                f"{what} {sources[urn]!r} and {source!r} would both become {urn}; rename one of them"
            )
        sources[urn] = source


# -- Keycloak --------------------------------------------------------------


def keycloak_server_url() -> str:
    """The service-to-service Keycloak URL the backend's own admin calls use."""
    url = settings.KEYCLOAK_CONFIG.get("KEYCLOAK_INTERNAL_URL") or ""
    if not url:
        raise IdentitySyncError("KEYCLOAK_INTERNAL_URL is not set")
    return url.rstrip("/") + "/"


def keycloak_admin(client_id: str, client_secret: str) -> KeycloakAdmin:
    """An admin client under the sync's own service account (client-credentials grant).

    The realm-admin credentials of the user directory are never used here:
    this client can read users and groups and nothing else.
    """
    connection = KeycloakOpenIDConnection(
        server_url=keycloak_server_url(),
        realm_name=settings.KEYCLOAK_CONFIG["KEYCLOAK_REALM"],
        client_id=client_id,
        client_secret_key=client_secret,
        verify=settings.KEYCLOAK_SSL_VERIFY,
    )
    return KeycloakAdmin(connection=connection)


def _flatten(groups: List[dict]) -> List[dict]:
    flat = []
    for group in groups:
        flat.append(group)
        flat.extend(_flatten(group.get("subGroups") or []))
    return flat


def _is_person(representation: dict) -> bool:
    return not representation.get("serviceAccountClientId")


def _may_use_datahub(admin: KeycloakAdmin, user: dict) -> bool:
    """Whether the person holds DATAHUB_ROLE, directly, through a group or a composite role.

    A failed lookup raises: a person whose roles are unknown must never be
    counted as one who lost the role, which would soft-delete them.
    """
    roles = admin.get_composite_realm_roles_of_user(user["id"])
    return any(role.get("name") == DATAHUB_ROLE for role in roles or [])


def read_realm(admin: KeycloakAdmin) -> Realm:
    """The people allowed into DataHub and the realm's groups, reduced to the fields the sync may carry.

    Only holders of DATAHUB_ROLE are synced, so only they can sign in to DataHub
    (it requires pre-provisioned users); everyone else is not, or is soft-deleted
    once the role is taken away.
    """
    users = [
        User(
            username=user["username"],
            enabled=bool(user.get("enabled", False)),
            first_name=user.get("firstName") or "",
            last_name=user.get("lastName") or "",
            email=user.get("email") or "",
        )
        for user in admin.get_users()
        if _is_person(user) and _may_use_datahub(admin, user)
    ]
    allowed = {user.username for user in users}
    groups = []
    for group in _flatten(admin.get_groups(full_hierarchy=True)):
        members = [
            member["username"]
            for member in admin.get_group_members(group["id"])
            if _is_person(member) and member.get("username") in allowed
        ]
        groups.append(Group(path=group["path"], name=group["name"], members=members))
    return Realm(users=users, groups=groups)


# -- aspects ---------------------------------------------------------------


def user_aspects(user: User, group_urns: List[str]) -> Dict[str, dict]:
    display_name = f"{user.first_name} {user.last_name}".strip() or user.username
    info = {
        "active": user.enabled,
        "displayName": display_name,
        "fullName": display_name,
        "customProperties": with_marker(),
    }
    if user.email:
        info["email"] = user.email
    return {
        "corpUserInfo": info,
        "groupMembership": {"groups": sorted(group_urns)},
        "status": {"removed": False},
    }


def group_aspects(group: Group) -> Dict[str, dict]:
    return {
        "corpGroupInfo": {
            "displayName": group.name,
            "description": f"Keycloak group {group.path}",
            # The schema requires these three arrays; DataHub deprecated them
            # and reads membership from the users' groupMembership instead.
            "admins": [],
            "members": [],
            "groups": [],
        },
        "status": {"removed": False},
    }


# -- GMS -------------------------------------------------------------------


def _owned_page(data: object) -> Tuple[List[str], Optional[str]]:
    """The urns and the next scroll id of one owned-user search page, exactly as the query asks for them.

    Read loosely, a missing page, a missing list or a hit without a urn would
    pass as "no owned users" and the run would succeed without marking anyone
    removed; so every level is checked and anything else fails the run.
    """
    page = data.get("scrollAcrossEntities") if isinstance(data, dict) else None
    hits = page.get("searchResults") if isinstance(page, dict) else None
    if not isinstance(hits, list):
        raise IdentitySyncError(GMS_MALFORMED)
    urns = []
    for hit in hits:
        entity = hit.get("entity") if isinstance(hit, dict) else None
        urn = entity.get("urn") if isinstance(entity, dict) else None
        if not isinstance(urn, str) or not urn:
            raise IdentitySyncError(GMS_MALFORMED)
        urns.append(urn)
    scroll_id = page.get("nextScrollId")
    if scroll_id is not None and not isinstance(scroll_id, str):
        raise IdentitySyncError(GMS_MALFORMED)
    return urns, scroll_id or None


def owned_user_urns(writer: GmsWriter) -> Set[str]:
    """Every corpuser that carries the emitter marker and is not removed."""
    urns: Set[str] = set()
    scroll_id = None
    cursors: Set[str] = set()
    while True:
        page_urns, scroll_id = _owned_page(writer.graphql(_OWNED_USERS_QUERY, {"scrollId": scroll_id}))
        urns.update(page_urns)
        if not scroll_id:
            return urns
        # A cursor served a second time would page forever.
        if scroll_id in cursors:
            raise IdentitySyncError(GMS_MALFORMED)
        cursors.add(scroll_id)


def _sync(admin: KeycloakAdmin, writer: GmsWriter) -> Tuple[int, int, int]:
    """Write the realm into GMS; the counts of users, groups and removals once every write is through."""
    realm = read_realm(admin)
    # Name everything before writing anything, so a group that cannot be named,
    # or two that would share a name, fails the run with nothing half done.
    groups = [(group_urn(group.path), group) for group in realm.groups]
    users = [(user_urn(user.username), user) for user in realm.users if not is_reserved_username(user.username)]
    skipped = len(realm.users) - len(users)
    if skipped:
        logger.warning("skipped %d reserved Keycloak username(s) during DataHub identity sync", skipped)
    _unique([(urn, group.path) for urn, group in groups], "Keycloak groups")
    _unique([(urn, user.username) for urn, user in users], "Keycloak users")
    memberships: Dict[str, List[str]] = {}
    for urn, group in groups:
        for username in group.members:
            memberships.setdefault(username, []).append(urn)
    present = {urn for urn, _ in users}
    logger.info("read %d users and %d groups from Keycloak", len(users), len(groups))

    owned_before = owned_user_urns(writer)

    for urn, group in groups:
        writer.upsert_aspects(GROUP_ENTITY, urn, group_aspects(group))
    for urn, user in users:
        writer.upsert_aspects(USER_ENTITY, urn, user_aspects(user, memberships.get(user.username, [])))
    removed = sorted(urn for urn in owned_before - present if not _is_reserved_user_urn(urn))
    for urn in removed:
        writer.soft_delete(USER_ENTITY, urn)
    return len(users), len(groups), len(removed)


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def run(client_id: str, client_secret: str) -> SyncResult:
    """One sync. Never raises: the result says whether it worked and, if not, why in one line."""
    result = SyncResult(started=_now())
    try:
        if not client_id or not client_secret:
            raise IdentitySyncError(CREDENTIALS_MISSING)
        writer = GmsWriter()
        if not writer.is_configured:
            raise IdentitySyncError(GMS_NOT_CONFIGURED)
        result.users, result.groups, result.removed = _sync(keycloak_admin(client_id, client_secret), writer)
        result.ok = True
    except IdentitySyncError as exc:
        result.error = str(exc)
    except KeycloakConnectionError:
        result.error = KEYCLOAK_UNREACHABLE
    except KeycloakAuthenticationError:
        result.error = KEYCLOAK_REJECTED
    except KeycloakError:
        result.error = KEYCLOAK_ERROR
    except DataHubAuthError:
        result.error = GMS_REJECTED
    except DataHubError:
        result.error = GMS_UNAVAILABLE
    except Exception as exc:
        # The boundary the docstring promises: a malformed Keycloak answer
        # surfaces as a KeyError or TypeError, and one that escaped would skip
        # the status file and end a loop. The type alone is logged.
        logger.error("identity sync failed unexpectedly: %s", type(exc).__name__)
        result.error = UNEXPECTED_ERROR
    result.finished = _now()
    return result

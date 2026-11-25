import logging
import re
from dataclasses import dataclass
from enum import Enum
from functools import wraps
from typing import Any, Dict, Union
from urllib.parse import urlsplit

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from keycloak import KeycloakAdmin, KeycloakOpenID, KeycloakOpenIDConnection, KeycloakUMA
from keycloak.exceptions import KeycloakError, KeycloakGetError, KeycloakPostError, raise_error_from_response
from keycloak.uma_permissions import Resource, Scope

from core.user_id import get_current_user_id as get_current_user_id_thread
from core.user_id import get_current_user_name
from data_product.access_types import PUBLIC, TEAM_ONLY
from data_product.models import DataProduct
from data_product.preview_access_cache import invalidate_preview_access

logger = logging.getLogger(__name__)

# The one top-level Keycloak group that is not an organization: policy-team
# members live there, so organization and team lookups exclude it. Defined once
# so callers that mirror the exclusion cannot drift from this module.
GOVERNANCE_GROUP = "Governance Group"


def _keycloak_url(config: Dict[str, Any], setting_name: str) -> str:
    """Validate a Keycloak base URL while preserving its optional context path."""
    raw_url = config.get(setting_name)
    if not isinstance(raw_url, str) or not raw_url:
        raise ImproperlyConfigured(f"{setting_name} must be a complete http or https URL.")

    url = raw_url
    try:
        parsed = urlsplit(url)
        _ = parsed.port  # Validate the port, if present.
    except ValueError as exc:
        raise ImproperlyConfigured(f"{setting_name} is not a valid URL.") from exc

    if (
        parsed.scheme not in {"http", "https"}
        or not parsed.hostname
        or parsed.username is not None
        or parsed.password is not None
        or "?" in url
        or "#" in url
        or "\\" in url
        or any(character.isspace() for character in url)
    ):
        raise ImproperlyConfigured(
            f"{setting_name} must be a complete http or https URL without userinfo, query, or fragment."
        )

    return url.rstrip("/") + "/"


class DataProductScope(Enum):
    VIEW = "view"
    EDIT = "edit"
    OWN = "own"
    CONSUME = "consume"


@dataclass
class UserDataProductPermission:
    id: str
    # keycloak_id: str
    scopes: list[DataProductScope]

    @classmethod
    def from_keycloak(cls, raw: Dict[Any, Any]) -> "UserDataProductPermission":
        return cls(
            # keycloak_id=raw["rsid"],
            # id=raw.get("rsname", "")[3:], #rsname is `dp_{id}`
            id=raw["rsid"],
            scopes=[DataProductScope(scope) for scope in raw.get("scopes", [])],
        )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "scopes": [s.value for s in self.scopes],
        }


def get_current_user_id(request=None) -> Union[str, None]:
    """Retrieves the ID (username) of the user who made the request

    Args:
        request (Request): A Request object to extract the user ID from. If omitted, will attempt to get the user ID from thread local storage.

    Returns:
        A user ID or None
    """
    if request is not None:
        try:
            # Prefer request.userinfo when present (Keycloak middleware)
            cur_user = getattr(request, "userinfo", None)
            if cur_user:
                return cur_user.get("sub") or cur_user.get("preferred_username")

            # Fallback: decode Authorization header (bearer token)
            token_sub = retrieve_current_user_id(request)
            if token_sub:
                return token_sub

            # Fallback: request.current_user populated upstream
            current_user = getattr(request, "current_user", None)
            if isinstance(current_user, dict):
                return current_user.get("id") or current_user.get("username")
        except Exception:
            # Swallow and return None so callers can return 401 instead of 500
            pass
        return None
    else:
        # Thread-local fallbacks when no request is passed
        try:
            return get_current_user_id_thread() or get_current_user_name()
        except Exception:
            return None


def get_current_user_profile(user_id):
    """Fetch a user's Keycloak profile. Returns None on failure."""
    if not user_id:
        return None
    try:
        keycloak_admin = get_keycloak_admin()
        return keycloak_admin.get_user(user_id)
    except Exception:
        logger.exception("Failed to fetch Keycloak profile for %s", user_id)
        return None


def get_keycloak_admin():
    config = settings.KEYCLOAK_CONFIG
    server_url = _keycloak_url(config, "KEYCLOAK_INTERNAL_URL")
    return KeycloakAdmin(
        server_url=server_url,
        username=config["KEYCLOAK_ADMIN_USERNAME"],
        password=config["KEYCLOAK_ADMIN_PASSWORD"],
        realm_name=config["KEYCLOAK_REALM"],
        user_realm_name="master",
        verify=settings.KEYCLOAK_SSL_VERIFY,
    )


def get_keycloak_uma():
    config = settings.KEYCLOAK_CONFIG
    server_url = _keycloak_url(config, "KEYCLOAK_INTERNAL_URL")
    keycloak_connection = KeycloakOpenIDConnection(
        server_url=server_url,
        realm_name=config["KEYCLOAK_REALM"],
        client_id=config["KEYCLOAK_CLIENT_ID"],
        client_secret_key=config["KEYCLOAK_CLIENT_SECRET_KEY"],
        verify=settings.KEYCLOAK_SSL_VERIFY,
    )
    keycloak_uma = KeycloakUMA(connection=keycloak_connection)
    return keycloak_uma


def get_current_user(request):
    """
    Return the current user dict or None.
    Tries middleware-set attribute first, then falls back to JWT decoding.
    Callers are responsible for returning 401 when this returns None.
    """
    # 1. Middleware path
    current_user = getattr(request, "current_user", None)
    if current_user is not None:
        return current_user

    # 2. Fallback: decode JWT from Authorization header
    try:
        user_id = retrieve_current_user_id(request)
        if not user_id:
            return None

        keycloak_admin = get_keycloak_admin()
        kc_user = keycloak_admin.get_user(user_id)

        user_groups = keycloak_admin.get_user_groups(user_id)
        teams = [g["id"] for g in user_groups if g.get("path", "").count("/") > 1]
        organizations = [g["id"] for g in user_groups if g.get("path", "").count("/") == 1]

        user_realm_roles = keycloak_admin.get_realm_roles_of_user(user_id)
        roles = [r["name"] for r in (user_realm_roles or [])]

        return {
            "id": user_id,
            "username": kc_user.get("username", ""),
            "name": f"{kc_user.get('firstName', '')} {kc_user.get('lastName', '')}".strip(),
            "email": kc_user.get("email", ""),
            "roles": roles,
            "teams": teams,
            "organizations": organizations,
        }
    except Exception as e:
        logger.error(
            "Failed to build user context from JWT fallback error_type=%s",
            type(e).__name__,
        )
        return None


def get_client_id():
    config = settings.KEYCLOAK_CONFIG
    keycloak_admin = get_keycloak_admin()
    clients = keycloak_admin.get_clients()
    for client in clients:
        if client["clientId"] == config["KEYCLOAK_CLIENT_ID"]:
            return client["id"]
    return None


def get_keycloak_openid(request=None, *, timeout: int = 60) -> KeycloakOpenID:
    """
    :param get_response:
    :param timeout: seconds per Keycloak HTTP request (python-keycloak's default is 60)
    """
    config = settings.KEYCLOAK_CONFIG

    # Read configurations
    try:
        # Browser-facing issuer URL: tokens are validated against this, so it must
        # match what the portal used to obtain them (SPEED-811).
        server_url = _keycloak_url(config, "KEYCLOAK_PUBLIC_URL")
        client_id = config["KEYCLOAK_CLIENT_ID"]
        realm = config["KEYCLOAK_REALM"]
    except KeyError:
        raise ImproperlyConfigured("KEYCLOAK_PUBLIC_URL, KEYCLOAK_CLIENT_ID or KEYCLOAK_REALM not found.") from None

    client_secret_key = config.get("KEYCLOAK_CLIENT_SECRET_KEY", None)

    # Create Keycloak instance
    if request is None:
        custom_headers = {}
    else:
        custom_headers = {"X-Forwarded-For": request.headers.get("X-Forwarded-For")}

    keycloak = KeycloakOpenID(
        server_url=server_url,
        client_id=client_id,
        realm_name=realm,
        client_secret_key=client_secret_key,
        custom_headers=custom_headers,
        verify=settings.KEYCLOAK_SSL_VERIFY,
        timeout=timeout,
    )
    return keycloak


def retrieve_verified_token_claims(request):
    """Decode the bearer token with signature validation and return its claims.

    Returns None if there is no bearer token, or if decoding, signature
    verification, or audience validation fails for any reason. Callers on an
    auth/permission path must treat None as indeterminate and deny, never as
    an implicit allow.
    """
    try:
        auth_header = request.META.get("HTTP_AUTHORIZATION", "")
        parts = auth_header.split()
        if len(parts) != 2 or parts[0].lower() != "bearer":
            return None

        token = parts[1]

        expected_client_id = settings.KEYCLOAK_CONFIG.get("KEYCLOAK_CLIENT_ID")
        if not expected_client_id:
            logger.warning("Token validation failed; expected client id is not configured")
            return None

        keycloak_openid = get_keycloak_openid(request)
        try:
            decoded = keycloak_openid.decode_token(
                token,
                validate=True,
                check_claims={
                    "exp": None,
                    "azp": expected_client_id,
                },
            )
            audience = decoded.get("aud")
            if isinstance(audience, str):
                valid_audience = bool(audience)
            else:
                valid_audience = (
                    isinstance(audience, list)
                    and bool(audience)
                    and all(isinstance(value, str) and value for value in audience)
                )
            if not valid_audience:
                logger.warning("Token validation failed; audience is missing or malformed")
                return None
            return decoded
        except Exception:
            logger.warning("Token validation failed; rejecting request")
            return None
    except Exception:
        return None


def retrieve_current_user_id(request):
    """Extract user ID from the bearer token, with signature validation."""
    claims = retrieve_verified_token_claims(request)
    if claims is None:
        return None
    return claims.get("sub")


def get_team_admins(team_id):
    keycloak_admin = get_keycloak_admin()
    all_members = keycloak_admin.get_group_members(team_id, {"briefRepresentation": False})
    admins = []
    for member in all_members:
        member_realm_roles = keycloak_admin.get_realm_roles_of_user(member["id"])
        member_realm_roles = [realm_role["name"] for realm_role in member_realm_roles]
        if "team_admin" in member_realm_roles:
            admins.append(member)
    return admins


def get_all_teams():
    keycloak_admin = get_keycloak_admin()
    teams = []
    existing_groups = keycloak_admin.get_groups()
    for group in existing_groups:
        # Skip the Governance Group as it's not a real organization
        if group.get("name") == GOVERNANCE_GROUP:
            continue
        if "subGroups" in group:
            teams.extend(group["subGroups"])
    return teams


def get_all_teams_admins():
    teams = get_all_teams()
    teams_admins = []
    for team in teams:
        teams_admins.extend(get_team_admins(team["id"]))
    return teams_admins


def get_all_orgs():
    keycloak_admin = get_keycloak_admin()
    return [g for g in keycloak_admin.get_groups() if g.get("name") != GOVERNANCE_GROUP]


class IncompleteUserReadError(Exception):
    """The users read from Keycloak do not match Keycloak's own user count.

    Offset pages shift when a user is deleted (or added) during the walk, so a
    user can be skipped. A caller that removes whatever is missing from the list
    must not act on such a read."""


def get_all_group_members(keycloak_admin, group_id, page_size=100):
    """Every member of a group. ``get_group_members`` returns one page only, so
    this walks the pages until a short one comes back."""
    members = []
    first = 0
    while True:
        page = keycloak_admin.get_group_members(group_id, {"first": first, "max": page_size})
        members.extend(page)
        if len(page) < page_size:
            return members
        first += page_size


def get_all_team_snapshots(page_size=100):
    """One read of every team in Keycloak, for ``sync_teams``: each team group
    (with its attributes), its organization and all of its members. Teams are the
    subgroups of the organizations ``get_all_orgs`` returns."""
    keycloak_admin = get_keycloak_admin()
    snapshots = []
    for organization in get_all_orgs():
        for brief_team in organization.get("subGroups") or []:
            snapshots.append(
                {
                    "organization": {"id": organization["id"], "name": organization["name"]},
                    "group": keycloak_admin.get_group(brief_team["id"]),
                    "members": get_all_group_members(keycloak_admin, brief_team["id"], page_size),
                }
            )
    return snapshots


def get_all_users(page_size=100):
    """Every user of the realm. ``get_users`` returns one page only (Keycloak's
    default is small), so this walks the pages until a short one comes back.

    ``users_count()`` is read before and after the walk, and both must equal the
    number of users read; otherwise ``IncompleteUserReadError`` is raised. A count
    taken only afterwards would agree with a walk that skipped a user because one
    was deleted mid-walk. Without search parameters neither ``get_users`` nor
    ``users_count`` includes client service accounts (checked against Keycloak
    25.0.5), so the numbers are comparable."""
    keycloak_admin = get_keycloak_admin()
    count_before = keycloak_admin.users_count()
    users = []
    first = 0
    while True:
        page = keycloak_admin.get_users({"first": first, "max": page_size})
        users.extend(page)
        if len(page) < page_size:
            break
        first += page_size
    count_after = keycloak_admin.users_count()
    if not (count_before == len(users) == count_after):
        raise IncompleteUserReadError(
            f"read {len(users)} users from Keycloak, which reported {count_before} before and {count_after} after; "
            "users were added or removed during the read, run the sync again"
        )
    return users


class UserConfirmationError(Exception):
    """Keycloak could not say whether a user still exists (unreachable, not
    authorized, or a server error), so the removal is not proven."""


def confirm_users_gone(user_ids):
    """Check with Keycloak that none of ``user_ids`` exists any more, one request
    each. Only a 404 proves a user is gone (a client service account is not
    mirrored, so it counts as gone too). A user that still exists means the list
    it was missing from was incomplete: ``IncompleteUserReadError``. Anything
    else that stops Keycloak answering raises ``UserConfirmationError``."""
    from utils.keycloak_directory_sync import is_service_account

    try:
        keycloak_admin = get_keycloak_admin()
        for user_id in user_ids:
            try:
                user = keycloak_admin.get_user(user_id)
            except KeycloakGetError as error:
                if error.response_code == 404:
                    continue
                raise
            if is_service_account(user):
                continue
            logger.error("%d users missing from the Keycloak read still exist in Keycloak", len(user_ids))
            raise IncompleteUserReadError(
                f"{len(user_ids)} users missing from the Keycloak read still exist there, so the read was incomplete; "
                "run the sync again"
            )
    except KeycloakError as error:
        raise UserConfirmationError(str(error)) from error


def get_all_org_admins():
    orgs = get_all_orgs()
    org_admins = []
    for org in orgs:
        admin = get_organization_admin(org["id"])
        if admin:
            org_admins.append(admin)
    return org_admins


def get_organization_admin(organization_id):
    keycloak_admin = get_keycloak_admin()
    members = keycloak_admin.get_group_members(organization_id, {"briefRepresentation": False})
    for member in members:
        member_realm_roles = [realm_role["name"] for realm_role in keycloak_admin.get_realm_roles_of_user(member["id"])]
        if "organization_admin" in member_realm_roles:
            return member


def get_recorded_organization_admin_id(organization):
    """The user id recorded in this organization's own ``organization_admin``
    attribute, or ``None`` if it was never recorded.

    Unlike ``get_organization_admin``, which scans the group's members for
    whoever holds the ``organization_admin`` realm role, this reads a value
    stored on the organization itself. The realm role is global to the
    user, not scoped to any one organization, so a member who administers a
    *different* organization but merely belongs to this one can be the
    first role holder that scan finds — see SPEED-995. Takes the already
    fetched group dict (matching how ``may_administer_team`` reads a
    team's own ``team_admin`` attribute) so callers avoid a redundant
    lookup.
    """
    recorded = (organization.get("attributes") or {}).get("organization_admin") or []
    return recorded[3] if len(recorded) >= 4 else None
    return None


def get_recorded_team_admin_id(team):
    """The user id recorded in this team's own ``team_admin`` attribute, or
    ``None`` if it was never recorded.

    The team twin of ``get_recorded_organization_admin_id``: it reads the value
    stored on the team group itself (``[name, username, email, user id]``, the
    fourth element being the id), not the ``team_admin`` realm role, which is
    global to the user and says nothing about *which* team they administer.
    Unlike ``may_administer_team`` it never lets the parent organization's
    ``organization_admin`` through, so it can answer "is this person the team's
    administrator" and nothing wider (SPEED-1274). Takes the already fetched
    group dict so callers avoid a redundant lookup.
    """
    recorded = (team.get("attributes") or {}).get("team_admin") or []
    return recorded[3] if len(recorded) >= 4 else None


def team_has_any_admin_role_holder(keycloak_admin, group_id):
    """Return whether a current team member holds the team_admin realm role.

    The team's recorded team_admin attribute may be absent or stale, so it
    cannot be the only signal used to decide whether a team is safe to delete.
    Intersect current team membership with current realm-role holders.

    Fail closed if either Keycloak lookup fails: uncertainty about whether a
    team has an administrator must not permit deletion.
    """
    try:
        members = keycloak_admin.get_group_members(group_id) or []
        member_ids = {member["id"] for member in members if member.get("id")}
        role_holders = keycloak_admin.get_realm_role_members("team_admin") or []
        role_holder_ids = {member["id"] for member in role_holders if member.get("id")}
        return bool(member_ids & role_holder_ids)
    except Exception:
        logger.exception(
            "Failed to check team_admin role holders for team %s; failing closed",
            group_id,
        )
        return True


def organization_has_any_admin_role_holder(keycloak_admin, group_id):
    """Whether any CURRENT member of this organization holds the
    organization_admin realm role, regardless of whether a specific
    admin could be uniquely recorded on the group's own attribute.

    get_recorded_organization_admin_id answers "who is recorded as the
    admin" and returns nothing for an organization backfill_organization_admins
    had to skip as ambiguous (two role holders, or a role holder who also
    belongs to another org) — by design, since guessing wrongly there would
    misattribute admin rights. But "no single admin could be recorded" is
    not the same as "this organization has no admin"; treating it as
    equivalent is exactly the gap that let an org with a live,
    invitation-accepted admin still be deleted (SPEED-1069 review).

    This is the delete guard's fail-closed backstop: it does not try to
    resolve *who* the admin is, only whether deletion is safe. Any
    lookup failure blocks deletion rather than allowing it — a security
    guard must fail closed, unlike the best-effort attribute recording
    in _record_organization_admin.

    Note this can over-block: organization_admin is a realm role, global
    to the user rather than scoped per organization, so someone who
    administers a *different* org but merely belongs to this one as a
    plain member will also trip this check. Failing safe here is
    intentional — an org staying undeletable a little longer is a far
    smaller cost than a live admin's org being silently destroyed.
    """
    try:
        members = keycloak_admin.get_group_members(group_id) or []
        member_ids = {m["id"] for m in members}
        role_holder_ids = {u["id"] for u in keycloak_admin.get_realm_role_members("organization_admin")}
        return bool(member_ids & role_holder_ids)
    except Exception:
        logger.exception("Failed to check organization_admin role holders for org %s; failing closed", group_id)
        return True


def is_user_active_admin(user_id):
    """
    Check if a user is currently an active Super Admin, Team Admin, or
    Organization Admin. Returns True if the user is an admin, False otherwise.

    Note: Being a member of the "Governance Group" (Policy Team) alone does not
    count as being an active admin - this is an exception to allow deletion/disable
    of users who are only in the governance group.
    """
    try:
        keycloak_admin = get_keycloak_admin()

        # Check if user has admin roles
        user_realm_roles = keycloak_admin.get_realm_roles_of_user(user_id)
        user_role_names = [role["name"] for role in user_realm_roles]

        is_super_admin = "super_admin" in user_role_names
        is_team_admin = "team_admin" in user_role_names
        is_org_admin = "organization_admin" in user_role_names

        if not (is_super_admin or is_team_admin or is_org_admin):
            return False

        # Unlike team_admin/organization_admin, super_admin is not scoped to
        # any group - there is no "currently assigned" membership to confirm
        # against, so holding the role is enough.
        if is_super_admin:
            return True

        # For Team Admins: Check if they are currently assigned to any team
        if is_team_admin:
            # Get all teams and check if this user is the admin of any team
            teams = get_all_teams()
            for team in teams:
                team_admins = get_team_admins(team["id"])
                for admin in team_admins:
                    if admin["id"] == user_id:
                        return True

        # For Organization Admins: Check if they are currently assigned to any organization
        if is_org_admin:
            # Get all organizations (top-level groups) and check if this user is the admin
            all_groups = keycloak_admin.get_groups()
            for group in all_groups:
                # Organizations are top-level groups (path count is 1)
                # Exclude the "Governance Group" from blocking deletion/disable
                if group["path"].count("/") == 1 and group.get("name") != GOVERNANCE_GROUP:
                    org_members = keycloak_admin.get_group_members(group["id"])
                    if any(member["id"] == user_id for member in org_members):
                        return True

        return False

    except Exception:
        logger.exception("is_user_active_admin lookup failed for user %s; blocking as a precaution", user_id)
        return True


def list_data_products_permissions(current_user):
    # user_realm_roles = current_user["roles"]
    keycloak_admin = get_keycloak_admin()
    user_realm_roles = keycloak_admin.get_composite_realm_roles_of_user(current_user["id"])
    user_realm_roles = [role["name"] for role in user_realm_roles] if user_realm_roles else []
    viewer_role_pattern = r"\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}_viewer\b"
    editor_role_pattern = r"\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}_editor\b"
    external_dp_viewer = []
    external_dp_editor = []

    data_products = []

    for role in user_realm_roles:
        if re.fullmatch(viewer_role_pattern, role):
            external_dp_viewer.append(role.split("_")[0])
        if re.fullmatch(editor_role_pattern, role):
            external_dp_editor.append(role.split("_")[0])

    combined_set = set(external_dp_editor) | set(external_dp_viewer)
    combined_list = list(combined_set)
    for id in combined_list:
        perm = []
        if id in external_dp_viewer:
            perm.append("viewer")
        if id in external_dp_editor:
            perm.append("editor")
        data_products.append({"id": id, "permissions": perm})
    return data_products


def get_current_user_organizations(current_user_id):
    keycloak_admin = get_keycloak_admin()
    groups = keycloak_admin.get_user_groups(current_user_id)

    # A top-level organization has exactly one '/' in its path (like '/org')
    return [
        {
            "id": group.get("id"),
            "name": group.get("name"),
            "path": group.get("path"),
        }
        for group in groups
        if group.get("path") and group["path"].count("/") == 1
    ]


def get_current_user_teams(current_user_id):
    keycloak_admin = get_keycloak_admin()
    groups = keycloak_admin.get_user_groups(current_user_id)

    if len(groups) == 0:
        return []

    teams = []
    for group in groups:
        if group.get("path") and group["path"].count("/") > 1:
            # Extract the organization from the path
            path_parts = group["path"].split("/")
            organization = path_parts[1] if len(path_parts) > 1 else None
            # Add the organization field to the team
            teams.append(
                {
                    "id": group.get("id"),
                    "name": group.get("name"),
                    "path": group.get("path"),
                    "organization": organization,
                }
            )

    return teams


# Temporary function to fetch users with roles on data product - to be replaced with custom SPI in Keycloak
def list_users_with_roles_on_data_product(data_product_id):
    PERMISSION_HIERARCHY = {
        "own": ["edit", "consume", "view"],
        "edit": ["consume", "view"],
        "consume": ["view"],
        "view": [],
    }
    users = {}
    keycloak_admin = get_keycloak_admin()
    keycloak_uma = get_keycloak_uma()

    def add_permission_to_user(user, permission):
        if user["id"] not in users:
            users[user["id"]] = {
                "user": user,
                "permissions": [],
            }

        # add the permission itself
        if permission not in users[user["id"]]["permissions"]:
            users[user["id"]]["permissions"].append(permission)

        # add inherited permissions
        for inherited in PERMISSION_HIERARCHY.get(permission, []):
            if inherited not in users[user["id"]]["permissions"]:
                users[user["id"]]["permissions"].append(inherited)

    dp_resource = keycloak_uma.resource_set_read(str(data_product_id))

    user_consumers = dp_resource["attributes"].get("user_consumers", [])
    team_consumers = dp_resource["attributes"].get("team_consumers", [])

    for user_id in user_consumers:
        user_consumer = keycloak_admin.get_user(user_id)
        add_permission_to_user(user_consumer, DataProductScope.CONSUME.value)

    for team_id in team_consumers:
        team_members = keycloak_admin.get_group_members(team_id)
        for member in team_members:
            add_permission_to_user(member, DataProductScope.CONSUME.value)

    access_type = dp_resource["attributes"].get("access_type", ["private"])[0]
    team_id = dp_resource["attributes"].get("team_id", [])[0]
    team_members = keycloak_admin.get_group_members(team_id)
    # Keycloak's dp_own policy grants "own" to every team_admin of the owning
    # team, and a team can have none (its only admin left or lost the role).
    team_admins = get_team_admins(team_id)
    if not team_admins:
        logger.warning("Team %s owning data product %s has no team admin", team_id, data_product_id)
    dp_creator_id = dp_resource["attributes"].get("creator", [""])[0]
    dp_creator = keycloak_admin.get_user(dp_creator_id)

    add_permission_to_user(dp_creator, DataProductScope.OWN.value)
    for team_admin in team_admins:
        add_permission_to_user(team_admin, DataProductScope.OWN.value)

    if access_type in [PUBLIC, TEAM_ONLY]:
        for member in team_members:
            add_permission_to_user(member, DataProductScope.EDIT.value)

    user_roles = []
    for data in users.values():
        user = data["user"]

        # Get user roles and groups from keycloak
        user_groups = keycloak_admin.get_user_groups(user_id=user["id"])
        # Extract all users' teams and organizations
        user_teams = [group["name"] for group in user_groups if group.get("path") and group["path"].count("/") > 1]
        user_organizations = list(
            set(
                group["path"].split("/")[1] if "/" in group["path"] else None
                for group in user_groups
                if "parentGroup" not in group or group["parentGroup"] == "/"
            )
        )

        user_roles.append(
            {
                "user_id": user["id"],
                "username": user["username"],
                "permissions": data["permissions"],
                "user_teams": user_teams or [],
                "user_organizations": user_organizations or [],
            }
        )
    return user_roles


def get_active_session_user_ids():
    """
    Fetches the set of user ids that currently have an active session for the
    frontend client in Keycloak.

    Returns:
        set[str]: user ids with an active session.
        None: if the Keycloak query failed. Callers MUST treat None as "unknown"
              and fail safe (None is NOT the same as "nobody is logged in").
    """
    keycloak_admin = get_keycloak_admin()
    client_id = get_client_id()
    try:
        # Keycloak caps this endpoint at `max` sessions per call (server default
        # 100), and python-keycloak's get_client_all_sessions passes no paging,
        # so it silently truncates once more than 100 sessions exist (e.g. while
        # provisioning is in progress). A genuinely-active user missing from
        # this set makes the hop reaper treat them as sessionless and kill their
        # workspace, so page through every session explicitly.
        conn = keycloak_admin.connection
        base = f"admin/realms/{conn.realm_name}/clients/{client_id}/user-sessions"
        page = 100
        first = 0
        user_ids = set()
        while True:
            response = conn.raw_get(f"{base}?first={first}&max={page}")
            batch = raise_error_from_response(response, KeycloakGetError)
            if not batch:
                break
            user_ids.update(session["userId"] for session in batch)
            if len(batch) < page:
                break
            first += page
        return user_ids
    except Exception:
        logger.exception("Failed to fetch sessions from Keycloak")
        return None


def get_number_of_logged_in_users():
    """
    Fetches the number of active sessions (logged-in users) for the frontend client in Keycloak.

    Returns:
        number: A number of active sessions for the frontend client.
    """
    user_ids = get_active_session_user_ids()
    return 0 if user_ids is None else len(user_ids)


def get_user_by_id(user_id):
    """fetch user payload by user id"""
    keycloak_admin = get_keycloak_admin()
    try:
        user = keycloak_admin.get_user(user_id)
        return user
    except Exception:
        logger.exception("Failed to fetch user by ID")
        return None


def get_user_id_by_username(username: str):
    """get the Keycloak userid for a given username"""
    keycloak_admin = get_keycloak_admin()
    try:
        users = keycloak_admin.get_users({"username": username})
        if users:
            return users[0]["id"]
        return None
    except Exception:
        logger.exception("Failed to resolve user ID")
        return None


def get_user_dp_permissions(request, data_product_id="", scopes: list[DataProductScope] = None, *, timeout: int = 60):
    scopes = scopes if scopes is not None else []
    try:
        auth_header = request.META.get("HTTP_AUTHORIZATION").split()
        token = auth_header[1] if len(auth_header) == 2 else auth_header[0]
        keycloak_openid = get_keycloak_openid(timeout=timeout)
        if not data_product_id and not scopes:
            result = keycloak_openid.uma_permissions(token, [])
        else:
            resource = Resource(data_product_id)
            permissions = []
            if scopes:
                for scope in scopes:
                    permissions.append(resource(Scope(scope.value)))
            else:
                permissions.append(resource)

            result = keycloak_openid.uma_permissions(token, permissions)
        return [UserDataProductPermission.from_keycloak(raw) for raw in result]
    except KeycloakPostError:
        return []
    except Exception:
        raise


def user_has_dp_permission(request, data_product_id, scope: DataProductScope):
    if get_user_dp_permissions(request, data_product_id, [scope]):
        return True
    return False


def _drops_preview_access(func):
    """Drop the product's cached preview scopes once a grant change has run.

    It runs even when the change failed: a partial write or its rollback may
    still have changed who can read the product, and an extra Keycloak check
    on the next preview is cheap (SPEED-1969).
    """

    @wraps(func)
    def wrapper(subject_id, data_product_id):
        try:
            return func(subject_id, data_product_id)
        finally:
            invalidate_preview_access(data_product_id)

    return wrapper


@_drops_preview_access
def grant_consume_permission_to_user(user_id, data_product_id):
    try:
        # add data_product to user attribute
        keycloak_admin = get_keycloak_admin()
        keycloak_uma = get_keycloak_uma()

        # ── 1. Update user attributes ────────────────────────────
        user = keycloak_admin.get_user(user_id)
        user_attributes = user.get("attributes", {})
        user_consumed = list(user_attributes.get("consumed_data_products", []))
        already_on_user = str(data_product_id) in user_consumed

        if not already_on_user:
            user_consumed.append(str(data_product_id))
            user_attributes["consumed_data_products"] = user_consumed
            user["attributes"] = user_attributes
            keycloak_admin.update_user(user["id"], user)

        # ── 2. Update resource attributes ────────────────────────
        try:
            resource = keycloak_uma.resource_set_read(str(data_product_id))
            resource_attrs = resource.get("attributes") or {}
            resource_consumers = list(resource_attrs.get("user_consumers", []))

            if str(user_id) not in resource_consumers:
                resource_consumers.append(str(user_id))
                resource_attrs["user_consumers"] = resource_consumers
                resource["attributes"] = resource_attrs
                keycloak_uma.resource_set_update(resource["_id"], resource)
        except Exception:
            # Rollback step 1
            if not already_on_user:
                try:
                    user_consumed.remove(str(data_product_id))
                    user_attributes["consumed_data_products"] = user_consumed
                    user["attributes"] = user_attributes
                    keycloak_admin.update_user(user["id"], user)
                except Exception:
                    logger.error("Rollback failed for user %s on dp %s", user_id, data_product_id)
            raise

        return True
    except Exception:
        logger.exception(
            "Error granting consume permission to user %s for dp %s",
            user_id,
            data_product_id,
        )
        return False


@_drops_preview_access
def revoke_consume_permission_from_user(user_id, data_product_id):
    try:
        keycloak_admin = get_keycloak_admin()
        keycloak_uma = get_keycloak_uma()

        # ── 1. Remove data product from user attributes ──────────
        user = keycloak_admin.get_user(user_id)
        user_attributes = user.get("attributes", {})
        user_consumed = list(user_attributes.get("consumed_data_products", []))
        was_on_user = str(data_product_id) in user_consumed

        if was_on_user:
            user_consumed.remove(str(data_product_id))
            user_attributes["consumed_data_products"] = user_consumed
            user["attributes"] = user_attributes
            keycloak_admin.update_user(user["id"], user)

        # ── 2. Remove user from resource attributes ──────────────
        try:
            resource = keycloak_uma.resource_set_read(str(data_product_id))
            resource_attrs = resource.get("attributes") or {}
            resource_consumers = list(resource_attrs.get("user_consumers", []))

            if str(user_id) in resource_consumers:
                resource_consumers.remove(str(user_id))
                resource_attrs["user_consumers"] = resource_consumers
                resource["attributes"] = resource_attrs
                keycloak_uma.resource_set_update(resource["_id"], resource)
        except Exception:
            # Rollback step 1 — re-add the product to user attributes
            if was_on_user:
                try:
                    user_consumed.append(str(data_product_id))
                    user_attributes["consumed_data_products"] = user_consumed
                    user["attributes"] = user_attributes
                    keycloak_admin.update_user(user["id"], user)
                except Exception:
                    logger.error(
                        "Rollback failed for user %s on dp %s during revoke",
                        user_id,
                        data_product_id,
                    )
            raise

        return True
    except Exception:
        logger.exception(
            "Error revoking consume permission from user %s for dp %s",
            user_id,
            data_product_id,
        )
        return False


@_drops_preview_access
def grant_consume_permission_to_team(team_id, data_product_id):
    try:
        # add data_product to team attribute
        keycloak_admin = get_keycloak_admin()
        team: Dict[str, Any] = keycloak_admin.get_group(team_id)
        team_attributes = team.get("attributes", {})
        team_consumed_products = team_attributes.get("consumed_data_products", [])
        if str(data_product_id) not in team_consumed_products:
            team_consumed_products.append(str(data_product_id))
            team_attributes["consumed_data_products"] = team_consumed_products
            keycloak_admin.update_group(team["id"], team)
        # add consumer to data_product resource attribute
        keycloak_uma = get_keycloak_uma()
        resource: Dict = keycloak_uma.resource_set_read(str(data_product_id))
        resource_consumers = resource["attributes"].get("team_consumers", [])
        if str(team_id) not in resource_consumers:
            resource_consumers.append(str(team_id))
            resource["attributes"]["team_consumers"] = resource_consumers
            keycloak_uma.resource_set_update(resource["_id"], resource)
        return True
    except Exception:
        logger.exception("Failed to grant data product consume permission")
        return False


@_drops_preview_access
def revoke_consume_permission_from_team(team_id, data_product_id):
    try:
        # remove data_product from team attributes
        keycloak_admin = get_keycloak_admin()
        team: Dict[str, Any] = keycloak_admin.get_group(team_id)
        team_attributes = team.get("attributes", {})
        team_consumed_products = team_attributes.get("consumed_data_products", [])
        if str(data_product_id) in team_consumed_products:
            team_consumed_products.remove(str(data_product_id))
            team_attributes["consumed_data_products"] = team_consumed_products
            keycloak_admin.update_group(team["id"], team)
        # remove team from data_product resource attribute
        keycloak_uma = get_keycloak_uma()
        resource: Dict = keycloak_uma.resource_set_read(str(data_product_id))
        resource_consumers = resource["attributes"].get("team_consumers", [])
        if str(team_id) in resource_consumers:
            resource_consumers.remove(str(team_id))
            resource["attributes"]["team_consumers"] = resource_consumers
            keycloak_uma.resource_set_update(resource["_id"], resource)
        return True
    except Exception:
        logger.exception("Failed to revoke data product consume permission")
        return False


def update_dp_access_type_in_keycloak(data_product: DataProduct, new_access_type: str):
    try:
        keycloak_uma = get_keycloak_uma()
        resource: Dict = keycloak_uma.resource_set_read(str(data_product.id))
        resource["attributes"]["access_type"] = new_access_type
        keycloak_uma.resource_set_update(resource["_id"], resource)
        return True
    except Exception:
        logger.exception("Failed to update data product access type in Keycloak")
        return False
    finally:
        # Public/team-only decides who holds VIEW, which preview caches.
        invalidate_preview_access(data_product.id)

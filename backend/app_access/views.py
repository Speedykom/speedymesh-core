import logging
import re

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from utils.keycloak_auth import get_all_group_members, get_keycloak_admin, retrieve_verified_token_claims

from . import relay
from .registry import configured_apps

logger = logging.getLogger(__name__)

SUBJECT = re.compile(r"[A-Za-z0-9._:@-]{1,128}\Z")
ROLE = re.compile(r"[a-z][a-z0-9_-]{0,63}\Z")
SIGNED_IN = {"GET": "user:read", "POST": "user:read", "DELETE": "user:read"}


class OrganizationLookupFailed(Exception):
    pass


def bearer_token(request):
    parts = request.META.get("HTTP_AUTHORIZATION", "").split()
    return parts[1] if len(parts) == 2 and parts[0].lower() == "bearer" else None


def belongs_to_organization(user_id, organization_id):
    """Whether the person is in the organisation's group or any group below it.

    The organisation page names an organisation; the app derives the tenant
    from the token's groups, so this only keeps a person from opening another
    organisation's tab. Fails closed.
    """
    try:
        admin = get_keycloak_admin()
        group = admin.get_group(organization_id)
        path = (group or {}).get("path") or ""
        if not path or path.count("/") != 1:
            return False
        return any(
            candidate == path or candidate.startswith(path + "/")
            for candidate in ((g or {}).get("path") or "" for g in admin.get_user_groups(user_id) or [])
        )
    except Exception as error:
        logger.warning("App access organisation lookup failed error=%s", type(error).__name__)
        raise OrganizationLookupFailed from None


MAX_GROUPS = 100
MAX_MEMBERS = 2000


def organization_members(organization_id):
    """The enabled people of an organisation and its teams: id and name, nothing else.

    What the grant form offers. The app still checks that the person is a
    member of the tenant before it writes anything. Fails rather than
    truncating, as the app's own lookup does.
    """
    try:
        admin = get_keycloak_admin()
        group = admin.get_group(organization_id) or {}
        teams = group.get("subGroups") or []
        if len(teams) + 1 > MAX_GROUPS:
            raise OrganizationLookupFailed
        people = {}
        for group_id in [organization_id, *(team["id"] for team in teams)]:
            for member in get_all_group_members(admin, group_id):
                if member.get("enabled") is not True or not member.get("id"):
                    continue
                full_name = f"{member.get('firstName') or ''} {member.get('lastName') or ''}".strip()
                people[member["id"]] = full_name or member.get("username") or ""
                if len(people) > MAX_MEMBERS:
                    raise OrganizationLookupFailed
    except OrganizationLookupFailed:
        raise
    except Exception as error:
        logger.warning("App access member lookup failed error=%s", type(error).__name__)
        raise OrganizationLookupFailed from None
    return [{"id": person_id, "name": name} for person_id, name in sorted(people.items(), key=lambda p: p[1].lower())]


def answer(outcome):
    if outcome.kind == relay.OK:
        return Response(outcome.body, status=outcome.status)
    if outcome.kind == relay.REFUSED:
        return Response({"outcome": relay.REFUSED, "code": outcome.code}, status=outcome.status)
    if outcome.kind == relay.NOT_SENT:
        return Response(
            {"outcome": relay.NOT_SENT, "code": "exchange_failed"}, status=status.HTTP_503_SERVICE_UNAVAILABLE
        )
    return Response({"outcome": relay.UNKNOWN, "code": "outcome_unknown"}, status=status.HTTP_502_BAD_GATEWAY)


class RelayView(APIView):
    """Shared checks. A request never chooses where the relay sends or whose tenant it is."""

    keycloak_scopes = SIGNED_IN

    def relay(self, request, app_id, organization_id, route, **options):
        app = configured_apps().get(app_id)
        if app is None:
            return Response({"detail": "Unknown app."}, status=status.HTTP_404_NOT_FOUND)
        claims = retrieve_verified_token_claims(request)
        token = bearer_token(request)
        subject = claims.get("sub") if claims else None
        if not subject or not token:
            return Response({"detail": "Sign in to continue."}, status=status.HTTP_401_UNAUTHORIZED)
        try:
            member = belongs_to_organization(subject, organization_id)
        except OrganizationLookupFailed:
            return Response({"detail": "Identity provider unavailable."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        if not member:
            return Response({"detail": "Not a member of this organization."}, status=status.HTTP_403_FORBIDDEN)
        return answer(relay.call_app(app, route, subject_token=token, expected_subject=subject, **options))


class AppListView(APIView):
    """The apps with an App access tab for this organisation: id and label only.

    With ``?organization=<id>`` the list is empty unless the signed-in person
    belongs to that organisation (or the identity provider cannot say), so the
    tab is only offered where it can work.
    """

    keycloak_scopes = {"GET": "user:read"}

    def get(self, request):
        apps = [{"id": app.app_id, "label": app.label} for app in configured_apps().values()]
        organization_id = request.query_params.get("organization")
        if not apps or organization_id is None:
            return Response(apps)
        subject = (retrieve_verified_token_claims(request) or {}).get("sub")
        try:
            return Response(apps if subject and belongs_to_organization(subject, organization_id) else [])
        except OrganizationLookupFailed:
            return Response([])


class MemberListView(RelayView):
    """Who the grant form can offer: the organisation's own people, from Core's directory.

    Only for someone the app treats as a tenant admin: the app is asked for
    the grants first, and the people are returned only when it answers them.
    """

    def get(self, request, app_id, organization_id):
        checked = self.relay(request, app_id, organization_id, "grants")
        if checked.status_code != status.HTTP_200_OK:
            return checked
        try:
            return Response(organization_members(organization_id))
        except OrganizationLookupFailed:
            return Response({"detail": "Identity provider unavailable."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)


class RoleCatalogueView(RelayView):
    def get(self, request, app_id, organization_id):
        return self.relay(request, app_id, organization_id, "catalogue")


class GrantListView(RelayView):
    def get(self, request, app_id, organization_id):
        return self.relay(request, app_id, organization_id, "grants")

    def post(self, request, app_id, organization_id):
        data = request.data if isinstance(request.data, dict) else {}
        subject, role = data.get("subject"), data.get("role")
        if not (isinstance(subject, str) and SUBJECT.match(subject) and isinstance(role, str) and ROLE.match(role)):
            return Response({"outcome": relay.REFUSED, "code": "invalid"}, status=status.HTTP_400_BAD_REQUEST)
        # Two fields, nothing else: not a tenant, not an address, not who granted.
        return self.relay(request, app_id, organization_id, "grant", body={"subject": subject, "role": role})


class GrantDetailView(RelayView):
    def delete(self, request, app_id, organization_id, grant_id):
        return self.relay(request, app_id, organization_id, "revoke", path_id=grant_id)


class TenantAdminListView(RelayView):
    def get(self, request, app_id, organization_id):
        return self.relay(request, app_id, organization_id, "tenant_admins")

"""Requests a tenant sends to outside participants: the screen-facing API (SPEED-1294).

A dataspace_user of the tenant drafts a request for an outside offer; a dataspace_manager sends it and accepts
or refuses the resulting agreement; the tenant's connector carries it out (the connector-facing API lives in
``dataspace``). Every list and lookup is scoped to the caller's tenant, so another tenant's request answers the
same 404 as a missing one. The connector that claimed a request is never returned.
"""

import logging
from uuid import UUID

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from drf_yasg.utils import swagger_auto_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from audit_log.models import AuditLog
from core.permissions import IsKeycloakAuthenticated
from dataspace.connector_management import get_connector_management
from dataspace.models import DataspaceOutgoingRequest
from users.display_names import display_names
from utils.audit_logger import audit_logger
from utils.keycloak_auth import get_current_user_id

from . import views as approval_views
from .outgoing_serializers import (
    NoBodySerializer,
    OutgoingRequestCreateSerializer,
    OutgoingRequestRefuseSerializer,
    OutgoingRequestSerializer,
    OutgoingRequestUpdateSerializer,
)
from .permissions import IsSingleOrganizationDataspaceMember
from .views import (
    DATASPACE_MANAGER_ROLE,
    DATASPACE_USER_ROLE,
    _caller_roles,
    _caller_team_ids,
    _resolve_caller_tenant,
)

logger = logging.getLogger(__name__)

Status = DataspaceOutgoingRequest.Status

DRAFT_SCOPE = "dataspace-outgoing-request:draft"
SEND_SCOPE = "dataspace-outgoing-request:send"
READ_SCOPE = "dataspace-outgoing-request:read"

# A manager can cancel until the request has ended, including one stuck in transferring.
CANCELLABLE = (
    Status.SENT,
    Status.CLAIMED,
    Status.NEGOTIATING,
    Status.AGREEMENT_PENDING,
    Status.ACCEPTED,
    Status.TRANSFERRING,
)

_CONFLICT = {"error": "The request is not in a status that allows this, or it has just changed."}


def _audit(event_type, outgoing, user_id, *, tenant, **extra):
    audit_logger.log_event(
        event_type=event_type,
        resource_type="dataspace_outgoing_request",
        resource_id=outgoing.id,
        user_id=user_id,
        metadata={
            "sovereign_tenant": tenant.org_name,
            "sovereign_tenant_id": str(tenant.id),
            "team_id": outgoing.team_id,
            "publisher_did": outgoing.publisher_did,
            "asset_id": outgoing.asset_id,
            "status": outgoing.status,
            **extra,
        },
    )


def _record(event_type, outgoing, user_id, *, tenant, **extra):
    """Write the audit row of a change that is being made, inside the same transaction as the change.

    Unlike ``_audit`` it raises when the row cannot be written, so the change is rolled back and the request
    fails: no draft, edit, discard or decision is ever made without its trail. ``_audit`` (best-effort) is only
    for a refused attempt, where nothing changed.
    """
    AuditLog.objects.create(
        event_type=event_type,
        user_id=UUID(str(user_id)),
        resource_type="dataspace_outgoing_request",
        resource_id=outgoing.id,
        metadata={
            "sovereign_tenant": tenant.org_name,
            "sovereign_tenant_id": str(tenant.id),
            "team_id": outgoing.team_id,
            "publisher_did": outgoing.publisher_did,
            "asset_id": outgoing.asset_id,
            "status": outgoing.status,
            **extra,
        },
    )


def _notify(hook, outgoing):
    """Tell the connector management seam. A failure there never undoes the decision."""
    try:
        getattr(get_connector_management(), hook)(outgoing)
    except Exception as exc:
        logger.error("connector management hook failed hook=%s exception_type=%s", hook, exc.__class__.__name__)


def _lookup(tenant, request_id, *, viewer=None, sees_all_drafts=False):
    """The tenant's request, or None. With ``viewer``, another person's draft is not found, unless
    ``sees_all_drafts`` (a manager reading)."""
    queryset = DataspaceOutgoingRequest.objects.filter(sovereign_tenant=tenant, pk=request_id)
    if viewer is not None:
        queryset = _visible_to(queryset, viewer, sees_all_drafts=sees_all_drafts)
    return queryset.first()


def _not_found():
    return Response({"error": "Request not found."}, status=status.HTTP_404_NOT_FOUND)


def _unresolved_user():
    return Response({"error": "Unable to resolve current user."}, status=status.HTTP_401_UNAUTHORIZED)


def _require_role(request, *roles):
    """403 unless the caller holds one of the (additive) roles."""
    if not _caller_roles(request).intersection(roles):
        return Response({"error": f"You need the {' or '.join(roles)} role."}, status=status.HTTP_403_FORBIDDEN)
    return None


def _organization_path(admin, tenant):
    """The Keycloak path of the tenant's organization group, e.g. ``/Acme Org``, or ``""`` when it has none."""
    if not tenant.keycloak_group_id:
        return ""
    return str((admin.get_group(tenant.keycloak_group_id) or {}).get("path") or "")


def _is_team_path(team_path, organization_path):
    """Whether ``team_path`` is a group below the organization, not the organization itself."""
    if not organization_path or organization_path == "/":
        return False
    return team_path.startswith(f"{organization_path}/") and len(team_path) > len(organization_path) + 1


def _is_team_of_tenant(tenant, team_id):
    """Whether the group is a team of the tenant's organization, and not the organization group itself, the
    Governance Group or a team of another organization. Fails closed when Keycloak cannot be read, and for a tenant
    not linked to its organization's group: its stored name may now be another organization's (SPEED-1592)."""
    if not tenant.keycloak_group_id:
        return False
    try:
        admin = approval_views.get_keycloak_admin()
        organization_path = _organization_path(admin, tenant)
        team_path = str((admin.get_group(team_id) or {}).get("path") or "")
    except Exception:
        return False
    return _is_team_path(team_path, organization_path)


def _team_names(tenant, team_ids):
    """The display name of each team, keyed by its Keycloak group id (SPEED-1470).

    A request carries only its team's id, and a manager is rarely in the team, so the screens cannot name it
    from the viewer's own teams. Each distinct team is read once per response. Only a team inside the tenant's
    organization is named, so a request never shows another organization's group. The names are for display
    only: a team that cannot be read, was removed or sits elsewhere is left out (its ``team_name`` is null),
    and Keycloak being unreadable leaves them all out rather than failing the request.
    """
    team_ids = {team_id for team_id in team_ids if team_id}
    if not team_ids:
        return {}
    try:
        admin = approval_views.get_keycloak_admin()
        organization_path = _organization_path(admin, tenant)
    except Exception as exc:
        logger.warning("team names unavailable: organization unreadable exception_type=%s", exc.__class__.__name__)
        return {}
    names = {}
    for team_id in team_ids:
        try:
            team = admin.get_group(team_id) or {}
        except Exception:
            continue
        name = team.get("name")
        if name and _is_team_path(str(team.get("path") or ""), organization_path):
            names[team_id] = str(name)
    return names


def _names_context(tenant, rows):
    """Serializer context naming the teams and people on ``rows``: one Keycloak read per distinct team and one
    query for every person's display name, however many rows (SPEED-1470)."""
    people = set()
    for row in rows:
        people.update((row.drafted_by_keycloak_id, row.sent_by_keycloak_id, row.accepted_by_keycloak_id))
    return {
        "team_names": _team_names(tenant, [row.team_id for row in rows]),
        "display_names": display_names(people),
    }


def _serialized(tenant, outgoing):
    """One request as the screens get it, with its team's and people's names."""
    return OutgoingRequestSerializer(outgoing, context=_names_context(tenant, [outgoing])).data


def _require_team(request, team_id, tenant):
    """403 unless the caller is in the team and the team belongs to the caller's tenant."""
    if team_id not in _caller_team_ids(request) or not _is_team_of_tenant(tenant, team_id):
        return Response({"error": "You are not a member of that team."}, status=status.HTTP_403_FORBIDDEN)
    return None


def _visible_to(queryset, user_id, *, sees_all_drafts=False):
    """What a person can see of the tenant's requests: every request that was sent, and drafts as follows.

    A dataspace_user sees only their own drafts. A dataspace_manager sees every draft of the tenant, because
    they are the ones who send them. Editing and discarding stay with the author (see the detail view).
    """
    if sees_all_drafts:
        return queryset
    return queryset.filter(~Q(status=Status.DRAFT) | Q(drafted_by_keycloak_id=user_id))


def _sees_all_drafts(request):
    return DATASPACE_MANAGER_ROLE in _caller_roles(request)


class OutgoingRequestsView(APIView):
    """Lists the tenant's outgoing requests, and drafts a new one."""

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"GET": READ_SCOPE, "POST": DRAFT_SCOPE}

    @swagger_auto_schema(
        operation_summary="List the requests my tenant sent",
        tags=["Dataspace"],
        operation_description="Newest first. Filter with `?status=`. Scoped to the caller's tenant.",
        responses={200: OutgoingRequestSerializer(many=True)},
    )
    def get(self, request):
        denied = _require_role(request, DATASPACE_USER_ROLE, DATASPACE_MANAGER_ROLE)
        if denied is not None:
            return denied
        tenant, error = _resolve_caller_tenant(request)
        if error is not None:
            return error

        queryset = _visible_to(
            DataspaceOutgoingRequest.objects.filter(sovereign_tenant=tenant),
            get_current_user_id(request),
            sees_all_drafts=_sees_all_drafts(request),
        )
        wanted = request.query_params.get("status")
        if wanted:
            if wanted not in Status.values:
                return Response({"error": f"Unknown status '{wanted}'."}, status=status.HTTP_400_BAD_REQUEST)
            queryset = queryset.filter(status=wanted)
        rows = list(queryset.order_by("-created_at", "-id"))
        return Response(OutgoingRequestSerializer(rows, many=True, context=_names_context(tenant, rows)).data)

    @swagger_auto_schema(
        operation_summary="Draft a request for an outside participant's data",
        tags=["Dataspace"],
        request_body=OutgoingRequestCreateSerializer,
        responses={201: OutgoingRequestSerializer},
    )
    def post(self, request):
        denied = _require_role(request, DATASPACE_USER_ROLE)
        if denied is not None:
            return denied
        tenant, error = _resolve_caller_tenant(request)
        if error is not None:
            return error
        user_id = get_current_user_id(request)
        if not user_id:
            return _unresolved_user()

        body = OutgoingRequestCreateSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        denied = _require_team(request, body.validated_data["team_id"], tenant)
        if denied is not None:
            return denied

        with transaction.atomic():
            outgoing = DataspaceOutgoingRequest.objects.create(
                sovereign_tenant=tenant, drafted_by_keycloak_id=user_id, **body.validated_data
            )
            _record("DATASPACE_OUTGOING_REQUEST_DRAFTED", outgoing, user_id, tenant=tenant)
        return Response(_serialized(tenant, outgoing), status=status.HTTP_201_CREATED)


class OutgoingRequestDetailView(APIView):
    """Shows, edits or deletes one request. Editing and deleting are for drafts only, and for the draft's author
    alone: anyone else gets the 404 of a missing request. Reading a draft is the author's, and a manager's."""

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"GET": READ_SCOPE, "PATCH": DRAFT_SCOPE, "DELETE": DRAFT_SCOPE}

    def get(self, request, request_id):
        denied = _require_role(request, DATASPACE_USER_ROLE, DATASPACE_MANAGER_ROLE)
        if denied is not None:
            return denied
        tenant, error = _resolve_caller_tenant(request)
        if error is not None:
            return error
        outgoing = _lookup(
            tenant, request_id, viewer=get_current_user_id(request), sees_all_drafts=_sees_all_drafts(request)
        )
        if outgoing is None:
            return _not_found()
        return Response(_serialized(tenant, outgoing))

    @swagger_auto_schema(request_body=OutgoingRequestUpdateSerializer, responses={200: OutgoingRequestSerializer})
    def patch(self, request, request_id):
        denied = _require_role(request, DATASPACE_USER_ROLE)
        if denied is not None:
            return denied
        tenant, error = _resolve_caller_tenant(request)
        if error is not None:
            return error
        user_id = get_current_user_id(request)
        outgoing = _lookup(tenant, request_id, viewer=user_id)
        if outgoing is None:
            return _not_found()

        body = OutgoingRequestUpdateSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        if "team_id" in body.validated_data:
            denied = _require_team(request, body.validated_data["team_id"], tenant)
            if denied is not None:
                return denied

        # QuerySet.update skips auto_now, so the edit time is written with the change.
        with transaction.atomic():
            changed = DataspaceOutgoingRequest.objects.filter(pk=outgoing.pk, status=Status.DRAFT).update(
                updated_at=timezone.now(), **body.validated_data
            )
            if not changed:
                return Response(_CONFLICT, status=status.HTTP_409_CONFLICT)
            outgoing.refresh_from_db()
            _record(
                "DATASPACE_OUTGOING_REQUEST_EDITED",
                outgoing,
                user_id,
                tenant=tenant,
                changed=sorted(body.validated_data),
            )
        return Response(_serialized(tenant, outgoing))

    def delete(self, request, request_id):
        denied = _require_role(request, DATASPACE_USER_ROLE)
        if denied is not None:
            return denied
        tenant, error = _resolve_caller_tenant(request)
        if error is not None:
            return error
        user_id = get_current_user_id(request)
        outgoing = _lookup(tenant, request_id, viewer=user_id)
        if outgoing is None:
            return _not_found()

        # The row goes, and the audit entry written with it is what keeps what was discarded.
        with transaction.atomic():
            deleted, _ = DataspaceOutgoingRequest.objects.filter(pk=outgoing.pk, status=Status.DRAFT).delete()
            if not deleted:
                return Response(_CONFLICT, status=status.HTTP_409_CONFLICT)
            _record("DATASPACE_OUTGOING_REQUEST_DISCARDED", outgoing, user_id, tenant=tenant)
        return Response(status=status.HTTP_204_NO_CONTENT)


class _ManagerActionView(APIView):
    """Base for the acts only a tenant's dataspace_manager may do on one of its requests.

    Subclasses name the move (`from_statuses` -> `to_status`), the audit event, the hook and, when the act takes
    one, a body serializer. The move is a conditional update: a wrong status or a concurrent change is a 409.
    """

    permission_classes = [IsKeycloakAuthenticated, IsSingleOrganizationDataspaceMember]
    keycloak_scopes = {"POST": SEND_SCOPE}

    manager_step = ""
    from_statuses = ()
    to_status = None
    event_type = ""
    hook = ""
    body_serializer = NoBodySerializer

    def fields_for_move(self, validated, user_id, now):
        """Extra columns written together with the status."""
        return {}

    def audit_extra(self, outgoing, validated):
        return {}

    def _deny(self, request, request_id, user_id, reason):
        """A refusal. A member of the tenant leaves a trace; anyone else leaves none."""
        tenant, _ = _resolve_caller_tenant(request)
        if tenant is not None:
            outgoing = _lookup(tenant, request_id)
            if outgoing is not None:
                _audit(
                    "DATASPACE_OUTGOING_REQUEST_DENIED",
                    outgoing,
                    user_id,
                    tenant=tenant,
                    reason=reason,
                    attempted=self.manager_step,
                )
        return Response(
            {"error": "You do not hold the dataspace_manager role for this tenant."},
            status=status.HTTP_403_FORBIDDEN,
        )

    def post(self, request, request_id):
        user_id = get_current_user_id(request)
        if not user_id:
            return _unresolved_user()
        if DATASPACE_MANAGER_ROLE not in _caller_roles(request):
            return self._deny(request, request_id, user_id, "manager_role_required")

        tenant, error = _resolve_caller_tenant(request)
        if error is not None:
            return error
        outgoing = _lookup(tenant, request_id)
        if outgoing is None:
            return _not_found()

        body = self.body_serializer(data=request.data)
        body.is_valid(raise_exception=True)
        validated = body.validated_data

        now = timezone.now()
        with transaction.atomic():
            moved = DataspaceOutgoingRequest.move(
                outgoing.pk, self.from_statuses, self.to_status, **self.fields_for_move(validated, user_id, now)
            )
            if not moved:
                return Response(_CONFLICT, status=status.HTTP_409_CONFLICT)
            outgoing.refresh_from_db()
            _record(self.event_type, outgoing, user_id, tenant=tenant, **self.audit_extra(outgoing, validated))
        _notify(self.hook, outgoing)
        return Response(_serialized(tenant, outgoing))


class SendOutgoingRequestView(_ManagerActionView):
    manager_step = "send"
    from_statuses = (Status.DRAFT,)
    to_status = Status.SENT
    event_type = "DATASPACE_OUTGOING_REQUEST_SENT"
    hook = "on_sent"

    def fields_for_move(self, validated, user_id, now):
        return {"sent_by_keycloak_id": user_id, "sent_at": now}


class AcceptAgreementView(_ManagerActionView):
    manager_step = "accept"
    from_statuses = (Status.AGREEMENT_PENDING,)
    to_status = Status.ACCEPTED
    event_type = "DATASPACE_OUTGOING_REQUEST_AGREEMENT_ACCEPTED"
    hook = "on_accepted"

    def fields_for_move(self, validated, user_id, now):
        return {"accepted_by_keycloak_id": user_id, "accepted_at": now}

    def audit_extra(self, outgoing, validated):
        return {"agreement_id": outgoing.agreement_id}


class RefuseAgreementView(_ManagerActionView):
    manager_step = "refuse"
    from_statuses = (Status.AGREEMENT_PENDING,)
    to_status = Status.REFUSED
    event_type = "DATASPACE_OUTGOING_REQUEST_AGREEMENT_REFUSED"
    hook = "on_refused"
    body_serializer = OutgoingRequestRefuseSerializer

    def fields_for_move(self, validated, user_id, now):
        return {"refusal_reason": validated["reason"].strip()}

    def audit_extra(self, outgoing, validated):
        return {"agreement_id": outgoing.agreement_id, "reason": outgoing.refusal_reason}


class CancelOutgoingRequestView(_ManagerActionView):
    manager_step = "cancel"
    from_statuses = CANCELLABLE
    to_status = Status.CANCELLED
    event_type = "DATASPACE_OUTGOING_REQUEST_CANCELLED"
    hook = "on_cancelled"

"""The tenant's dataspace activity: which audit rows it sees, and their shape (SPEED-1468).

The rows are the shared ``AuditLog`` rows the generic audit trail (#1342)
reads as well, so this module only selects and shapes them; it writes nothing.

Each row is tied to a tenant through what the writer recorded, never through
anything the caller sends:

* publication rows (drafting, team and organization review, revoke, manual
  review, access-request decisions) by the publication's asset id, which is
  their ``resource_id``. A deleted publication (a discarded draft, a deleted
  data product) still belongs to the tenant through its decision snapshots or
  the tenant id the row recorded, but only when no publication holds that
  asset id any more, so a live publication's tenant always wins. The tenant's
  name is never used: it can be renamed or reused, and a row that recorded no
  tenant id and has no decision snapshot is left out rather than guessed at;
* role rows by the organization's Keycloak group id in ``metadata``. A refused
  role change only counts once the actor was confirmed as that organization's
  recorded admin: before that the organization id is whatever the caller sent,
  and another tenant's attempt must never show up here;
* connector rows (``source = dataspace_connector``): an asset event by the
  asset id of one of the tenant's publications, and only when it was sent by a
  connector that serves that publication's tenant (``DataspaceConnector``,
  SPEED-1288), so another tenant's connector cannot write into the feed by
  naming the asset. A transfer event by the id of one of the tenant's
  transfers, and only when it was sent by the connector that started that
  transfer: unmapping a tenant is not retroactive for transfers already
  started (see ``DataspaceConnector``), so the transfer's own record is the
  proof. A transfer event names no asset here: one that carries a tenant's
  asset id but no transfer of the tenant's is left out;
* the transfer worker's delivery rows (``source = transfer_worker``, SPEED-1289)
  by the publication id the worker recorded from the transfer's own record;
* rows about a request the tenant sent, by the request id or, once discarded, the recorded tenant id.

The connector's per-call rows (``DATASPACE_ADAPTER_CALL``) are its plumbing,
carry its Idempotency-Key and name no tenant; they are never shown, and
neither is a connector event the access-request queue marked ``ignored``.

A row's summary is built from fixed text, counts and enum values only, never
from ``metadata`` strings or the connector's ``payload``, so no token, secret
or free text a caller or connector wrote can come back through it.
"""

import uuid

from django.db.models import Q

from audit_log.models import AuditLog
from audit_log.search import people_named
from dataspace.models import (
    DataspaceAccessRequest,
    DataspaceConnector,
    DataspaceOutgoingRequest,
    DataspacePublication,
    DataspaceTransfer,
)
from dataspace.views import ASSET_URN_PREFIX, TRANSFER_URN_PREFIX

from .models import PublicationApprovalDecision

CONNECTOR_SOURCE = "dataspace_connector"
WORKER_SOURCE = "transfer_worker"
OUTGOING_CONNECTOR_SOURCE = "adapter_api"
OUTGOING_EXPIRY_SOURCE = "outgoing_request_expiry"
CONNECTOR_ACTOR = "connector"
WORKER_ACTOR = "system"
WORKER_DISPLAY_NAME = "transfer worker"
EXPIRY_DISPLAY_NAME = "request expiry"
OUTGOING_RESOURCE_TYPE = "dataspace_outgoing_request"

# --- Publication rows: resource_type "dataspace_publication", resource_id the asset id.
_PUBLICATION_SUMMARIES = {
    "DATASPACE_PUBLICATION_DRAFT_CREATED": "Drafted a publication",
    "DATASPACE_PUBLICATION_SUBMITTED": "Submitted the publication for review",
    "DATASPACE_PUBLICATION_DRAFT_DISCARDED": "Discarded a draft",
    "DATASPACE_PUBLICATION_WITHDRAWN": "Withdrew the publication from review",
    "DATASPACE_PUBLICATION_TEAM_APPROVED": "Approved the publication in team review",
    "DATASPACE_PUBLICATION_TEAM_CHANGES_REQUESTED": "Asked for changes in team review",
    "DATASPACE_PUBLICATION_TEAM_REJECTED": "Rejected the publication in team review",
    "DATASPACE_PUBLICATION_TEAM_REVIEW_DENIED": "Team review attempt refused",
    "DATASPACE_PUBLICATION_APPROVED": "Approved the publication in organization review",
    "DATASPACE_PUBLICATION_CHANGES_REQUESTED": "Asked for changes in organization review",
    "DATASPACE_PUBLICATION_REJECTED": "Rejected the publication in organization review",
    # The outcome picks one of two fixed texts below; the machine reason of a
    # refusal stays in the audit row (SPEED-1285).
    "DATASPACE_PUBLICATION_RULEBOOK_CHECKED": "Checked against the dataspace rulebook",
    "DATASPACE_PUBLICATION_APPROVAL_DENIED": "Organization review attempt refused",
    "DATASPACE_PUBLICATION_REVOKED": "Revoked the live publication",
    "DATASPACE_PUBLICATION_REVOKE_DENIED": "Revoke attempt refused",
    # Written once SPEED-1291 (manual review of received requests) lands.
    "DATASPACE_PUBLICATION_MANUAL_REVIEW_CHANGED": "Changed manual review",
    "DATASPACE_ACCESS_REQUEST_APPROVED": "Approved a received access request",
    "DATASPACE_ACCESS_REQUEST_DECLINED": "Declined a received access request",
    "DATASPACE_ACCESS_REQUEST_DECIDE_DENIED": "Access request decision refused",
}

# --- Role rows: resource_type "user", the organization's group id in metadata.
_ROLE_SUMMARIES = {
    "DATASPACE_ROLE_GRANTED": "Granted a dataspace role",
    "DATASPACE_ROLE_REVOKED": "Revoked a dataspace role",
    "DATASPACE_ROLE_CHANGE_DENIED": "Dataspace role change refused",
}

# The refusals whose organization id is not the caller's word: ``DataspaceRoleGrantsView`` writes them after
# confirming the actor as the organization's recorded admin, and ``TeamDataspaceRolesView`` writes the id from the
# caller's own team. The organization admin's other refusals carry an organization id taken from the request body:
# ``not_organization_admin_of_target`` is shown only when marked ``organization_verified`` (see ``_role_rows``).
_ROLE_REFUSALS_BY_THE_ORGANIZATIONS_ADMIN = (
    "member_out_of_scope",
    "organization_not_joined",
    "tenant_suspended",
    "member_in_multiple_organizations",
    "manager_only_to_self",
    "manager_role_is_automatic",
    "own_manager_role_is_kept",
    "target_not_a_manager_holder",
    "target_not_a_standard_user",
    "team_admin_without_dataspace_user",
)

_ROLE_NAMES = {"dataspace_user", "dataspace_manager"}

# --- Connector rows: written by POST /api/dataspace/audit.
_ASSET_EVENT_SUMMARIES = {
    "NEGOTIATION_REQUESTED": "Access to the asset was requested",
    "NEGOTIATION_AGREED": "Access to the asset was agreed",
    "NEGOTIATION_DECLINED": "Access to the asset was declined",
    "POLICY_VIOLATION_OBSERVED": "A policy violation was observed",
    "ASSET_CATALOGUE_REGISTERED": "The asset was registered in the catalogue",
    "ASSET_CATALOGUE_WITHDRAWN": "The asset was withdrawn from the catalogue",
}
_TRANSFER_EVENT_SUMMARIES = {
    "TRANSFER_STARTED": "A transfer started",
    "TRANSFER_COMPLETED": "A transfer completed",
    "TRANSFER_FAILED": "A transfer failed",
    "TRANSFER_TERMINATED": "A transfer was stopped",
}
# --- Delivery rows: written by the transfer worker from the transfer's own record.
_DELIVERY_EVENT_SUMMARIES = {
    "DATASPACE_TRANSFER_STARTED": "Delivery of a transfer started",
    "DATASPACE_TRANSFER_COMPLETED": "Delivery of a transfer completed",
    "DATASPACE_TRANSFER_FAILED": "Delivery of a transfer failed",
    "DATASPACE_TRANSFER_TERMINATED": "Delivery of a transfer was stopped before it began",
}

# --- Requests we sent: resource_type "dataspace_outgoing_request", resource_id the request id.
_OUTGOING_REQUEST_SUMMARIES = {
    "DATASPACE_OUTGOING_REQUEST_DRAFTED": "Drafted a request to a partner",
    "DATASPACE_OUTGOING_REQUEST_EDITED": "Edited a draft request",
    "DATASPACE_OUTGOING_REQUEST_DISCARDED": "Discarded a draft request",
    "DATASPACE_OUTGOING_REQUEST_SENT": "Sent the request",
    "DATASPACE_OUTGOING_REQUEST_CANCELLED": "Cancelled the request",
    "DATASPACE_OUTGOING_REQUEST_CLAIMED": "The connector picked up the request",
    "DATASPACE_OUTGOING_REQUEST_NEGOTIATING": "The connector started negotiating",
    "DATASPACE_OUTGOING_REQUEST_AGREEMENT_RECEIVED": "The partner offered an agreement",
    "DATASPACE_OUTGOING_REQUEST_AGREEMENT_ACCEPTED": "Accepted the agreement",
    "DATASPACE_OUTGOING_REQUEST_AGREEMENT_REFUSED": "Refused the agreement",
    "DATASPACE_OUTGOING_REQUEST_DECLINED": "The partner declined the request",
    "DATASPACE_OUTGOING_REQUEST_TRANSFERRING": "The transfer started",
    "DATASPACE_OUTGOING_REQUEST_RECEIVED": "The data was received",
    "DATASPACE_OUTGOING_REQUEST_FAILED": "The request failed",
    "DATASPACE_OUTGOING_REQUEST_EXPIRED": "The agreement expired unanswered",
    "DATASPACE_OUTGOING_REQUEST_DENIED": "Request action refused",
}

_SUMMARIES = {
    **_PUBLICATION_SUMMARIES,
    **_ROLE_SUMMARIES,
    **_ASSET_EVENT_SUMMARIES,
    **_TRANSFER_EVENT_SUMMARIES,
    **_DELIVERY_EVENT_SUMMARIES,
    **_OUTGOING_REQUEST_SUMMARIES,
}

ACTIVITY_EVENT_TYPES = tuple(_SUMMARIES)
_TRANSFER_RESOURCE_TYPES = (*_TRANSFER_EVENT_SUMMARIES, *_DELIVERY_EVENT_SUMMARIES)

_DENIED_REASONS = {
    "self_approval_refused": "the reviewer drafted it",
    "team_reviewer_cannot_decide": "the reviewer decided its team review",
    "stale_revision": "the reviewer saw an older revision",
    "not_team_admin": "the reviewer is not the team's admin",
    "self_review_refused": "the reviewer drafted it",
    "not_live": "it is not live",
    "member_out_of_scope": "the member is not in the organization",
    "member_in_multiple_organizations": "the member belongs to more than one organization",
    "organization_not_joined": "the organization has not joined the dataspace",
    "tenant_suspended": "the organization's dataspace access is suspended",
    "not_organization_admin_of_target": "the person is not the organization's admin",
    "target_not_a_standard_user": "the member is not a standard user",
    "team_admin_without_dataspace_user": "the team admin does not hold the Dataspace User role",
    "manager_only_to_self": "the manager role can only be given to the organization admin",
    "manager_role_is_automatic": "the manager role is given automatically, not by hand",
    "own_manager_role_is_kept": "the organization admin cannot remove the manager role from themselves",
    "target_not_a_manager_holder": "the member does not hold the manager role",
    "manager_role_required": "the person does not hold the manager role",
}


_ASSET_ID_PREFIXES = (ASSET_URN_PREFIX,)
_TRANSFER_ID_PREFIXES = (ASSET_URN_PREFIX, TRANSFER_URN_PREFIX)


def _id_forms(values, prefixes):
    """The forms an id is sent in: the bare UUID and each URN form."""
    ids = []
    for value in values:
        ids.append(str(value))
        ids.extend(f"{prefix}{value}" for prefix in prefixes)
    return ids


def _asset_ids(values):
    return _id_forms(values, _ASSET_ID_PREFIXES)


def _transfer_ids(values):
    return _id_forms(values, _TRANSFER_ID_PREFIXES)


class TenantActivityScope:
    """The audit rows of one caller's tenants, and what the page needs to shape them.

    ``tenants`` are the caller's sovereign tenants and ``group_ids`` the
    Keycloak group ids of the organizations they are. Both come from the
    caller's own group memberships.
    """

    def __init__(self, tenants, group_ids):
        self.tenants = list(tenants)
        self.group_ids = sorted(group_ids)
        self.publications = DataspacePublication.objects.filter(sovereign_tenant__in=self.tenants)

    def queryset(self):
        if not self.tenants:
            return AuditLog.objects.none()
        rows = AuditLog.objects.filter(event_type__in=ACTIVITY_EVENT_TYPES).filter(
            self._publication_rows()
            | self._role_rows()
            | self._connector_rows()
            | self._delivery_rows(self.publications)
            | self._outgoing_request_rows()
        )
        # ``contains`` rather than ``exclude(metadata__queue=...)``: on a row
        # with no ``queue`` key the key comparison is NULL, and NOT NULL would
        # drop every other row too.
        return rows.exclude(metadata__contains={"queue": "ignored"})

    def organization_admin_rows(self, event_types):
        """The ``event_types`` rows that concern these tenants' organizations (#1342).

        What the generic audit trail shows an organization admin: the same
        publication and role rows as ``queryset``, found by the publication, the
        tenant and the organization the writer recorded, never by who acted. A
        refused role change records the caller as the actor and the target
        organization in ``metadata``, so by actor it would show up at the
        caller's organization instead of the target's.

        A change to the team review setting is tied to the tenant it changed:
        its ``resource_id`` is that tenant's id, written by the server.
        """
        if not self.tenants:
            return AuditLog.objects.none()
        team_review_setting = Q(
            event_type="DATASPACE_TEAM_REVIEW_SETTING_CHANGED",
            resource_type="sovereign_tenant",
            resource_id__in=[tenant.id for tenant in self.tenants],
        )
        rows = AuditLog.objects.filter(event_type__in=tuple(event_types)).filter(
            self._publication_rows() | self._role_rows() | team_review_setting
        )
        return rows.exclude(metadata__contains={"queue": "ignored"})

    def for_teams(self, rows, team_ids, user_id):
        """Narrow ``rows`` to what these teams own: their publications and the requests they sent.

        A teammate's draft stays theirs, as in the request views: a request's rows show once it
        was sent, or when ``user_id`` drafted it. A discarded draft is gone, and only its author
        wrote its rows, so only the author's own rows of it show.
        """
        team_ids = sorted({str(team_id) for team_id in team_ids if team_id})
        if not team_ids:
            return rows.none()
        publications = self.publications.filter(data_product__team__id__in=team_ids)
        shown_requests = DataspaceOutgoingRequest.objects.filter(sovereign_tenant__in=self.tenants).filter(
            ~Q(status=DataspaceOutgoingRequest.Status.DRAFT) | Q(drafted_by_keycloak_id=user_id)
        )
        return rows.filter(
            self._about_publications(publications)
            | (
                Q(resource_type=OUTGOING_RESOURCE_TYPE, metadata__team_id__in=team_ids)
                & (Q(resource_id__in=shown_requests.values("id")) | Q(user_id=user_id))
            )
        )

    def for_publication(self, rows, publication_id):
        """Narrow ``rows`` to one of the tenant's publications.

        A publication of another tenant (or none at all) leaves nothing, so
        the filter cannot be used to read another tenant's rows.
        """
        publication = self.publications.filter(pk=publication_id).first()
        if publication is None:
            return rows.none()
        return rows.filter(self._about_publications(self.publications.filter(pk=publication.pk)))

    def search(self, rows, text, keycloak_admin, event_types=()):
        """Narrow ``rows`` to the ones ``text`` matches, as the page shows them.

        A row matches by its event (its code, or a type in ``event_types``:
        the ones whose label on the page contains the text, as the labels are
        translated in the browser), by the person who acted (looked up in
        Keycloak by name, as the audit trail's search does), by the product
        name of the publication it is about, or by its event id. Nothing the
        page hides, such as the audit metadata, is searched.
        """
        text = (text or "").strip()
        if not text:
            return rows
        match = Q(event_type__icontains=text) | Q(id__icontains=text)
        named_types = [event_type for event_type in event_types if event_type in ACTIVITY_EVENT_TYPES]
        if named_types:
            match |= Q(event_type__in=named_types)
        match |= self._about_publications(self.publications.filter(data_product__name__icontains=text))
        if keycloak_admin is not None:
            user_ids = people_named(text, keycloak_admin)
            if user_ids:
                match |= Q(user_id__in=user_ids) & ~platform_rows()
        return rows.filter(match)

    def _about_publications(self, publications):
        """Rows about these publications: their own rows, the connector's about their
        assets and transfers, and the transfer worker's deliveries."""
        about_an_asset = self._asset_events(publications)
        about_a_transfer = self._transfer_events(DataspaceTransfer.objects.filter(publication__in=publications))
        return (
            Q(resource_type="dataspace_publication", resource_id__in=publications.values("asset_id"))
            | (Q(metadata__source=CONNECTOR_SOURCE) & (about_an_asset | about_a_transfer))
            | self._delivery_rows(publications)
        )

    # -- the three families ------------------------------------------------

    def _publication_rows(self):
        tenant_ids = [tenant.id for tenant in self.tenants]
        own_asset_ids = self.publications.values("asset_id")
        # A deleted publication: its asset id is no publication's any more.
        any_asset_ids = DataspacePublication.objects.values("asset_id")
        decided_asset_ids = PublicationApprovalDecision.objects.filter(
            sovereign_tenant_id_snapshot__in=tenant_ids,
            publication_asset_id_snapshot__isnull=False,
        ).values("publication_asset_id_snapshot")
        deleted = ~Q(resource_id__in=any_asset_ids) & (
            Q(resource_id__in=decided_asset_ids)
            | Q(metadata__sovereign_tenant_id__in=[str(tenant_id) for tenant_id in tenant_ids])
        )
        return Q(
            event_type__in=tuple(_PUBLICATION_SUMMARIES),
            resource_type="dataspace_publication",
        ) & (Q(resource_id__in=own_asset_ids) | deleted)

    def _role_rows(self):
        if not self.group_ids:
            return Q(pk__in=[])
        in_organization = Q(resource_type="user", metadata__organization_id__in=self.group_ids)
        return in_organization & (
            Q(event_type__in=("DATASPACE_ROLE_GRANTED", "DATASPACE_ROLE_REVOKED"))
            | Q(
                event_type="DATASPACE_ROLE_CHANGE_DENIED",
                metadata__reason__in=_ROLE_REFUSALS_BY_THE_ORGANIZATIONS_ADMIN,
            )
            # An attempt on this organization by someone who does not administer it. The organization id is the
            # request's, so the row counts only when the group was found when it was written: rows from before the
            # marker, and rows written during a Keycloak outage, carry no marker and reach nobody.
            | Q(
                event_type="DATASPACE_ROLE_CHANGE_DENIED",
                metadata__reason="not_organization_admin_of_target",
                metadata__organization_verified=True,
            )
        )

    @staticmethod
    def _transfer_events(transfers):
        """Transfer events about ``transfers``, sent by the connector that started each.

        Grouped by connector so each group is one id list. A transfer with no
        recorded connector matches nothing, and neither does an event that
        recorded no sender: the empty string is "unknown", never a match.
        """
        by_connector = {}
        for provider_pid, connector_client_id in transfers.values_list("provider_pid", "connector_client_id"):
            if connector_client_id:
                by_connector.setdefault(connector_client_id, []).append(provider_pid)
        matches = Q(pk__in=[])
        for connector_client_id, provider_pids in by_connector.items():
            matches |= Q(
                metadata__connector_client_id=connector_client_id,
                metadata__transfer_id__in=_transfer_ids(provider_pids),
            )
        return Q(event_type__in=tuple(_TRANSFER_EVENT_SUMMARIES)) & matches

    def _asset_events(self, publications):
        """Asset events about ``publications``, sent by a connector serving their tenant.

        Each tenant's publications are matched against the connectors mapped to
        that tenant only, so a connector serving another tenant cannot write an
        event about this tenant's asset into its feed. A tenant no connector
        serves matches nothing, and neither does an event that recorded no
        sender: the empty string is "unknown", never a match.
        """
        assets_by_tenant = {}
        for tenant_id, asset_id in publications.values_list("sovereign_tenant_id", "asset_id"):
            assets_by_tenant.setdefault(tenant_id, []).append(asset_id)
        clients_by_tenant = {}
        for tenant_id, client_id in DataspaceConnector.objects.filter(tenants__in=list(assets_by_tenant)).values_list(
            "tenants", "client_id"
        ):
            clients_by_tenant.setdefault(tenant_id, []).append(client_id)
        matches = Q(pk__in=[])
        for tenant_id, asset_ids in assets_by_tenant.items():
            clients = clients_by_tenant.get(tenant_id)
            if clients:
                matches |= Q(metadata__connector_client_id__in=clients, metadata__asset_id__in=_asset_ids(asset_ids))
        return Q(event_type__in=tuple(_ASSET_EVENT_SUMMARIES)) & matches

    def _connector_rows(self):
        from_the_connector = Q(resource_type="dataspace", metadata__source=CONNECTOR_SOURCE)
        about_an_asset = self._asset_events(self.publications)
        about_a_transfer = self._transfer_events(DataspaceTransfer.objects.filter(publication__in=self.publications))
        return from_the_connector & (about_an_asset | about_a_transfer)

    @staticmethod
    def _delivery_rows(publications):
        """The worker's rows about ``publications``, by the publication id it recorded."""
        publication_ids = list(publications.values_list("pk", flat=True))
        if not publication_ids:
            return Q(pk__in=[])
        return Q(
            resource_type="dataspace",
            metadata__source=WORKER_SOURCE,
            event_type__in=tuple(_DELIVERY_EVENT_SUMMARIES),
            metadata__publication_id__in=publication_ids,
        )

    def _outgoing_request_rows(self):
        """Rows about the requests these tenants sent."""
        tenant_ids = [str(tenant.id) for tenant in self.tenants]
        own_request_ids = DataspaceOutgoingRequest.objects.filter(sovereign_tenant__in=self.tenants).values("id")
        any_request_ids = DataspaceOutgoingRequest.objects.values("id")
        deleted = ~Q(resource_id__in=any_request_ids) & Q(metadata__sovereign_tenant_id__in=tenant_ids)
        return Q(
            event_type__in=tuple(_OUTGOING_REQUEST_SUMMARIES),
            resource_type=OUTGOING_RESOURCE_TYPE,
        ) & (Q(resource_id__in=own_request_ids) | deleted)


PLATFORM_SOURCES = (CONNECTOR_SOURCE, WORKER_SOURCE, OUTGOING_CONNECTOR_SOURCE, OUTGOING_EXPIRY_SOURCE)


def platform_rows():
    """The rows the connector or the platform wrote, not a person.

    ``contains`` rather than ``metadata__source__in``: on a row with no
    ``source`` key the key comparison is NULL, so ``~`` or ``exclude()`` would
    drop every person's row too.
    """
    match = Q(pk__in=[])
    for source in PLATFORM_SOURCES:
        match |= Q(metadata__contains={"source": source})
    return match


# ---------------------------------------------------------------------------
# Row shape. Agreed field set with the generic audit trail (#1342): time,
# type, actor, resource and summary. Nothing else from the row is returned.
# ---------------------------------------------------------------------------


def _is_connector_row(row):
    return row.resource_type == "dataspace" and (row.metadata or {}).get("source") == CONNECTOR_SOURCE


def _is_worker_row(row):
    return row.resource_type == "dataspace" and (row.metadata or {}).get("source") == WORKER_SOURCE


def _is_outgoing_connector_row(row):
    return (
        row.resource_type == OUTGOING_RESOURCE_TYPE and (row.metadata or {}).get("source") == OUTGOING_CONNECTOR_SOURCE
    )


def _is_outgoing_expiry_row(row):
    return row.resource_type == OUTGOING_RESOURCE_TYPE and (row.metadata or {}).get("source") == OUTGOING_EXPIRY_SOURCE


def _is_platform_row(row):
    """A row written by the connector or the platform, not by a person."""
    return (
        _is_connector_row(row) or _is_worker_row(row) or _is_outgoing_connector_row(row) or _is_outgoing_expiry_row(row)
    )


def _display_name(profile):
    if not isinstance(profile, dict):
        return None
    full_name = " ".join(part for part in (profile.get("firstName"), profile.get("lastName")) if part).strip()
    return full_name or profile.get("username") or None


def resolve_display_names(rows, keycloak_admin):
    """Map each user actor id on the page to a display name (or ``None``).

    One Keycloak read per distinct actor on the page; an unreadable profile
    gives ``None`` rather than failing the page.
    """
    names = {}
    for row in rows:
        if _is_platform_row(row):
            continue
        user_id = str(row.user_id)
        if user_id in names:
            continue
        try:
            names[user_id] = _display_name(keycloak_admin.get_user(user_id)) if keycloak_admin else None
        except Exception:
            names[user_id] = None
    return names


_ACCESS_REQUEST_EVENT_TYPES = frozenset(
    {
        "DATASPACE_ACCESS_REQUEST_APPROVED",
        "DATASPACE_ACCESS_REQUEST_DECLINED",
        "DATASPACE_ACCESS_REQUEST_DECIDE_DENIED",
    }
)


def _partner_did(row):
    """The DID of the outside organization a row is about, from the one field
    that holds it for that kind of row; None when it is about no partner."""
    metadata = row.metadata or {}
    if _is_connector_row(row):
        did = metadata.get("actor_did")
    elif _is_worker_row(row):
        did = metadata.get("consumer_did")
    elif row.event_type in _ACCESS_REQUEST_EVENT_TYPES:
        did = metadata.get("requester_did")
    elif row.resource_type == OUTGOING_RESOURCE_TYPE:
        did = metadata.get("publisher_did")
    else:
        did = None
    return did.strip() if isinstance(did, str) and did.strip() else None


class _PageContext:
    """What the page's rows point at: their publications, read in two queries,
    and the names of the partners they name, in one more."""

    def __init__(self, rows, publications, tenants=()):
        asset_ids, transfer_ids = set(), set()
        for row in rows:
            if row.resource_type == "dataspace_publication":
                asset_ids.add(str(row.resource_id))
            elif _is_connector_row(row) or _is_worker_row(row):
                metadata = row.metadata or {}
                if metadata.get("asset_id"):
                    asset_ids.add(_bare_id(metadata["asset_id"]))
                if metadata.get("transfer_id"):
                    transfer_ids.add(_bare_id(metadata["transfer_id"]))

        self.by_asset = {
            str(publication.asset_id): publication
            for publication in publications.filter(asset_id__in=_uuids(asset_ids)).select_related("data_product")
        }
        self.by_transfer = {
            str(transfer.provider_pid): transfer.publication
            for transfer in DataspaceTransfer.objects.filter(
                provider_pid__in=_uuids(transfer_ids), publication__in=publications
            ).select_related("publication__data_product")
        }
        # A partner is named by the organization its connector gave when it
        # asked one of these tenants for data (``requester_org``, as the
        # Transfers list names it); the latest such name wins. Without one,
        # the row carries the DID alone.
        partner_dids = {did for did in map(_partner_did, rows) if did}
        self.partner_names = {}
        if partner_dids and tenants:
            for did, name in (
                DataspaceAccessRequest.objects.filter(sovereign_tenant__in=tenants, requester_did__in=partner_dids)
                .exclude(requester_org="")
                .order_by("requested_at", "id")
                .values_list("requester_did", "requester_org")
            ):
                self.partner_names[did] = name


def _partner(row, context):
    did = _partner_did(row)
    if did is None:
        return None
    return {"did": did, "name": context.partner_names.get(did)}


def _bare_id(value):
    value = str(value)
    for prefix in _TRANSFER_ID_PREFIXES:
        if value.startswith(prefix):
            return value[len(prefix) :]
    return value


def _uuids(values):
    parsed = []
    for value in values:
        try:
            parsed.append(uuid.UUID(value))
        except (ValueError, TypeError):
            continue
    return parsed


def _resource(row, context):
    metadata = row.metadata or {}
    if row.resource_type == "dataspace_publication":
        resource_type, resource_id = "dataspace_publication", str(row.resource_id)
        publication = context.by_asset.get(resource_id)
    elif row.resource_type in ("user", OUTGOING_RESOURCE_TYPE):
        resource_type, resource_id = row.resource_type, str(row.resource_id)
        publication = None
    elif row.event_type in _TRANSFER_RESOURCE_TYPES:
        resource_type, resource_id = "dataspace_transfer", _bare_id(metadata.get("transfer_id") or "")
        publication = context.by_transfer.get(resource_id)
    else:
        resource_type, resource_id = "dataspace_asset", _bare_id(metadata.get("asset_id") or "")
        publication = context.by_asset.get(resource_id)
    return {
        "type": resource_type,
        "id": resource_id,
        "publication_id": publication.pk if publication else None,
        "product_name": publication.data_product.name if publication else None,
    }


def _summary(row):
    metadata = row.metadata or {}
    summary = _SUMMARIES[row.event_type]

    if row.event_type in _ROLE_SUMMARIES:
        role = metadata.get("role")
        if role in _ROLE_NAMES:
            summary = f"{summary}: {role}"
    if row.event_type == "DATASPACE_PUBLICATION_MANUAL_REVIEW_CHANGED" and isinstance(metadata.get("new_value"), bool):
        summary = "Turned manual review on" if metadata["new_value"] else "Turned manual review off"
    if row.event_type == "DATASPACE_PUBLICATION_RULEBOOK_CHECKED" and metadata.get("outcome") in ("passed", "refused"):
        summary = (
            "Passed the dataspace rulebook check"
            if metadata["outcome"] == "passed"
            else "Refused by the dataspace rulebook"
        )
    reason = _DENIED_REASONS.get(metadata.get("reason")) if row.event_type.endswith("_DENIED") else None
    if reason:
        summary = f"{summary}: {reason}"

    revision = metadata.get("revision")
    if row.resource_type == "dataspace_publication" and isinstance(revision, int) and not isinstance(revision, bool):
        if revision > 0:
            summary = f"{summary} (revision {revision})"
    return summary


def _actor(row, names):
    if _is_worker_row(row):
        return {"type": WORKER_ACTOR, "user_id": None, "display_name": WORKER_DISPLAY_NAME}
    if _is_outgoing_expiry_row(row):
        return {"type": WORKER_ACTOR, "user_id": None, "display_name": EXPIRY_DISPLAY_NAME}
    if _is_connector_row(row) or _is_outgoing_connector_row(row):
        return {"type": CONNECTOR_ACTOR, "user_id": None, "display_name": CONNECTOR_ACTOR}
    user_id = str(row.user_id)
    return {"type": "user", "user_id": user_id, "display_name": names.get(user_id)}


def build_rows(rows, scope, keycloak_admin):
    """Shape one page of audit rows. Reads only the fields listed above."""
    rows = list(rows)
    names = resolve_display_names(rows, keycloak_admin)
    context = _PageContext(rows, scope.publications, scope.tenants)
    return [
        {
            "id": str(row.id),
            "time": row.timestamp,
            "type": row.event_type,
            "actor": _actor(row, names),
            "resource": _resource(row, context),
            "partner": _partner(row, context),
            "summary": _summary(row),
        }
        for row in rows
    ]

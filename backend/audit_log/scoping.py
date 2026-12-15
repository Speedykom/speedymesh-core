"""Single source of truth for who can see which AuditLog events.

Implements RFC-0001's access model (adopted from SPEED-510): each admin
tier sees governance/account events for the tier directly below it, with
one exception — data-layer events (pipelines, data contracts, data
products, access requests) are visible only to Team Admin (team-scoped)
and Standard User (their own), never Organization Admin or Super Admin.

Generalizes what backend/dashboard/views.py's SUPER_ADMIN_EVENT_TYPES and
DATA_SCOPE_EVENT_TYPES were each independently approximating, so Recent
Activity's later refactor (SPEED-1213/1215) can import this same table
instead of re-deciding the rule a third time.
"""

from uuid import UUID

from audit_log.membership_cache import cached_org_context, cached_organization, cached_team_context
from audit_log.models import AuditLog

# Governance/account event types, keyed to which inviter/actor tier's
# dashboard should see them. USER_INVITED/INVITATION_ACCEPTED are deliberately
# absent here — both fire across two different inviter tiers through the same
# event_type, so they're scoped separately via metadata.invited_role below,
# not through this table.
GOVERNANCE_EVENT_TIER = {
    "ORGANIZATION_CREATED": "super_admin",
    "ORGANIZATION_DELETED": "super_admin",
    "TEAM_CREATED": "organization_admin",
    "TEAM_DELETED": "organization_admin",
    "TEAM_ADMIN_INVITED": "organization_admin",
    "TEAM_ADMIN_ACCOUNT_ACTIVATED": "organization_admin",
    "ROLE_UPDATED": "super_admin",
    "POLICY_TEAM_MEMBER_REMOVED": "super_admin",
    "SYSTEM_RESTORE_TRIGGERED": "super_admin",
    "BACKUP_PAUSED": "super_admin",
    "BACKUP_RESUMED": "super_admin",
    # A team admin's own actions, seen by their organization admin (agreed on #1342).
    "CONNECTION_ADDRESS_CHANGED": "organization_admin",
    "TEAM_MEMBER_ADD_DENIED": "organization_admin",
    # Membership changes (SPEED-2183): like the refused add above, seen by the organization admin of the
    # actor. Replacing an organization's admin is done by the super admin, who sees it.
    "TEAM_MEMBER_ADDED": "organization_admin",
    "MEMBER_REMOVED": "organization_admin",
    "TEAM_ADMIN_REPLACED": "organization_admin",
    "ORGANIZATION_ADMIN_REPLACED": "super_admin",
}

# What happens to an invitation after it is sent. Like USER_INVITED, each fires
# for every inviter tier through the same event_type, so they follow
# metadata.invited_role rather than a fixed tier.
INVITATION_FOLLOW_UP_EVENT_TYPES = {"INVITATION_ACCEPTED", "INVITATION_CANCELLED", "INVITATION_RESENT"}

# Personal events: whatever the tier, a caller sees only the ones they did
# themselves. The Super Admin is no exception: they have no access to the
# users below the organization admin level, and the audit trail must not be
# the one place that exposes them (agreed with Maryem on #1342).
SELF_VISIBLE_EVENT_TYPES = {
    "PASSWORD_CHANGED",
    "PASSWORD_RESET_COMPLETED",
    "PASSWORD_VERIFICATION_FAILED",
    # A wrong current password while changing the e-mail address (SPEED-1752): the account owner's own trail only.
    "EMAIL_CHANGE_PASSWORD_REJECTED",
}

# People's actions that belong to no tier's hierarchy. The ticket leaves these
# in scope, so the Super Admin sees them, as the Super Admin did before the
# tier scoping (agreed on #1342). The ticket's own exclusions (dataspace
# protocol, sovereign tenant and system-job events) are deliberately in no
# set here, so no tier sees them.
SUPER_ADMIN_ONLY_EVENT_TYPES = {
    # The connector scope is host configuration, written by the platform operator
    # (manage.py or the Django admin) under a synthetic actor, so it stays with the
    # super admin (Sean and Hamza on #1342).
    "DATASPACE_CONNECTOR_SCOPE_CHANGED",
    # Switching a connector off or on is the same kind of host action, by the
    # platform operator (manage.py or the Django admin) (SPEED-1834).
    "DATASPACE_CONNECTOR_SWITCHED_OFF",
    "DATASPACE_CONNECTOR_SWITCHED_ON",
    # MCP grants: their tier is decided in SPEED-1605.
    "MCP_GRANT_CREATED",
    "MCP_GRANT_DENIED",
    "MCP_GRANT_REVOKED",
    "MCP_TOOL_CALL_DENIED",
}

# The dataspace workflow belongs to the organization admin of the organization it concerns, never
# to the super admin, who has no access to the dataspace (Maryem, Sean and Hamza on #1342). These
# rows are scoped by the organization they are about, through the publication, the tenant and
# metadata.organization_id (dataspace_approval/activity.py, SPEED-1468), never by who acted: a
# refused role change records the caller as the actor and the target organization in metadata.
ORGANIZATION_ADMIN_DATASPACE_EVENT_TYPES = {
    # Publication workflow
    "DATASPACE_PUBLICATION_DRAFT_CREATED",
    "DATASPACE_PUBLICATION_DRAFT_DISCARDED",
    "DATASPACE_PUBLICATION_SUBMITTED",
    "DATASPACE_PUBLICATION_WITHDRAWN",
    "DATASPACE_PUBLICATION_TEAM_APPROVED",
    "DATASPACE_PUBLICATION_TEAM_REJECTED",
    "DATASPACE_PUBLICATION_TEAM_CHANGES_REQUESTED",
    "DATASPACE_PUBLICATION_TEAM_REVIEW_DENIED",
    "DATASPACE_PUBLICATION_APPROVED",
    "DATASPACE_PUBLICATION_APPROVAL_DENIED",
    "DATASPACE_PUBLICATION_REJECTED",
    "DATASPACE_PUBLICATION_REVOKED",
    "DATASPACE_PUBLICATION_REVOKE_DENIED",
    "DATASPACE_PUBLICATION_CHANGES_REQUESTED",
    "DATASPACE_PUBLICATION_RULEBOOK_CHECKED",
    "DATASPACE_PUBLICATION_MANUAL_REVIEW_CHANGED",
    # The team review setting and the dataspace roles
    "DATASPACE_TEAM_REVIEW_SETTING_CHANGED",
    "DATASPACE_ROLE_GRANTED",
    "DATASPACE_ROLE_REVOKED",
    "DATASPACE_ROLE_CHANGE_DENIED",
}

# These three are tier-managed-by-target's-role, resolved from
# metadata.target_roles (added by SPEED-1209) rather than a fixed tier here.
TARGET_ROLE_SCOPED_EVENT_TYPES = {"USER_DEACTIVATED", "USER_REACTIVATED", "USER_DELETED"}

# Visible only to Team Admin (team-scoped) and Standard User (their own) —
# the one exception to the hierarchy above.
DATA_LAYER_EVENT_TYPES = {
    "PIPELINE_CREATED",
    "PIPELINE_DELETED",
    "DATA_CONTRACT_CREATED",
    "DATA_CONTRACT_DELETED",
    "DATA_PRODUCT_CREATED",
    "DATA_PRODUCT_DELETED",
    "DATA_PRODUCT_DOWNLOADED",
    "ACCESS_REQUEST_SUBMITTED",
    "ACCESS_REQUEST_APPROVED",
    "ACCESS_REQUEST_REVOKED",
    "ACCESS_REQUEST_DENIED",
}

# Decisions on an access request are logged under the approver or revoker; the
# person they concern is metadata.requester. This is what makes them "related"
# to that person (and to their team admin) beyond the actor's own events.
REQUESTER_RELATED_EVENT_TYPES = {"ACCESS_REQUEST_APPROVED", "ACCESS_REQUEST_REVOKED", "ACCESS_REQUEST_DENIED"}

# The same events are also about the owner of the data product being requested,
# whoever asked or decided: metadata.data_product_owner holds the owner's id. A
# standard user sees these for their own products, and a team admin for the
# products their members own. Older "requested" events have no owner stored.
OWNER_RELATED_EVENT_TYPES = {"ACCESS_REQUEST_SUBMITTED"} | REQUESTER_RELATED_EVENT_TYPES

# Tier below each admin tier, used for TARGET_ROLE_SCOPED_EVENT_TYPES and the
# invited_role branch: "whose actions can this tier see".
MANAGED_TIER = {
    "super_admin": "organization_admin",
    "organization_admin": "team_admin",
    "team_admin": "standard_user",
}


# Visibility is an allow-list: an event type that is in no tier's set is visible to nobody. So every
# event type has to be either in a tier above or named on one of the two lists below, and a test
# fails when a new AuditLog choice is on none of them (the gap behind Sean's review of #1342).

# Deliberately visible to no tier. The ticket excludes the dataspace protocol, the sovereign tenant
# lifecycle and system jobs: they are consequences of the platform, not people's actions.
EXCLUDED_EVENT_TYPES = {
    # Dataspace protocol
    "CATALOG_VIEWED",
    "NEGOTIATION_REQUESTED",
    "NEGOTIATION_AGREED",
    "NEGOTIATION_DECLINED",
    "TRANSFER_STARTED",
    "TRANSFER_COMPLETED",
    "TRANSFER_FAILED",
    "TRANSFER_TERMINATED",
    "POLICY_VIOLATION_OBSERVED",
    "ASSET_CATALOGUE_REGISTERED",
    "ASSET_CATALOGUE_WITHDRAWN",
    "DATASPACE_ADAPTER_CALL",
    "DATASPACE_TRANSFER_STARTED",
    "DATASPACE_TRANSFER_COMPLETED",
    "DATASPACE_TRANSFER_FAILED",
    "DATASPACE_TRANSFER_TERMINATED",
    # Sovereign tenant lifecycle
    "SOVEREIGN_TENANT_PROVISIONED",
    "SOVEREIGN_TENANT_PROVISIONING_FAILED",
    "SOVEREIGN_TENANT_ACTIVATED",
    "SOVEREIGN_TENANT_SUSPENDED",
    "SOVEREIGN_TENANT_REMOVED",
    # System job
    "DATAHUB_RECONCILED",
}

# Not yet given a tier, and not decided: people's actions that reached `main` after the #1342 scope was
# agreed. Tracked in SPEED-1605, which gives each a tier or moves it to EXCLUDED_EVENT_TYPES with a
# reason. They are visible to nobody until then.
TIER_TRACKED_IN_SPEED_1605_EVENT_TYPES = {
    # The user's own agent access switch and MCP tool calls
    "MCP_AGENT_ACCESS_ENABLED",
    "MCP_AGENT_ACCESS_DISABLED",
    "MCP_TOOL_CALL_ALLOWED",
    "MCP_TOOL_CALL_COMPLETED",
    # Process actions by the portal and by the assistant (SPEED-1996)
    "PROCESS_CREATED",
    "PROCESS_RUN_TRIGGERED",
    "PROCESS_RUN_CANCELLED",
    "PROCESS_PAUSED",
    "PROCESS_UNPAUSED",
    "PROCESS_ACTION_DENIED",
    # Decisions on dataspace access requests
    "DATASPACE_ACCESS_REQUEST_APPROVED",
    "DATASPACE_ACCESS_REQUEST_DECLINED",
    "DATASPACE_ACCESS_REQUEST_DECIDE_DENIED",
    # A refused change to the team review setting
    "DATASPACE_TEAM_REVIEW_SETTING_CHANGE_DENIED",
    # A dataspace role refused to a member of more than one organization (SPEED-1440)
    "DATASPACE_ROLE_USE_DENIED",
    # The lifecycle of a request a tenant sends to a partner (#1641)
    "DATASPACE_OUTGOING_REQUEST_DRAFTED",
    "DATASPACE_OUTGOING_REQUEST_EDITED",
    "DATASPACE_OUTGOING_REQUEST_DISCARDED",
    "DATASPACE_OUTGOING_REQUEST_SENT",
    "DATASPACE_OUTGOING_REQUEST_CANCELLED",
    "DATASPACE_OUTGOING_REQUEST_CLAIMED",
    "DATASPACE_OUTGOING_REQUEST_RECEIVED",
    "DATASPACE_OUTGOING_REQUEST_NEGOTIATING",
    "DATASPACE_OUTGOING_REQUEST_AGREEMENT_RECEIVED",
    "DATASPACE_OUTGOING_REQUEST_AGREEMENT_ACCEPTED",
    "DATASPACE_OUTGOING_REQUEST_AGREEMENT_REFUSED",
    "DATASPACE_OUTGOING_REQUEST_DECLINED",
    "DATASPACE_OUTGOING_REQUEST_TRANSFERRING",
    "DATASPACE_OUTGOING_REQUEST_FAILED",
    "DATASPACE_OUTGOING_REQUEST_EXPIRED",
    "DATASPACE_OUTGOING_REQUEST_DENIED",
}


def tiered_event_types():
    """Every event type that at least one tier can see."""
    return (
        set(GOVERNANCE_EVENT_TIER)
        | SUPER_ADMIN_ONLY_EVENT_TYPES
        | ORGANIZATION_ADMIN_DATASPACE_EVENT_TYPES
        | DATA_LAYER_EVENT_TYPES
        | INVITATION_FOLLOW_UP_EVENT_TYPES
        | SELF_VISIBLE_EVENT_TYPES
        | TARGET_ROLE_SCOPED_EVENT_TYPES
        | REQUESTER_RELATED_EVENT_TYPES
        | OWNER_RELATED_EVENT_TYPES
        | {"USER_INVITED"}
    )


def _caller_tier(user):
    roles = set(user.get("roles", []))
    for tier in ("super_admin", "organization_admin", "team_admin", "standard_user"):
        if tier in roles:
            return tier
    return None


def scope_queryset_for_user(queryset, user, keycloak_admin):
    """Filter an AuditLog queryset down to what `user` is allowed to see.

    `user` is the dict shape returned by utils.keycloak_auth.get_current_user
    (must contain "id" and "roles"). Returns queryset.none() for a caller
    whose role doesn't match any recognized tier — fails closed, never leaks
    an unscoped queryset for an unrecognized role.
    """
    tier = _caller_tier(user)
    if tier is None:
        return queryset.none()

    # Every other tier dereferences user["id"] inside its own _scope_for_*
    # (to resolve org/team membership or match the caller's own events) and
    # would KeyError loudly on a malformed user dict. _scope_for_super_admin
    # takes no user at all — Super Admin's scope isn't membership-bound — so
    # without this check a malformed caller would silently succeed here
    # instead of failing the same way every other tier does.
    if not user.get("id"):
        return queryset.none()

    if tier == "super_admin":
        scoped = _scope_for_super_admin(queryset)
    elif tier == "organization_admin":
        scoped = _scope_for_org_admin(queryset, user, keycloak_admin)
    elif tier == "team_admin":
        scoped = _scope_for_team_admin(queryset, user, keycloak_admin)
    else:
        scoped = _scope_for_standard_user(queryset, user)

    # Added outside the tier scopes so a caller whose org or team can't be
    # resolved (an empty tier scope) still sees their own password events.
    own = queryset.filter(event_type__in=SELF_VISIBLE_EVENT_TYPES, user_id=user["id"])
    return _without_answered_attempts(scoped | own)


def _uuids(values):
    found = []
    for value in values:
        try:
            found.append(UUID(str(value)))
        except ValueError:
            continue
    return found


def _without_answered_attempts(queryset):
    """A policy-team removal attempt is hidden once its outcome row exists, and a failed outcome is hidden too."""
    answered = AuditLog.objects.filter(
        event_type="POLICY_TEAM_MEMBER_REMOVED", metadata__attempt_id__isnull=False
    ).values_list("metadata__attempt_id", flat=True)
    return queryset.exclude(
        event_type="POLICY_TEAM_MEMBER_REMOVED", metadata__outcome="attempted", id__in=_uuids(answered)
    ).exclude(
        pk__in=AuditLog.objects.filter(event_type="POLICY_TEAM_MEMBER_REMOVED", metadata__outcome="failed").values("pk")
    )


def _governance_clause_for_tier(managed_tier):
    """Q-less convenience: event_type__in for every GOVERNANCE_EVENT_TIER
    entry whose value equals managed_tier, used by callers with Q objects."""
    return [et for et, owner_tier in GOVERNANCE_EVENT_TIER.items() if owner_tier == managed_tier]


def _scope_for_super_admin(queryset):
    from django.db.models import Q

    event_types = _governance_clause_for_tier("super_admin") + sorted(SUPER_ADMIN_ONLY_EVENT_TYPES)
    return queryset.filter(
        Q(event_type__in=event_types)
        | Q(event_type="USER_INVITED", metadata__invited_role="organization_admin")
        | Q(event_type__in=INVITATION_FOLLOW_UP_EVENT_TYPES, metadata__invited_role="organization_admin")
        | Q(event_type__in=TARGET_ROLE_SCOPED_EVENT_TYPES, metadata__target_roles__contains="organization_admin")
    )


def _scope_for_org_admin(queryset, user, keycloak_admin):
    from django.db.models import Q

    org_id, teams, member_ids, _ = cached_org_context(keycloak_admin, user["id"])
    if not org_id:
        return queryset.none()

    # member_ids is who belongs to this org RIGHT NOW, not who belonged to it
    # when each event happened — AuditLog has no stored org reference to scope
    # against instead. Known, deliberate consequence: a user who moves between
    # orgs takes their history with them to the new org admin, and it
    # disappears from the old one. The correct fix is stamping the org at
    # write time; out of scope here (review note from zbidi on #1342).
    event_types = _governance_clause_for_tier("organization_admin")
    by_member = queryset.filter(
        Q(
            Q(event_type__in=event_types)
            | Q(event_type__in=INVITATION_FOLLOW_UP_EVENT_TYPES, metadata__invited_role="team_admin")
            | Q(event_type__in=TARGET_ROLE_SCOPED_EVENT_TYPES, metadata__target_roles__contains="team_admin")
        ),
        user_id__in=member_ids,
    ).exclude(event_type__in=DATA_LAYER_EVENT_TYPES)
    # The dataspace rows are found by the organization they are about, not by who acted.
    return by_member | _dataspace_rows_of_the_organization(queryset, keycloak_admin, user["id"], org_id)


def _dataspace_rows_of_the_organization(queryset, keycloak_admin, user_id, org_id):
    """The dataspace rows about the caller's organization (#1342), or none when it is no tenant."""
    from dataspace_approval.activity import TenantActivityScope
    from dataspace_approval.views import AmbiguousTenantError, _sovereign_tenant_for_organization

    try:
        tenant = _sovereign_tenant_for_organization(cached_organization(keycloak_admin, user_id, org_id))
    except AmbiguousTenantError:
        # Two tenants on one organization is a data error: show neither's rows.
        return queryset.none()
    if tenant is None:
        return queryset.none()
    rows = TenantActivityScope([tenant], {str(org_id)}).organization_admin_rows(
        ORGANIZATION_ADMIN_DATASPACE_EVENT_TYPES
    )
    return queryset.filter(pk__in=rows.values("pk"))


def _scope_for_team_admin(queryset, user, keycloak_admin):
    from django.db.models import Q

    team_id, member_ids, _ = cached_team_context(keycloak_admin, user["id"])
    if not team_id:
        return queryset.none()

    # Same limitation as _scope_for_org_admin above: member_ids reflects
    # current team membership, not membership at the time of each event.
    return queryset.filter(
        Q(
            Q(
                Q(event_type__in=DATA_LAYER_EVENT_TYPES)
                | Q(event_type="USER_INVITED", metadata__invited_role="standard_user")
                | Q(event_type__in=INVITATION_FOLLOW_UP_EVENT_TYPES, metadata__invited_role="standard_user")
                | Q(event_type__in=TARGET_ROLE_SCOPED_EVENT_TYPES, metadata__target_roles__contains="standard_user")
            ),
            user_id__in=member_ids,
        )
        # A decision on a member's request is logged under whoever decided it,
        # who may sit outside the team, so match on the requester instead.
        | Q(
            event_type__in=REQUESTER_RELATED_EVENT_TYPES,
            metadata__requester__in=[str(member_id) for member_id in member_ids],
        )
        | Q(
            event_type__in=OWNER_RELATED_EVENT_TYPES,
            metadata__data_product_owner__in=[str(member_id) for member_id in member_ids],
        )
    )


def _scope_for_standard_user(queryset, user):
    from django.db.models import Q

    return queryset.filter(
        Q(event_type__in=DATA_LAYER_EVENT_TYPES, user_id=user["id"])
        | Q(event_type__in=REQUESTER_RELATED_EVENT_TYPES, metadata__requester=str(user["id"]))
        | Q(event_type__in=OWNER_RELATED_EVENT_TYPES, metadata__data_product_owner=str(user["id"]))
    )

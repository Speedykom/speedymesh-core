import uuid

from django.db import models
from django.utils import timezone


class AuditLog(models.Model):
    """
    Immutable audit log model for tracking key user events.
    Designed for high-performance queries with proper indexing.
    """

    # Event types as choices for better data integrity
    EVENT_TYPES = [
        ("PIPELINE_CREATED", "Pipeline Created"),
        ("PIPELINE_DELETED", "Pipeline Deleted"),
        ("DATA_CONTRACT_CREATED", "Data Contract Created"),
        ("DATA_CONTRACT_DELETED", "Data Contract Deleted"),
        ("DATA_PRODUCT_CREATED", "Data Product Created"),
        ("DATA_PRODUCT_DELETED", "Data Product Deleted"),
        ("DATA_PRODUCT_DOWNLOADED", "Data Product Downloaded"),
        ("ACCESS_REQUEST_SUBMITTED", "Access Request Submitted"),
        ("ACCESS_REQUEST_APPROVED", "Access Request Approved"),
        ("ACCESS_REQUEST_REVOKED", "Access Request Revoked"),
        ("ACCESS_REQUEST_DENIED", "Access Request Denied"),
        ("ORGANIZATION_CREATED", "Organisation Created"),
        ("USER_INVITED", "User Invited"),
        ("TEAM_CREATED", "Team Created"),
        ("TEAM_ADMIN_INVITED", "Team Admin Invited"),
        ("TEAM_ADMIN_ACCOUNT_ACTIVATED", "Team Admin Account Activated"),
        ("USER_DEACTIVATED", "User Deactivated"),
        ("USER_REACTIVATED", "User Reactivated"),
        ("USER_DELETED", "User Deleted"),
        ("INVITATION_ACCEPTED", "Invitation Accepted"),
        ("CATALOG_VIEWED", "Dataspace Catalog Viewed"),
        ("NEGOTIATION_REQUESTED", "Dataspace Negotiation Requested"),
        ("NEGOTIATION_AGREED", "Dataspace Negotiation Agreed"),
        ("NEGOTIATION_DECLINED", "Dataspace Negotiation Declined"),
        ("TRANSFER_STARTED", "Dataspace Transfer Started"),
        ("TRANSFER_COMPLETED", "Dataspace Transfer Completed"),
        ("TRANSFER_FAILED", "Dataspace Transfer Failed"),
        ("TRANSFER_TERMINATED", "Dataspace Transfer Terminated"),
        ("POLICY_VIOLATION_OBSERVED", "Dataspace Policy Violation Observed"),
        ("ASSET_CATALOGUE_REGISTERED", "Dataspace Asset Catalogue Registered"),
        ("ASSET_CATALOGUE_WITHDRAWN", "Dataspace Asset Catalogue Withdrawn"),
        ("SOVEREIGN_TENANT_PROVISIONED", "Sovereign Tenant Provisioned"),
        ("SOVEREIGN_TENANT_PROVISIONING_FAILED", "Sovereign Tenant Provisioning Failed"),
        ("SOVEREIGN_TENANT_ACTIVATED", "Sovereign Tenant Activated"),
        ("SOVEREIGN_TENANT_SUSPENDED", "Sovereign Tenant Suspended"),
        ("SOVEREIGN_TENANT_REMOVED", "Sovereign Tenant Removed"),
        ("DATASPACE_PUBLICATION_APPROVED", "Dataspace Publication Approved"),
        ("DATASPACE_PUBLICATION_CHANGES_REQUESTED", "Dataspace Publication Changes Requested"),
        ("DATASPACE_PUBLICATION_REJECTED", "Dataspace Publication Rejected"),
        ("DATASPACE_PUBLICATION_RULEBOOK_CHECKED", "Dataspace Publication Checked Against The Rulebook"),
        ("DATASPACE_PUBLICATION_APPROVAL_DENIED", "Dataspace Publication Approval Attempt Denied"),
        ("DATASPACE_ROLE_GRANTED", "Dataspace Role Granted"),
        ("DATASPACE_ROLE_REVOKED", "Dataspace Role Revoked"),
        ("DATASPACE_ROLE_CHANGE_DENIED", "Dataspace Role Change Attempt Denied"),
        ("DATASPACE_ROLE_USE_DENIED", "Dataspace Role Use Attempt Denied"),
        ("DATASPACE_PUBLICATION_DRAFT_CREATED", "Dataspace Publication Draft Created"),
        ("DATASPACE_PUBLICATION_SUBMITTED", "Dataspace Publication Submitted"),
        ("DATASPACE_PUBLICATION_DRAFT_DISCARDED", "Dataspace Publication Draft Discarded"),
        ("PASSWORD_CHANGED", "Password Changed"),
        ("PASSWORD_RESET_COMPLETED", "Password Reset Completed"),
        ("PASSWORD_VERIFICATION_FAILED", "Password Verification Failed"),
        ("ROLE_UPDATED", "Role Updated"),
        ("POLICY_TEAM_MEMBER_REMOVED", "Policy Team Member Removed"),
        ("INVITATION_CANCELLED", "Invitation Cancelled"),
        ("INVITATION_RESENT", "Invitation Resent"),
        ("ORGANIZATION_DELETED", "Organisation Deleted"),
        ("TEAM_DELETED", "Team Deleted"),
        ("TEAM_MEMBER_ADD_DENIED", "Team Member Add Attempt Denied"),
        ("SYSTEM_RESTORE_TRIGGERED", "System Restore Triggered"),
        ("BACKUP_PAUSED", "Backup Paused"),
        ("BACKUP_RESUMED", "Backup Resumed"),
        ("DATAHUB_RECONCILED", "DataHub Reconciled"),
        ("DATASPACE_ADAPTER_CALL", "Dataspace Adapter API Call"),
        ("DATASPACE_PUBLICATION_TEAM_APPROVED", "Dataspace Publication Approved By Team"),
        ("DATASPACE_PUBLICATION_TEAM_CHANGES_REQUESTED", "Dataspace Publication Changes Requested By Team"),
        ("DATASPACE_PUBLICATION_TEAM_REJECTED", "Dataspace Publication Rejected By Team"),
        ("DATASPACE_PUBLICATION_TEAM_REVIEW_DENIED", "Dataspace Publication Team Review Attempt Denied"),
        ("DATASPACE_PUBLICATION_WITHDRAWN", "Dataspace Publication Withdrawn By Its Drafter"),
        ("DATASPACE_PUBLICATION_REVOKED", "Dataspace Publication Revoked"),
        ("DATASPACE_PUBLICATION_REVOKE_DENIED", "Dataspace Publication Revoke Attempt Denied"),
        ("MCP_GRANT_CREATED", "MCP Grant Created"),
        ("MCP_GRANT_REVOKED", "MCP Grant Revoked"),
        ("MCP_GRANT_DENIED", "MCP Grant Denied"),
        ("DATASPACE_TRANSFER_STARTED", "Dataspace Transfer Started"),
        ("DATASPACE_TRANSFER_COMPLETED", "Dataspace Transfer Completed"),
        ("DATASPACE_TRANSFER_FAILED", "Dataspace Transfer Failed"),
        ("DATASPACE_TRANSFER_TERMINATED", "Dataspace Transfer Terminated"),
        ("MCP_TOOL_CALL_DENIED", "MCP Tool Call Denied"),
        ("MCP_TOOL_CALL_ALLOWED", "MCP Tool Call Allowed"),
        ("MCP_TOOL_CALL_COMPLETED", "MCP Tool Call Completed"),
        ("DATASPACE_CONNECTOR_SCOPE_CHANGED", "Dataspace Connector Scope Changed"),
        ("DATASPACE_CONNECTOR_SWITCHED_OFF", "Dataspace Connector Switched Off"),
        ("DATASPACE_CONNECTOR_SWITCHED_ON", "Dataspace Connector Switched On"),
        ("DATASPACE_OUTGOING_REQUEST_DRAFTED", "Dataspace Outgoing Request Drafted"),
        ("DATASPACE_OUTGOING_REQUEST_SENT", "Dataspace Outgoing Request Sent"),
        ("DATASPACE_OUTGOING_REQUEST_AGREEMENT_ACCEPTED", "Dataspace Outgoing Request Agreement Accepted"),
        ("DATASPACE_OUTGOING_REQUEST_AGREEMENT_REFUSED", "Dataspace Outgoing Request Agreement Refused"),
        ("DATASPACE_OUTGOING_REQUEST_CANCELLED", "Dataspace Outgoing Request Cancelled"),
        ("DATASPACE_OUTGOING_REQUEST_RECEIVED", "Dataspace Outgoing Request Received"),
        ("DATASPACE_OUTGOING_REQUEST_FAILED", "Dataspace Outgoing Request Failed"),
        ("DATASPACE_OUTGOING_REQUEST_EXPIRED", "Dataspace Outgoing Request Expired"),
        ("DATASPACE_OUTGOING_REQUEST_DENIED", "Dataspace Outgoing Request Attempt Denied"),
        ("DATASPACE_OUTGOING_REQUEST_EDITED", "Dataspace Outgoing Request Draft Edited"),
        ("DATASPACE_OUTGOING_REQUEST_DISCARDED", "Dataspace Outgoing Request Draft Discarded"),
        # Steps the tenant's connector reports (SPEED-1712).
        ("DATASPACE_OUTGOING_REQUEST_CLAIMED", "Dataspace Outgoing Request Claimed By The Connector"),
        ("DATASPACE_OUTGOING_REQUEST_NEGOTIATING", "Dataspace Outgoing Request Negotiating"),
        ("DATASPACE_OUTGOING_REQUEST_AGREEMENT_RECEIVED", "Dataspace Outgoing Request Agreement Received"),
        ("DATASPACE_OUTGOING_REQUEST_DECLINED", "Dataspace Outgoing Request Declined By The Outside Engine"),
        ("DATASPACE_OUTGOING_REQUEST_TRANSFERRING", "Dataspace Outgoing Request Transferring"),
        ("DATASPACE_ACCESS_REQUEST_APPROVED", "Dataspace Access Request Approved"),
        ("DATASPACE_ACCESS_REQUEST_DECLINED", "Dataspace Access Request Declined"),
        ("DATASPACE_ACCESS_REQUEST_DECIDE_DENIED", "Dataspace Access Request Decision Attempt Denied"),
        ("DATASPACE_PUBLICATION_MANUAL_REVIEW_CHANGED", "Dataspace Publication Manual Review Changed"),
        ("CONNECTION_ADDRESS_CHANGED", "Connection Address Changed"),
        ("MCP_AGENT_ACCESS_ENABLED", "MCP Agent Access Switched On By The User"),
        ("MCP_AGENT_ACCESS_DISABLED", "MCP Agent Access Switched Off By The User"),
        ("DATASPACE_TEAM_REVIEW_SETTING_CHANGED", "Dataspace Team Review Setting Changed"),
        ("DATASPACE_TEAM_REVIEW_SETTING_CHANGE_DENIED", "Dataspace Team Review Setting Change Attempt Denied"),
        ("EMAIL_CHANGE_PASSWORD_REJECTED", "Email Change Password Check Rejected"),
        # Membership decides app access (ADHMAT ADR 0007), so who joined, left or took over is audited (SPEED-2183).
        ("TEAM_MEMBER_ADDED", "Team Member Added"),
        ("MEMBER_REMOVED", "Member Removed"),
        ("TEAM_ADMIN_REPLACED", "Team Admin Replaced"),
        ("ORGANIZATION_ADMIN_REPLACED", "Organisation Admin Replaced"),
        # Process events, for portal and assistant alike (SPEED-1996, RFC 0001).
        ("PROCESS_CREATED", "Process Created"),
        ("PROCESS_RUN_TRIGGERED", "Process Run Triggered"),
        ("PROCESS_RUN_CANCELLED", "Process Run Cancelled"),
        ("PROCESS_PAUSED", "Process Paused"),
        ("PROCESS_UNPAUSED", "Process Unpaused"),
        ("PROCESS_ACTION_DENIED", "Process Action Attempt Denied"),
    ]

    RESOURCE_TYPES = [
        ("pipeline", "Pipeline"),
        ("data_contract", "Data Contract"),
        ("data_product", "Data Product"),
        ("access_request", "Access Request"),
        ("comment", "Comment"),
        ("organization", "Organisation"),
        ("user", "User"),
        ("dataspace", "Dataspace"),
        ("team", "Team"),
        ("sovereign_tenant", "Sovereign Tenant"),
        ("dataspace_publication", "Dataspace Publication"),
        ("role", "Role"),
        ("backup", "Backup"),
        ("datahub", "DataHub"),
        ("mcp_grant", "MCP Grant"),
        ("dataspace_outgoing_request", "Dataspace Outgoing Request"),
        ("connection", "Connection"),
        ("mcp_agent_access", "MCP Agent Access Opt-In"),
        ("process", "Process"),
    ]

    # Primary fields
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event_type = models.CharField(max_length=50, choices=EVENT_TYPES, db_index=True)
    user_id = models.UUIDField(db_index=True, help_text="ID of the user who performed the action")
    timestamp = models.DateTimeField(default=timezone.now, db_index=True)

    # Resource information
    resource_type = models.CharField(max_length=50, choices=RESOURCE_TYPES, db_index=True)
    resource_id = models.UUIDField(db_index=True, help_text="ID of the resource being acted upon")

    # Optional metadata for additional context
    metadata = models.JSONField(
        default=dict, blank=True, help_text="Additional context like file format, row count, etc."
    )
    source_event_id = models.CharField(
        max_length=128,
        unique=True,
        null=True,
        blank=True,
        help_text="External event identifier used to deduplicate imported audit events.",
    )

    # Audit trail fields
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "audit_log"
        ordering = ["-timestamp"]

        # Composite indexes for common query patterns
        indexes = [
            models.Index(fields=["user_id", "-timestamp"]),  # User activity timeline
            models.Index(fields=["resource_type", "resource_id"]),  # Resource history
            models.Index(fields=["event_type", "-timestamp"]),  # Event type filtering
            models.Index(fields=["-timestamp", "event_type"]),  # Recent events by type
        ]

        # Permissions - read-only for most users, admin-only access
        permissions = [
            ("view_audit_logs", "Can view audit logs"),
            ("export_audit_logs", "Can export audit logs"),
        ]

    def __str__(self):
        return f"{self.event_type} by {self.user_id} at {self.timestamp}"

    def save(self, *args, **kwargs):
        """Override save to ensure immutability after creation"""
        # Use Django's internal state to determine if this is a new object being added.
        # Primary keys (UUID) are generated before first save, so checking `pk is not None`
        # would incorrectly block creation. `_state.adding` is True only on the initial insert.
        if not self._state.adding:
            raise ValueError("AuditLog entries are immutable and cannot be modified")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        """Override delete to prevent deletion"""
        raise ValueError("AuditLog entries cannot be deleted")

    @classmethod
    def create_log(cls, event_type, user_id, resource_type, resource_id, metadata=None, raise_on_error=False):
        """
        Safe method to create audit log entries with validation
        """
        try:
            return cls.objects.create(
                event_type=event_type,
                user_id=user_id,
                resource_type=resource_type,
                resource_id=resource_id,
                metadata=metadata or {},
            )
        except Exception as e:
            if raise_on_error:
                raise
            # Log the error but don't raise it to avoid blocking operations
            import logging

            logger = logging.getLogger(__name__)
            logger.error(f"Failed to create audit log: {e}")
            return None

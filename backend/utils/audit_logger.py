import logging
import threading
from typing import Any, Dict, Optional, Union
from uuid import UUID

from core.request_id import get_request_id
from utils.keycloak_auth import get_current_user_id

logger = logging.getLogger(__name__)

# A lost row for one of these cannot be found later, so a failed audit write
# raises instead of returning False.
FAIL_CLOSED_EVENT_TYPES = frozenset({"POLICY_TEAM_MEMBER_REMOVED"})


class AuditWriteError(Exception):
    """An audit row for a fail-closed event could not be written."""

    def __init__(self, event_type: str):
        super().__init__(f"audit write failed for {event_type}")
        self.event_type = event_type


def _audit_write_failed(event_type: str) -> None:
    """The one place a failed audit write is reported.

    Logs event_type and request_id only - no payload, actor or target, and no
    exception text. Raises for fail-closed events, returns None otherwise.
    """
    request_id = get_request_id()
    logger.error(
        "audit_write_failed event_type=%s request_id=%s",
        event_type,
        request_id,
        extra={"event_type": event_type, "request_id": request_id},
    )
    if event_type in FAIL_CLOSED_EVENT_TYPES:
        raise AuditWriteError(event_type)
    return None


class AuditLogger:
    """
    Centralized audit logging service with non-blocking error handling.
    Ensures that audit logging failures never block main operations.
    """

    def __init__(self):
        self._local = threading.local()

    def log_event(self, *args, **kwargs) -> bool:
        """Log an audit event; True if a row was written. See write_event."""
        return self.write_event(*args, **kwargs) is not None

    def write_event(
        self,
        event_type: str,
        resource_type: str,
        resource_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ):
        """
        Log an audit event with non-blocking error handling.

        Args:
            event_type: Type of event (e.g., 'DATA_PRODUCT_CREATED')
            resource_type: Type of resource (e.g., 'data_product')
            resource_id: ID of the resource being acted upon
            request: Django request object (optional)
            user_id: User ID (optional, will be extracted from request if not provided)
            metadata: Additional context data (optional)

        Returns:
            The AuditLog row written, or None if the write failed

        Raises:
            AuditWriteError: the write failed for an event in FAIL_CLOSED_EVENT_TYPES
        """
        try:
            # Import here to avoid circular imports
            from audit_log.models import AuditLog

            # Get user ID from various sources
            resolved_user_id = self._resolve_user_id(request, user_id)
            if not resolved_user_id:
                return _audit_write_failed(event_type)

            # AuditLog.user_id is a UUIDField, and _resolve_user_id can return a
            # value that is not one: with no request it falls back to the
            # thread-local, which carries whatever the last caller set. A
            # non-UUID there raised out of this method, which defeats the
            # "non-blocking error handling" this function promises - an audit
            # write must never take the operation down with it. Validated the
            # same way resource_id already is, just below.
            if isinstance(resolved_user_id, str):
                try:
                    resolved_user_id = UUID(resolved_user_id)
                except ValueError:
                    return _audit_write_failed(event_type)

            # Ensure resource_id is UUID
            if isinstance(resource_id, str):
                try:
                    resource_id = UUID(resource_id)
                except ValueError:
                    return _audit_write_failed(event_type)

            # Create audit log entry
            audit_log = AuditLog.create_log(
                event_type=event_type,
                user_id=resolved_user_id,
                resource_type=resource_type,
                resource_id=resource_id,
                metadata=metadata or {},
                raise_on_error=True,
            )

            if audit_log:
                logger.debug(f"Audit log created: {event_type} by {resolved_user_id}")
                return audit_log
            else:
                return _audit_write_failed(event_type)

        except AuditWriteError:
            raise
        except Exception:
            # Non-fail-closed events never block the main operation
            return _audit_write_failed(event_type)

    def log_data_product_created(
        self,
        data_product_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> bool:
        """Log data product creation event"""
        return self.log_event(
            event_type="DATA_PRODUCT_CREATED",
            resource_type="data_product",
            resource_id=data_product_id,
            request=request,
            user_id=user_id,
            metadata=metadata,
        )

    def log_data_product_deleted(
        self,
        data_product_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> bool:
        """Log data product deletion event"""
        return self.log_event(
            event_type="DATA_PRODUCT_DELETED",
            resource_type="data_product",
            resource_id=data_product_id,
            request=request,
            user_id=user_id,
            metadata=metadata,
        )

    def log_data_product_downloaded(
        self,
        data_product_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> bool:
        """Log data product download event"""
        return self.log_event(
            event_type="DATA_PRODUCT_DOWNLOADED",
            resource_type="data_product",
            resource_id=data_product_id,
            request=request,
            user_id=user_id,
            metadata=metadata,
        )

    def log_data_contract_created(
        self,
        data_contract_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> bool:
        """Log data contract creation event"""
        return self.log_event(
            event_type="DATA_CONTRACT_CREATED",
            resource_type="data_contract",
            resource_id=data_contract_id,
            request=request,
            user_id=user_id,
            metadata=metadata,
        )

    def log_data_contract_deleted(
        self,
        data_contract_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> bool:
        """Log data contract deletion event"""
        return self.log_event(
            event_type="DATA_CONTRACT_DELETED",
            resource_type="data_contract",
            resource_id=data_contract_id,
            request=request,
            user_id=user_id,
            metadata=metadata,
        )

    def log_pipeline_created(
        self,
        pipeline_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> bool:
        """Log pipeline creation event"""
        return self.log_event(
            event_type="PIPELINE_CREATED",
            resource_type="pipeline",
            resource_id=pipeline_id,
            request=request,
            user_id=user_id,
            metadata=metadata,
        )

    def log_pipeline_deleted(
        self,
        pipeline_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> bool:
        """Log pipeline deletion event"""
        return self.log_event(
            event_type="PIPELINE_DELETED",
            resource_type="pipeline",
            resource_id=pipeline_id,
            request=request,
            user_id=user_id,
            metadata=metadata,
        )

    def log_access_request_submitted(
        self,
        access_request_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> bool:
        """Log access request submission event"""
        return self.log_event(
            event_type="ACCESS_REQUEST_SUBMITTED",
            resource_type="access_request",
            resource_id=access_request_id,
            request=request,
            user_id=user_id,
            metadata=metadata,
        )

    def log_access_request_approved(
        self,
        access_request_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> bool:
        """Log access request approval event"""
        return self.log_event(
            event_type="ACCESS_REQUEST_APPROVED",
            resource_type="access_request",
            resource_id=access_request_id,
            request=request,
            user_id=user_id,
            metadata=metadata,
        )

    def log_access_request_denied(
        self,
        access_request_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> bool:
        """Log access request denial event"""
        return self.log_event(
            event_type="ACCESS_REQUEST_DENIED",
            resource_type="access_request",
            resource_id=access_request_id,
            request=request,
            user_id=user_id,
            metadata=metadata,
        )

    def log_access_request_revoked(
        self,
        access_request_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> bool:
        """Log access request revocation event"""
        return self.log_event(
            event_type="ACCESS_REQUEST_REVOKED",
            resource_type="access_request",
            resource_id=access_request_id,
            request=request,
            user_id=user_id,
            metadata=metadata,
        )

    def log_user_deleted(
        self,
        target_user_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> bool:
        """Log user deletion event (soft or permanent)"""
        return self.log_event(
            event_type="USER_DELETED",
            resource_type="user",
            resource_id=target_user_id,
            request=request,
            user_id=user_id,
            metadata=metadata,
        )

    def log_invitation_accepted(
        self,
        invitation_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> bool:
        """Log invitation acceptance (public endpoint — pass user_id explicitly)"""
        return self.log_event(
            event_type="INVITATION_ACCEPTED",
            resource_type="user",
            resource_id=invitation_id,
            request=request,
            user_id=user_id,
            metadata=metadata,
        )

    def _resolve_user_id(self, request=None, user_id=None) -> Optional[str]:
        """
        Resolve user ID from various sources with fallback logic.
        Updated to handle the fixed get_current_user_id function.
        """
        if user_id:
            return str(user_id)

        if request:
            try:
                # Try to get user ID from request using the existing utility
                resolved_id = get_current_user_id(request)
                if resolved_id:
                    return str(resolved_id)
            except Exception as e:
                logger.warning(f"Failed to get user ID from request: {e}")

        try:
            # Fallback to thread-local user ID
            resolved_id = get_current_user_id()
            if resolved_id:
                return str(resolved_id)
        except Exception as e:
            logger.warning(f"Failed to get user ID from thread local: {e}")

        return None


# Global instance for easy access
audit_logger = AuditLogger()


# Convenience functions for direct usage
def log_data_product_created(data_product_id, request=None, user_id=None, metadata=None):
    """Convenience function for logging data product creation"""
    return audit_logger.log_data_product_created(data_product_id, request, user_id, metadata)


def log_data_product_deleted(data_product_id, request=None, user_id=None, metadata=None):
    """Convenience function for logging data product deletion"""
    return audit_logger.log_data_product_deleted(data_product_id, request, user_id, metadata)


def log_data_product_downloaded(data_product_id, request=None, user_id=None, metadata=None):
    """Convenience function for logging data product download"""
    return audit_logger.log_data_product_downloaded(data_product_id, request, user_id, metadata)


def log_data_contract_created(data_contract_id, request=None, user_id=None, metadata=None):
    """Convenience function for logging data contract creation"""
    return audit_logger.log_data_contract_created(data_contract_id, request, user_id, metadata)


def log_data_contract_deleted(data_contract_id, request=None, user_id=None, metadata=None):
    """Convenience function for logging data contract deletion"""
    return audit_logger.log_data_contract_deleted(data_contract_id, request, user_id, metadata)


def log_pipeline_created(pipeline_id, request=None, user_id=None, metadata=None):
    """Convenience function for logging pipeline creation"""
    return audit_logger.log_pipeline_created(pipeline_id, request, user_id, metadata)


def log_pipeline_deleted(pipeline_id, request=None, user_id=None, metadata=None):
    """Convenience function for logging pipeline deletion"""
    return audit_logger.log_pipeline_deleted(pipeline_id, request, user_id, metadata)


def log_access_request_submitted(access_request_id, request=None, user_id=None, metadata=None):
    """Convenience function for logging access request submission"""
    return audit_logger.log_access_request_submitted(access_request_id, request, user_id, metadata)


def log_access_request_approved(access_request_id, request=None, user_id=None, metadata=None):
    """Convenience function for logging access request approval"""
    return audit_logger.log_access_request_approved(access_request_id, request, user_id, metadata)


def log_access_request_denied(access_request_id, request=None, user_id=None, metadata=None):
    """Convenience function for logging access request denial"""
    return audit_logger.log_access_request_denied(access_request_id, request, user_id, metadata)


def log_access_request_revoked(access_request_id, request=None, user_id=None, metadata=None):
    """Convenience function for logging access request revocation"""
    return audit_logger.log_access_request_revoked(access_request_id, request, user_id, metadata)


def log_user_deleted(target_user_id, request=None, user_id=None, metadata=None):
    """Convenience function for logging user deletion"""
    return audit_logger.log_user_deleted(target_user_id, request, user_id, metadata)


def log_invitation_accepted(invitation_id, request=None, user_id=None, metadata=None):
    """Convenience function for logging invitation acceptance"""
    return audit_logger.log_invitation_accepted(invitation_id, request, user_id, metadata)

import logging
import threading
from typing import Optional, Dict, Any, Union
from uuid import UUID

from django.conf import settings
from django.db import transaction
from utils.keycloak_auth import get_current_user_id


logger = logging.getLogger(__name__)


class AuditLogger:
    """
    Centralized audit logging service with non-blocking error handling.
    Ensures that audit logging failures never block main operations.
    """
    
    def __init__(self):
        self._local = threading.local()
    
    def log_event(
        self,
        event_type: str,
        resource_type: str,
        resource_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None
    ) -> bool:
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
            bool: True if logging succeeded, False otherwise
        """
        try:
            # Import here to avoid circular imports
            from audit_log.models import AuditLog
            
            # Get user ID from various sources
            resolved_user_id = self._resolve_user_id(request, user_id)
            if not resolved_user_id:
                logger.warning(f"Could not resolve user ID for audit event: {event_type}")
                return False
            
            # Ensure resource_id is UUID
            if isinstance(resource_id, str):
                try:
                    resource_id = UUID(resource_id)
                except ValueError:
                    logger.error(f"Invalid resource_id format: {resource_id}")
                    return False
            
            # Create audit log entry
            audit_log = AuditLog.create_log(
                event_type=event_type,
                user_id=resolved_user_id,
                resource_type=resource_type,
                resource_id=resource_id,
                metadata=metadata or {}
            )
            
            if audit_log:
                logger.debug(f"Audit log created: {event_type} by {resolved_user_id}")
                return True
            else:
                logger.error(f"Failed to create audit log: {event_type}")
                return False
                
        except Exception as e:
            # Never let audit logging failures block the main operation
            logger.error(f"Audit logging failed for {event_type}: {str(e)}")
            return False
    
    def log_data_product_created(
        self,
        data_product_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None
    ) -> bool:
        """Log data product creation event"""
        return self.log_event(
            event_type='DATA_PRODUCT_CREATED',
            resource_type='data_product',
            resource_id=data_product_id,
            request=request,
            user_id=user_id,
            metadata=metadata
        )
    
    def log_data_product_deleted(
        self,
        data_product_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None
    ) -> bool:
        """Log data product deletion event"""
        return self.log_event(
            event_type='DATA_PRODUCT_DELETED',
            resource_type='data_product',
            resource_id=data_product_id,
            request=request,
            user_id=user_id,
            metadata=metadata
        )
    
    def log_data_product_downloaded(
        self,
        data_product_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None
    ) -> bool:
        """Log data product download event"""
        return self.log_event(
            event_type='DATA_PRODUCT_DOWNLOADED',
            resource_type='data_product',
            resource_id=data_product_id,
            request=request,
            user_id=user_id,
            metadata=metadata
        )
    
    def log_data_contract_created(
        self,
        data_contract_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None
    ) -> bool:
        """Log data contract creation event"""
        return self.log_event(
            event_type='DATA_CONTRACT_CREATED',
            resource_type='data_contract',
            resource_id=data_contract_id,
            request=request,
            user_id=user_id,
            metadata=metadata
        )
    
    def log_data_contract_deleted(
        self,
        data_contract_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None
    ) -> bool:
        """Log data contract deletion event"""
        return self.log_event(
            event_type='DATA_CONTRACT_DELETED',
            resource_type='data_contract',
            resource_id=data_contract_id,
            request=request,
            user_id=user_id,
            metadata=metadata
        )
    
    def log_pipeline_created(
        self,
        pipeline_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None
    ) -> bool:
        """Log pipeline creation event"""
        return self.log_event(
            event_type='PIPELINE_CREATED',
            resource_type='pipeline',
            resource_id=pipeline_id,
            request=request,
            user_id=user_id,
            metadata=metadata
        )
    
    def log_pipeline_deleted(
        self,
        pipeline_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None
    ) -> bool:
        """Log pipeline deletion event"""
        return self.log_event(
            event_type='PIPELINE_DELETED',
            resource_type='pipeline',
            resource_id=pipeline_id,
            request=request,
            user_id=user_id,
            metadata=metadata
        )
    
    def log_access_request_submitted(
        self,
        access_request_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None
    ) -> bool:
        """Log access request submission event"""
        return self.log_event(
            event_type='ACCESS_REQUEST_SUBMITTED',
            resource_type='access_request',
            resource_id=access_request_id,
            request=request,
            user_id=user_id,
            metadata=metadata
        )
    
    def log_access_request_approved(
        self,
        access_request_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None
    ) -> bool:
        """Log access request approval event"""
        return self.log_event(
            event_type='ACCESS_REQUEST_APPROVED',
            resource_type='access_request',
            resource_id=access_request_id,
            request=request,
            user_id=user_id,
            metadata=metadata
        )
    
    def log_access_request_revoked(
        self,
        access_request_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None
    ) -> bool:
        """Log access request revocation event"""
        return self.log_event(
            event_type='ACCESS_REQUEST_REVOKED',
            resource_type='access_request',
            resource_id=access_request_id,
            request=request,
            user_id=user_id,
            metadata=metadata
        )

    def log_user_disabled(
        self,
        target_user_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None
    ) -> bool:
        """Log user disable event (actor = Super Admin, resource = target user)"""
        return self.log_event(
            event_type='USER_DISABLED',
            resource_type='user',
            resource_id=target_user_id,
            request=request,
            user_id=user_id,
            metadata=metadata
        )

    def log_user_enabled(
        self,
        target_user_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None
    ) -> bool:
        """Log user re-enable event"""
        return self.log_event(
            event_type='USER_ENABLED',
            resource_type='user',
            resource_id=target_user_id,
            request=request,
            user_id=user_id,
            metadata=metadata
        )

    def log_user_deleted(
        self,
        target_user_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None
    ) -> bool:
        """Log user deletion event (soft or permanent)"""
        return self.log_event(
            event_type='USER_DELETED',
            resource_type='user',
            resource_id=target_user_id,
            request=request,
            user_id=user_id,
            metadata=metadata
        )

    def log_invitation_accepted(
        self,
        invitation_id: Union[str, UUID],
        request=None,
        user_id: Optional[Union[str, UUID]] = None,
        metadata: Optional[Dict[str, Any]] = None
    ) -> bool:
        """Log invitation acceptance (public endpoint — pass user_id explicitly)"""
        return self.log_event(
            event_type='INVITATION_ACCEPTED',
            resource_type='user',
            resource_id=invitation_id,
            request=request,
            user_id=user_id,
            metadata=metadata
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


def log_access_request_revoked(access_request_id, request=None, user_id=None, metadata=None):
    """Convenience function for logging access request revocation"""
    return audit_logger.log_access_request_revoked(access_request_id, request, user_id, metadata)


def log_user_disabled(target_user_id, request=None, user_id=None, metadata=None):
    """Convenience function for logging user disable"""
    return audit_logger.log_user_disabled(target_user_id, request, user_id, metadata)


def log_user_enabled(target_user_id, request=None, user_id=None, metadata=None):
    """Convenience function for logging user re-enable"""
    return audit_logger.log_user_enabled(target_user_id, request, user_id, metadata)


def log_user_deleted(target_user_id, request=None, user_id=None, metadata=None):
    """Convenience function for logging user deletion"""
    return audit_logger.log_user_deleted(target_user_id, request, user_id, metadata)


def log_invitation_accepted(invitation_id, request=None, user_id=None, metadata=None):
    """Convenience function for logging invitation acceptance"""
    return audit_logger.log_invitation_accepted(invitation_id, request, user_id, metadata)

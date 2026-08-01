import logging

logger = logging.getLogger(__name__)

from functools import wraps
from rest_framework.response import Response
from rest_framework import status
from utils.keycloak_auth import get_current_user_id, get_current_user_organizations, get_current_user_teams

def team_org_membership_required(func):
    """
    Decorator to check if user is assigned to a team or an organization.
    
    This decorator checks if the user has at least one team or organization membership.
    If the user doesn't have any team/org membership, access is denied.
    """
    @wraps(func)
    def wrapper(self, request, *args, **kwargs):
        try:
            # Get current user ID from the request
            current_user_id = get_current_user_id(request)
            if not current_user_id:
                return Response(
                    {"error": "Could not determine current user"},
                    status=status.HTTP_401_UNAUTHORIZED
                )
                
            # Get user's organization and team memberships
            organizations = get_current_user_organizations(current_user_id)
            teams = get_current_user_teams(current_user_id)
            
            # If user has no teams and no organization, deny access
            if not teams and not organizations:
                return Response(
                    {"error": "Access denied: User not assigned to any organization or team!"},
                    status=status.HTTP_403_FORBIDDEN
                )
                
            # User has at least one team/org, allow access
            return func(self, request, *args, **kwargs)
            
        except Exception:
            logger.exception("Failed to verify team or organization membership")
            return Response(
                {"error": "An error occurred while verifying team/organization membership"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
            
    return wrapper

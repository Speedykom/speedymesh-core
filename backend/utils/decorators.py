from functools import wraps
from rest_framework.response import Response
from utils.keycloak_auth import get_current_user

def team_org_membership_required(func):
    """Decorator to check if user is assigned to a team or an organization"""
    @wraps(func)
    def wrapper(self, request, *args, **kwargs):
        current_user = get_current_user(request)  # Get current user from the request
        if current_user['team_org_membership'] is False:
            return Response(
                {"error": "Access denied: User not assigned to any organization or team!"},
                status=403
            )
        return func(self, request, *args, **kwargs)  
    return wrapper

import logging

from utils.keycloak_auth import get_keycloak_admin, retrieve_current_user_id, get_current_user_organizations

logger = logging.getLogger(__name__)

class CurrentUserMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        # Process the request before view (intercept fields)
        self.process_request(request)

        # Get the response from the view
        response = self.get_response(request)

        return response

    def process_request(self, request):
        try:
            keycloak_admin = get_keycloak_admin()
            current_user_id = retrieve_current_user_id(request)
            if current_user_id is None:
                request.current_user = None
                return
            else:
                current_user_roles = keycloak_admin.get_composite_realm_roles_of_user(current_user_id)
                roles_names = [role["name"] for role in current_user_roles] if current_user_roles else []
                kc_user = keycloak_admin.get_user(current_user_id)
                user_name = kc_user.get("username", "")
                full_name = f"{kc_user.get('firstName', '')} {kc_user.get('lastName', '')}".strip()
                # Safety check to handle if user groups retrieval fails or returns empty
                user_groups = keycloak_admin.get_user_groups(current_user_id)
                if user_groups:
                    team = [user_group["id"] for user_group in user_groups]
                    team_org_membership = True
                    organization_names = [
                        org["name"]
                        for org in get_current_user_organizations(current_user_id)
                    ]
                else:
                    team = []
                    team_org_membership = False
                    organization_names = []

                request.current_user = {
                    "id": current_user_id,
                    "username": user_name,
                    "name": full_name or user_name,
                    "roles": roles_names,
                    "teams": team,
                    "team_org_membership": team_org_membership,
                    "organization_names": organization_names,
                }
        except Exception:
            logger.error("CurrentUserMiddleware: failed to build user context", exc_info=True)
            request.current_user = None

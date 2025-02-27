from rest_framework.views import APIView
from utils.keycloak_auth import get_keycloak_admin
from django.http import JsonResponse
from team.views import UserRole

class UsersView(APIView):
    keycloak_scopes = {
        "GET": "organization:read"
    }
    
    def get(self, request):
        keycloak_admin = get_keycloak_admin()
        
        users = keycloak_admin.get_users({})
        
        valid_roles = [role.value for role in UserRole]
        
        for user in users:
            user_id = user['id']
            all_realm_roles = keycloak_admin.get_realm_roles_of_user(user_id)
            
            filtered_roles = [role['name'] for role in all_realm_roles if role['name'] in valid_roles]
            
            user['realm_role'] = filtered_roles
        
        return JsonResponse({"users": users}, status=200)

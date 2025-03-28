from rest_framework.views import APIView
from utils.keycloak_auth import get_keycloak_admin
from django.http import JsonResponse
from team.views import UserRole

class UsersView(APIView):
    keycloak_scopes = {
        "GET": "team:read","POST": "team:add",
    }
    
    def get(self, request):
        try:
            keycloak_admin = get_keycloak_admin()
            
            users = keycloak_admin.get_users({})
            
            valid_roles = [role.value for role in UserRole]
            
            for user in users:
                user_id = user['id']
                all_realm_roles = keycloak_admin.get_realm_roles_of_user(user_id)
                
                filtered_roles = [role['name'] for role in all_realm_roles if role['name'] in valid_roles]
                
                user['realm_role'] = filtered_roles
            
            return JsonResponse({"users": users}, status=200)
        except Exception as e:
            return JsonResponse({"error": f"{e}"}, status=500)
    
    def post(self, request):
        keycloak_admin = get_keycloak_admin()
        try:
            # validation
            required_fields = ["username", "firstName", "lastName", "email", "password", "realm_role"]
            if not all(field in request.data for field in required_fields):
                return JsonResponse({"error": "missing required fields for user creation without group assignment"}, status=400)

            user_payload = {
                "username": request.data['username'],
                "firstName": request.data['firstName'],
                "lastName": request.data['lastName'],
                "email": request.data['email'],
                "enabled": True,
                "credentials": [{"type": "password", "value": request.data['password'], "temporary": False}]
            }


            realm_roles = {role['name']: role for role in keycloak_admin.get_realm_roles()}
            requested_role = request.data['realm_role']

            if requested_role not in realm_roles:
                return JsonResponse({"error": "invalid role"}, status=400)

            # organzation admin creator scenario
            super_admin_exists = any(role['name'] == UserRole.SUPER_ADMIN.value for role in realm_roles.values())
            organization_admin_exists = any(role['name'] == UserRole.ORGANIZATION_ADMIN.value for role in realm_roles.values())
            # i found that the super admin does have the organization admin role so i took this step
            if organization_admin_exists and not super_admin_exists:
                allowed_roles = [UserRole.TEAM_ADMIN.value, UserRole.STANDARD_USER.value]
                if requested_role not in allowed_roles:
                    return JsonResponse({"error": "error when creating with organization admin role"}, status=400)

            # super admin scenario
            if super_admin_exists:
                user_id = keycloak_admin.create_user(user_payload)
                role_assignment = [realm_roles[requested_role], realm_roles["public_dataproducts"]]
                keycloak_admin.assign_realm_roles(user_id, role_assignment)
                return JsonResponse({"user_id": user_id})
            else:
                return JsonResponse({"error": "error when creating with super admin role"}, status=400)
        except Exception as e:
            return JsonResponse({"error": f"{e}"}, status=500)

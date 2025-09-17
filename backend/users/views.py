from rest_framework.views import APIView
from utils.keycloak_auth import get_keycloak_admin, retrieve_current_user_id
from utils.policy_team_manager import add_user_to_policy_team
from django.http import JsonResponse
from team.views import UserRole

class UsersView(APIView):
    keycloak_scopes = {
        "GET": "team:read","POST": "team:add",
    }
    
    def get(self, request):
        search = request.GET.get("search")
        role = request.GET.get("role")

        try:
            keycloak_admin = get_keycloak_admin()
            users = keycloak_admin.get_users({})
            current_user_id = retrieve_current_user_id(request)
            
            valid_roles = [role.value for role in UserRole]
            
            current_user_roles = keycloak_admin.get_realm_roles_of_user(current_user_id)
            super_admin_exists = any(r['name'] == UserRole.SUPER_ADMIN.value for r in current_user_roles)
            organization_admin_exists = any(r['name'] == UserRole.ORGANIZATION_ADMIN.value for r in current_user_roles)
            
            for user in users:
                user_id = user['id']
                all_realm_roles = keycloak_admin.get_realm_roles_of_user(user_id)
                filtered_roles = [r['name'] for r in all_realm_roles if r['name'] in valid_roles]
                user['realm_role'] = filtered_roles

            # super admin scenario
            if search:
                search_lower = search.lower()
                filtered = []
                for u in users:
                    email = u.get("email", "").lower()
                    first_name = u.get("firstName", "")
                    last_name = u.get("lastName", "")
                    full_name = f"{first_name} {last_name}".strip().lower()
                    username = u.get("username", "").lower()


                    if (
                        search_lower in email
                        or search_lower in full_name
                        or search_lower in username
                    ):
                        filtered.append(u)
                users = filtered

            if role:
                filtered = []
                for u in users:
                    if role in u.get("realm_role", []):
                        filtered.append(u)
                users = filtered

            if super_admin_exists:
                return JsonResponse({"users": users}, status=200)
            
            # organization admin scenario
            if organization_admin_exists:
                groups = keycloak_admin.get_user_groups(current_user_id)
                
                # Get the organization group (top-level group that's not the Governance Group)
                org_groups = [g for g in groups if g['path'].count('/') == 1 and g.get('name') != 'Governance Group']
                
                if not org_groups:
                    # No organization found, return empty result
                    return JsonResponse({"users": []}, status=200)
                
                group_id = org_groups[0]['id']

                organization = keycloak_admin.get_group(group_id)
                ids = [d['id'] for d in [organization] + organization.get('subGroups', [])]
                
                members = []
                for gid in ids:
                    group_members = keycloak_admin.get_group_members(gid)
                    for m in group_members:
                        if m not in members:
                            members.append(m)

                for user in members:
                    uid = user['id']
                    all_roles = keycloak_admin.get_realm_roles_of_user(uid)
                    
                    filtered_roles = [r['name'] for r in all_roles if r['name'] in valid_roles]
                    
                    user['realm_role'] = filtered_roles

                filtered_users = [
                    user for user in members
                    if UserRole.TEAM_ADMIN.value in user['realm_role'] or UserRole.STANDARD_USER.value in user['realm_role']
                ]
                return JsonResponse({"users": filtered_users}, status=200)
            return JsonResponse({"users": users}, status=200)
            
        except Exception as e:
            return JsonResponse({"error": f"{e}"}, status=500)
    def post(self, request):
        keycloak_admin = get_keycloak_admin()
        try:
            current_user_id = retrieve_current_user_id(request)
            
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

            
            current_user_roles = keycloak_admin.get_realm_roles_of_user(current_user_id)
            super_admin_exists = any(role['name'] == UserRole.SUPER_ADMIN.value for role in current_user_roles)
            organization_admin_exists = any(role['name'] == UserRole.ORGANIZATION_ADMIN.value for role in current_user_roles)
            
            # organzation admin creator scenario
            if organization_admin_exists:
                
                groups = keycloak_admin.get_user_groups(current_user_id)
                group_id = [group['id'] for group in groups if group['path'].count('/') == 1][0]
                
                # check if the team has team admin and is not unspecified , if not create the user with team admin role
                if request.data["team"]!="" and requested_role == UserRole.TEAM_ADMIN.value:
                    team_members = keycloak_admin.get_group_members(group_id = request.data["team"])
                    for member in team_members:
                        realm_roles_of_user = keycloak_admin.get_realm_roles_of_user(member['id'])
                        for role in realm_roles_of_user:
                            if role.get('name') == UserRole.TEAM_ADMIN.value:
                                return JsonResponse({"error": "Team Admin already exists"}, status=400)
                                break

                allowed_roles = [UserRole.TEAM_ADMIN.value, UserRole.STANDARD_USER.value]
                if requested_role not in allowed_roles:
                    return JsonResponse({"error": "error when creating with organization admin role"}, status=400)
                user_id = keycloak_admin.create_user(user_payload)
                role_assignment = [realm_roles[requested_role], realm_roles["public_dataproducts"]]
                keycloak_admin.assign_realm_roles(user_id, role_assignment)
                user = keycloak_admin.get_user(user_id)
                keycloak_admin.update_user(
                    user_id=user_id,
                    payload=user_payload
                )
                # dont attempt to add a team if there's no team specified
                if request.data["team"]!="":
                    keycloak_admin.group_user_add(user_id=user_id, group_id=request.data["team"])
                
                # Auto-assign to policy team if user has admin role
                if requested_role in [UserRole.SUPER_ADMIN.value, UserRole.ORGANIZATION_ADMIN.value]:
                    add_user_to_policy_team(user_id)
                
                return JsonResponse({"user_id": user_id})

            # super admin creator scenario
            if super_admin_exists:
                user_id = keycloak_admin.create_user(user_payload)
                role_assignment = [realm_roles[requested_role], realm_roles["public_dataproducts"]]
                keycloak_admin.assign_realm_roles(user_id, role_assignment)
                
                # Auto-assign to policy team if user has admin role
                if requested_role in [UserRole.SUPER_ADMIN.value, UserRole.ORGANIZATION_ADMIN.value]:
                    add_user_to_policy_team(user_id)
                
                return JsonResponse({"user_id": user_id})
        except Exception as e:
            return JsonResponse({"error": f"{e}"}, status=500)

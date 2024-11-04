from keycloak import KeycloakAdmin, KeycloakOpenID
from django.conf import settings
from typing import Union
from core.user_id import get_current_user_id, get_current_user_name
import jwt 
from rest_framework.response import Response
from rest_framework import status
import re
from dataproduct.models import DataProduct

def get_current_user_id(request=None) -> Union[str, None]:
    """Retrieves the ID (username) of the user who made the request

    Args:
        request (Request): A Request object to extract the user ID from. If omitted, will attempt to get the user ID from thread local storage.

    Returns:
        A user ID or None
    """
    if request is not None:
        cur_user = request.userinfo
        return cur_user['sub'] or cur_user['preferred_username']
    else:
        return get_current_user_id() or get_current_user_name()


def get_current_user_name(request):
    if request is not None:
        cur_user = request.userinfo
        return cur_user["preferred_username"]
    else:
        return get_current_user_name() or get_current_user_id()

def get_keycloak_admin():
    config = settings.KEYCLOAK_CONFIG
    return KeycloakAdmin(
        server_url=config['KEYCLOAK_INTERNAL_SERVER_URL'] + "/auth",
        username=config['KEYCLOAK_ADMIN_USERNAME'],
        password=config['KEYCLOAK_ADMIN_PASSWORD'],
        realm_name=config['KEYCLOAK_REALM'],
        user_realm_name="master",
        verify=False)

def get_current_user(request):
    current_user = request.current_user 
    if current_user is None:
        return Response({"message": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)
    return current_user

def get_client_id():
    config = settings.KEYCLOAK_CONFIG
    keycloak_admin = get_keycloak_admin()
    clients = keycloak_admin.get_clients()
    for client in clients:
        if client["clientId"] == config["KEYCLOAK_CLIENT_ID"]:
            return client["id"]
    return None

def get_keycloak_openid(request = None) -> KeycloakOpenID:
        """
        :param get_response:
        """
        config = settings.KEYCLOAK_CONFIG

        # Read configurations
        try:
            server_url = config['KEYCLOAK_SERVER_URL']
            client_id = config['KEYCLOAK_CLIENT_ID']
            realm = config['KEYCLOAK_REALM']
        except KeyError as e:
            raise Exception("KEYCLOAK_SERVER_URL, KEYCLOAK_CLIENT_ID or KEYCLOAK_REALM not found.")

        client_secret_key = config.get('KEYCLOAK_CLIENT_SECRET_KEY', None)

        # Create Keycloak instance
        if request is None:
            custom_headers = {}
        else:
            custom_headers = {
                "X-Forwarded-For": request.headers.get('X-Forwarded-For')
            }

        keycloak = KeycloakOpenID(server_url=server_url,
                                       client_id=client_id,
                                       realm_name=realm,
                                       client_secret_key=client_secret_key,
                                       custom_headers=custom_headers,
                                       verify=False) # @todo : add env var for local dev
        return keycloak



def retrieve_current_user_id(request):
    try:
        jwt_token = request.headers["Authorization"].split(" ")[1]
        decoded_jwt = jwt.decode(jwt_token, options={"verify_signature": False})
        return decoded_jwt["sub"]
    except Exception:
        return None



def get_team_admins(team_id):
    keycloak_admin = get_keycloak_admin()
    all_members = keycloak_admin.get_group_members(team_id, {"briefRepresentation":False})
    admins = []
    print(keycloak_admin.get_realm_roles_of_user(all_members[0]["id"]))
    for member in all_members:
        member_realm_roles = keycloak_admin.get_realm_roles_of_user(member["id"])
        member_realm_roles = [realm_role["name"] for realm_role in member_realm_roles]
        if "team_admin" in member_realm_roles:
            admins.append(member)
    return admins


def get_organization_admin(organization_id):
    keycloak_admin = get_keycloak_admin()
    organization_admin = keycloak_admin.get_group_members(organization_id)[0]
    return organization_admin



def list_data_products_permissions(current_user):
    user_realm_roles = current_user["roles"]
    viewer_role_pattern = r"\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}_viewer\b"
    editor_role_pattern = r"\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}_editor\b"
    external_dp_viewer = []
    external_dp_editor = []
    
    data_products = []

    for role in user_realm_roles:
        if re.fullmatch(viewer_role_pattern, role):
            external_dp_viewer.append(role.split("_")[0])
        if re.fullmatch(editor_role_pattern, role):
            external_dp_editor.append(role.split("_")[0])

    combined_set = set(external_dp_editor) | set(external_dp_viewer)  
    combined_list = list(combined_set)
    for id in combined_list:
        perm=[]
        if id in external_dp_viewer:
            perm.append("viewer")
        if id in external_dp_editor:
            perm.append("editor") 
        data_products.append({
            "id":id,
            "permissions":perm
        })
    return data_products     
    
    


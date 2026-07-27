from datetime import datetime, timedelta
import requests
import os
import jwt
import logging
import secrets
import string
from rest_framework.authtoken.views import ObtainAuthToken
from rest_framework.authtoken.models import Token
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework import status
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework.permissions import AllowAny, BasePermission
from mailer.sender import SendMail
from mailer.templates.verify_email import verifyEmailTemplateView
from django.core.mail import send_mail
from core.settings import EMAIL_HOST_USER
from utils.keycloak_auth import get_keycloak_admin, get_keycloak_openid, get_current_user_id, get_number_of_logged_in_users
from keycloak.exceptions import KeycloakAuthenticationError
from hop.views import get_assigned_instance, start_hop_container
from hop.instances import user_instances, available_instances
from rest_framework.views import APIView
from rest_framework import status
from binascii import unhexlify
from django.http import JsonResponse
from django.conf import settings
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from cryptography.hazmat.primitives import padding
from cryptography.hazmat.backends import default_backend
from base64 import b64decode
from utils.env_configs import (
    BASE_URL, APP_REALM, REST_REDIRECT_URI, PASSWORD_RESET_SIGNING_KEY)

import docker
from utils.keycloak_auth import get_keycloak_admin, get_keycloak_admin
from hop.views import redis_client_for_hop
import json

minio_access_key = os.getenv("MINIO_ACCESS_KEY")
minio_secret_key = os.getenv("MINIO_SECRET_KEY")
minio_host = os.getenv("MINIO_HOST")
PASSWORD_RESET_PURPOSE = "password_reset"
PASSWORD_RESET_TOKEN_TTL = timedelta(minutes=30)


logger = logging.getLogger(__name__)

class KeycloakTokenAPI(APIView):
    permission_classes = [AllowAny]
    throttle_scope = 'auth'
    """
    endpoint for generating bearer token based on username and password
    """
    
    @swagger_auto_schema(
        operation_summary="Login — get Keycloak Bearer token",
        operation_description=(
            "Exchange Keycloak username and password for a Bearer token. "
            "Copy the `bearer_token` value from the response, then click the **Authorize** button "
            "at the top of this page and enter it as: `Bearer <token>`."
        ),
        tags=["Auth"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=['username', 'password'],
            properties={
                'username': openapi.Schema(type=openapi.TYPE_STRING),
                'password': openapi.Schema(type=openapi.TYPE_STRING),
            }
        ),
        responses={
            200: openapi.Schema(
                type=openapi.TYPE_OBJECT,
                properties={
                    'bearer_token': openapi.Schema(type=openapi.TYPE_STRING),
                    'refresh_token': openapi.Schema(type=openapi.TYPE_STRING),
                }
            ),
            400: "Missing username or password",
            401: "Authentication failed",
        }
    )
    def post(self, request, *args, **kwargs):
        """
            method used to get token based on valid username and password
        """
        try:
            username = request.data.get("username")
            password = request.data.get("password")

            if not username or not password:
                return Response(
                    {"error": "username/ password validation"}, 
                    status=status.HTTP_400_BAD_REQUEST
                )

            keycloak_openid = get_keycloak_openid(request)

            token = keycloak_openid.token(
                username=username,
                password=password,
                grant_type=["password"]
            )

            return Response({
                "bearer_token": token["access_token"],
                "refresh_token": token["refresh_token"]
            }, status=status.HTTP_200_OK)

        except Exception as e:
            return Response(
                {"error": "authentication failed"},
                status=status.HTTP_401_UNAUTHORIZED
            )

class LoginAPI(APIView):
    permission_classes = [AllowAny]
    throttle_scope = 'auth'

    @swagger_auto_schema(
        operation_summary="Login — get Keycloak Bearer token",
        operation_description="Exchange Keycloak username and password for a Bearer token.",
        tags=["Auth"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=['username', 'password'],
            properties={
                'username': openapi.Schema(type=openapi.TYPE_STRING),
                'password': openapi.Schema(type=openapi.TYPE_STRING),
            }
        ),
        responses={
            200: openapi.Schema(
                type=openapi.TYPE_OBJECT,
                properties={
                    'bearer_token': openapi.Schema(type=openapi.TYPE_STRING),
                    'refresh_token': openapi.Schema(type=openapi.TYPE_STRING),
                }
            ),
            400: "Missing username or password",
            401: "Authentication failed",
        }
    )
    def post(self, request, *args, **kwargs):
        try:
            username = request.data.get("username")
            password = request.data.get("password")

            if not username or not password:
                return Response(
                    {"error": "username/password required"},
                    status=status.HTTP_400_BAD_REQUEST
                )

            keycloak_openid = get_keycloak_openid(request)
            token = keycloak_openid.token(
                username=username,
                password=password,
                grant_type=["password"]
            )

            decoded = jwt.decode(token["access_token"], options={"verify_signature": False})
            return Response({
                "bearer_token": token["access_token"],
                "refresh_token": token["refresh_token"],
                "user_id": decoded.get("sub"),
                "email": decoded.get("email"),
            }, status=status.HTTP_200_OK)

        except Exception:
            return Response(
                {"error": "authentication failed"},
                status=status.HTTP_401_UNAUTHORIZED
            )


class Roles(APIView):
    @swagger_auto_schema(
        tags=["Auth"],
        operation_summary="Get current user roles",
        operation_description="Returns the list of Keycloak roles assigned to the currently authenticated user.",
        responses={
            200: openapi.Schema(
                type=openapi.TYPE_OBJECT,
                properties={
                    'roles': openapi.Schema(type=openapi.TYPE_ARRAY, items=openapi.Schema(type=openapi.TYPE_STRING)),
                }
            ),
            401: "Not authenticated",
        }
    )
    def get(self, request):
        current_user = request.current_user
        # CurrentUserMiddleware sets current_user to None on any resolution
        # failure (missing/invalid token, Keycloak unreachable, JWKS failure).
        # Fail closed with 401 instead of a 500 on None.get() (SPEED-672).
        if current_user is None:
            return Response({'error': 'Not authenticated'}, status=status.HTTP_401_UNAUTHORIZED)
        roles = current_user.get('roles', [])
        return Response({'roles': roles}, status=status.HTTP_200_OK)

class Authorization (APIView):
    permission_classes = [AllowAny]
     
    """
    API to get details of current logged in user
    """
    @swagger_auto_schema(
        tags=["Auth"],
        operation_summary="Get current user info",
        operation_description="Returns details of the currently authenticated user, including team/org membership status.",
        responses={
            200: openapi.Schema(
                type=openapi.TYPE_OBJECT,
                properties={
                    'success': openapi.Schema(type=openapi.TYPE_BOOLEAN),
                    'team_org_membership': openapi.Schema(type=openapi.TYPE_BOOLEAN),
                }
            ),
            401: "Invalid or expired token",
        }
    )
    def get(self, request, *args, **kwargs):
        """
        Endpoint for getting details of the current logged in user 
        """
        reqToken: str = request.META.get('HTTP_AUTHORIZATION')
        if reqToken is None:
            return Response({'error': 'Authorization header was not provider or invalid'})
        
        access_token = reqToken.replace("Bearer ", "")
        keycloak_openid = get_keycloak_openid(request)
        token_info = keycloak_openid.introspect(access_token)
        if (not token_info['active']):
            return Response({'error': 'Authorization token is invalid or expired'}, status=status.HTTP_401_UNAUTHORIZED)
        
        current_user = request.current_user
        # Guard against an unresolved user (None) so we fail closed with 401
        # instead of a 500 on None['team_org_membership'] (SPEED-672).
        if current_user is None:
            return Response({'error': 'Invalid or expired token'}, status=status.HTTP_401_UNAUTHORIZED)
        return Response({'success': True, 'team_org_membership': current_user.get('team_org_membership')}, status=status.HTTP_200_OK)
    
class Logout (APIView):
    permission_classes = [AllowAny]
     
    """
    API to logout user
    """
    @swagger_auto_schema(
        tags=["Auth"],
        operation_summary="Logout",
        operation_description=(
            "Clears the caller's local session. If a valid bearer token is "
            "presented, additionally revokes ALL of that user's Keycloak "
            "sessions (log out everywhere) and stops their Hop containers. "
            "A missing, expired or invalid token still returns 200 after local "
            "cleanup and performs no privileged action."
        ),
        responses={
            200: "Logout successful",
        }
    )
    def post(self, request, *args, **kwargs):
        """Log the caller out.

        Security: the privileged side effects (stopping the user's Hop
        containers and revoking their Keycloak sessions) are performed ONLY
        for a subject proven by token introspection — never for a subject read
        from an unverified JWT. A forged or unsigned token fails introspection,
        so an attacker cannot log out or disrupt another user. A missing,
        expired or invalid token still clears the local session but performs no
        privileged action.

        Session scope: this revokes ALL of the caller's Keycloak sessions
        (log out everywhere), which is the safe default for an explicit logout.
        """
        # Always clear the local session, regardless of what follows.
        try:
            verified_sub = self._verified_subject(request)

            if verified_sub is not None:
                self._revoke_user(verified_sub)
        finally:
            request.session.flush()

        return Response("logout successful", status=status.HTTP_200_OK)

    @staticmethod
    def _verified_subject(request):
        """Return the token subject only if introspection confirms the token is
        active; otherwise None. Never trusts an unverified JWT."""
        header = request.headers.get('Authorization') or ''
        parts = header.split()
        if len(parts) != 2 or parts[0].lower() != 'bearer':
            return None
        token = parts[1]
        try:
            token_info = get_keycloak_openid(request).introspect(token)
        except Exception as e:
            logger.warning("logout: token introspection failed: %s", e)
            return None
        if not token_info.get('active'):
            return None
        return token_info.get('sub')

    @staticmethod
    def _revoke_user(user_id):
        """Best-effort: stop the verified caller's Hop containers and revoke
        their Keycloak sessions. Each step is isolated so one failure (e.g.
        Keycloak or Docker down) never blocks the local session flush."""
        try:
            keycloak_admin = get_keycloak_admin()
        except Exception as e:
            logger.warning("logout: keycloak admin init failed for %s: %s", user_id, e)
            return
        try:
            username = keycloak_admin.get_user(user_id).get("username")
        except Exception as e:
            logger.warning("logout: could not resolve user %s: %s", user_id, e)
            username = None

        if username:
            try:
                client = docker.from_env()
                label_value = f"hop_instance_of_{username}"
                for container in client.containers.list(
                        all=True, filters={"label": f"hop_instance={label_value}"}):
                    container.stop(timeout=0)
                    container.remove(force=True)
            except Exception as e:
                logger.warning("logout: hop container cleanup failed for %s: %s", username, e)

        try:
            keycloak_admin.user_logout(user_id)
        except Exception as e:
            logger.warning("logout: keycloak session revocation failed for %s: %s", user_id, e)


class KeyCloakLoginAPI(APIView):
    permission_classes = [AllowAny]
    throttle_scope = 'auth'
    
    """
    API for authenticating with Keycloak (exchange code for token)
    """
    @swagger_auto_schema(
        tags=["Auth"],
        operation_summary="Exchange authorization code for token",
        operation_description="Exchanges a Keycloak OAuth authorization code for an access token. Also provisions a Hop container for the user if one does not already exist.",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=['code'],
            properties={
                'code': openapi.Schema(type=openapi.TYPE_STRING, description="OAuth authorization code from Keycloak redirect"),
            }
        ),
        responses={
            200: "Keycloak credentials including access_token, refresh_token, and permissions",
            400: "Missing authorization code",
            401: "Authentication failed",
        }
    )
    def post(self, request, *args, **kwargs):
        """
        Endpoint for authenticating with Keycloak (exchange code for token)
        """
        redis_queue_name = "hop_waiting_queue"
        
        try:
            nb_instances = int(os.getenv("NB_HOP_INSTANCES", "2"))
            base_image_of_hop_instance = "speedykom/speedy-hop-custom:2.0"

            config = settings.KEYCLOAK_CONFIG
            keycloak = get_keycloak_openid(request)

            code = request.data.get("code", None)
            if not code:
                logger.error("Login failed: Authorization code missing")
                return Response(
                    {"result": "Login failed - missing authorization code"}, 
                    status=status.HTTP_400_BAD_REQUEST
                )

            credentials = keycloak.token(
                grant_type='authorization_code',
                code=code,
                redirect_uri=config["KEYCLOAK_REDIRECT_URI"] + "/",
                scope="openid email profile offline_access roles",
            )

            if not credentials:
                print("invalid credentials received")
                return Response(
                    {"result": "authentication failed, invalid credentials"},
                    status=status.HTTP_401_UNAUTHORIZED
                )

            keycloak_admin = get_keycloak_admin()
            client_id = config['KEYCLOAK_CLIENT_ID']
            client_id = keycloak_admin.get_client_id(client_id)
            client_authz_settings = keycloak_admin.get_client_authz_settings(client_id=client_id)
            keycloak.authorization.load_config(client_authz_settings)

            user_permissions = keycloak.get_permissions(credentials['access_token'])
            if user_permissions is None:
                logger.error("No permissions returned for user")
                return Response(
                    {"result": "Authentication failed - no user permissions available"},
                    status=status.HTTP_401_UNAUTHORIZED
                )

            credentials["permissions"] = list(map(lambda p: {'name': p.name, 'scopes': p.scopes}, user_permissions))

            username_suffix = jwt.decode(credentials['id_token'], options={"verify_signature": False}).get("preferred_username")
            user_id = jwt.decode(credentials['id_token'], options={"verify_signature": False}).get("sub")

            decoded_access = jwt.decode(credentials['access_token'], options={"verify_signature": False})
            user_realm_roles = set(decoded_access.get("realm_access", {}).get("roles", []))
            NON_DATA_ROLES = {"super_admin", "organization_admin"}
            needs_hop_instance = not user_realm_roles.intersection(NON_DATA_ROLES)

            if not needs_hop_instance:
                return Response(credentials, status=status.HTTP_200_OK)

            minio_access_key = os.getenv("MINIO_ACCESS_KEY")
            minio_secret_key = os.getenv("MINIO_SECRET_KEY")
            minio_host = os.getenv("MINIO_HOST")
            if not all([minio_access_key, minio_secret_key, minio_host]):
                logger.error("Missing MinIO environment variables")
                return Response({"result": "Missing MinIO credentials"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            client = docker.from_env()

            # ensure the network exists
            try:
                client.networks.get("backup_network")
            except docker.errors.APIError:
                client.networks.create("backup_network", driver="bridge")
            
            hop_instance_string = f"hop_instance_of_{username_suffix}"
            hop_instance_used_ports = set()
            number_of_running_hop_instances = 0
            existing_container = None
            assigned_port = None
            try:
                all_containers = client.containers.list(all=True, filters={"label": "hop_instance"})

                for cont in all_containers:
                    cont_labels = cont.labels

                    # reserve ports from every container (running or stopped) so a stopped
                    # hop{port} container doesn't get its name reused and trigger a 409 on create
                    if 'assigned_port' in cont_labels:
                        hop_instance_used_ports.add(cont_labels['assigned_port'])

                    if cont.status == 'running':
                        number_of_running_hop_instances += 1

                    if cont_labels.get('hop_instance') == hop_instance_string:
                        existing_container = cont

                current_queue = redis_client_for_hop.lrange(redis_queue_name, 0, -1)

                MAX_RUNNING_INSTANCES = nb_instances
                is_instance_allowed = True
                if (hop_instance_string not in current_queue) and (existing_container is None) and (number_of_running_hop_instances >= MAX_RUNNING_INSTANCES):
                    redis_client_for_hop.lpush(redis_queue_name, hop_instance_string)
                    is_instance_allowed = False


                for i in range(MAX_RUNNING_INSTANCES + 1):
                    potential_port = str(61000 + i)
                    if potential_port not in hop_instance_used_ports:
                        assigned_port = potential_port
                        break

                if is_instance_allowed:
                    container = None
                    is_new_container = False

                    if existing_container:
                        container = existing_container
                        if container.status != 'running':
                            container.start()
                        else:
                            print(f"container {container.name} is already running")
                    else:
                        # container doesn't exist => create a new one
                        print(f"Creating new container with hop_instance: {hop_instance_string}")
                        is_new_container = True

                        # no free port means every Hop slot is taken; refuse rather than
                        # fall through with an unassigned port and create a broken hopNone container
                        if assigned_port is None:
                            logger.error(
                                "No free Hop port available for user %s - all instance slots are allocated. "
                                "Ensure free ports exist or remove any unused/stopped Hop instances.",
                                username_suffix,
                            )
                            return JsonResponse(
                                {
                                    "status": "error",
                                    "message": "No Hop instance slot is currently available. Please retry shortly.",
                                },
                                status=503,
                            )

                        # final safety net: a container named hop{port} could exist without
                        # the hop_instance label (manual creation, legacy state), invisible to
                        # the scan above. Surface a clear error rather than a raw docker 409.
                        container_name = f"hop{assigned_port}"
                        try:
                            stale = client.containers.get(container_name)
                            return JsonResponse(
                                {
                                    "status": "error",
                                    "message": f"Container name {container_name} is already in use (id={stale.id[:12]}, status={stale.status}) but is not tracked by a hop_instance label. Remove it manually and retry.",
                                },
                                status=409,
                            )
                        except docker.errors.NotFound:
                            pass

                        container = client.containers.run(
                            base_image_of_hop_instance,
                            tty=True,
                            name=container_name,
                            detach=True,
                            user="0",
                            mem_limit="3.8g",
                            network="speedymesh_default",
                            environment={
                                "USER_ID": user_id,
                                "MINIO_ACCESS_KEY": minio_access_key,
                                "MINIO_SECRET_KEY": minio_secret_key,
                                "MINIO_HOST": minio_host,
                                "HOP_OPTIONS": "-Xms1g -Xmx3g -XX:MaxMetaspaceSize=200m -XX:+UseG1GC"
                            },
                            ports=None,
                            labels={
                                "hop_instance": hop_instance_string,
                                "assigned_port": assigned_port,
                                "username": username_suffix,
                                "user_id": user_id,
                            }
                        )

                    # setup for new containers
                    if is_new_container:
                        download_commonsNetJar_cmd = "wget -O /usr/local/tomcat/webapps/ROOT/WEB-INF/lib/commons-net-3.8.0.jar https://repo1.maven.org/maven2/commons-net/commons-net/3.8.0/commons-net-3.8.0.jar" 
                        download_result = container.exec_run(download_commonsNetJar_cmd)
                        
                        if download_result.exit_code != 0: 
                            print(f"failed to  download FTP jar: {download_result.output.decode()}") 
                        else: 
                            print("minio FTP package jar downloaded successfully")

                        project_root = "/usr/local/tomcat/webapps/ROOT/config/projects"
                        project_path = f"{project_root}/default"
                        container.exec_run(f"mkdir -p {project_path}")
                        hop_projects_json = {
                            "projects": [
                                {
                                    "name": "default",
                                    "description": f"User-specific Hop project for {username_suffix}",
                                    "filename": project_path,
                                    "default": True
                                }
                            ]
                        }
                        hop_projects_content = json.dumps(hop_projects_json, indent=2)
                        container.exec_run(f"bash -c 'cat > /usr/local/tomcat/webapps/ROOT/config/hop-projects.json << \"EOF\"\n{hop_projects_content}\nEOF'")
                        container.exec_run(f"mkdir -p /usr/local/tomcat/webapps/ROOT/audit/default")
                        external_files_path = f"{project_path}/external_files"
                        container.exec_run(f"mkdir -p {external_files_path}")

                        ftp_download_cmd = f"cd {external_files_path} && wget -r -nd \"ftp://{minio_access_key}:{minio_secret_key}@{minio_host}/pipelines/external_files/{user_id}/\""
                        download_result = container.exec_run(f"bash -c '{ftp_download_cmd}'")
                        if download_result.exit_code != 0:
                            print(f"failed to download external files from FTP: {download_result.output.decode()}")
                        else:
                            print("external files downloaded successfully from FTP")
                        
                        container.restart()

            except Exception as e:
                logger.exception("Hop instance setup failed for user %s", username_suffix)
                return JsonResponse(
                    {"status": "error", "message": str(e), "error_type": type(e).__name__},
                    status=500,
                )

            return Response(credentials, status=status.HTTP_200_OK)

        except Exception as e:
            logger.exception("Keycloak login failed (%s)", type(e).__name__)
            return Response(
                {
                    "result": "authentication failed",
                    "error_type": type(e).__name__,
                    "detail": str(e),
                },
                status=status.HTTP_401_UNAUTHORIZED,
            )



    """API to refresh and update keycloak access token
    """
    @swagger_auto_schema(
        tags=["Auth"],
        operation_summary="Refresh access token",
        operation_description="Exchange a Keycloak refresh token for a new access token.",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=['refresh_token'],
            properties={
                'refresh_token': openapi.Schema(type=openapi.TYPE_STRING, description="Keycloak refresh token"),
            }
        ),
        responses={
            200: "New Keycloak token response",
            400: "Failed to get access token",
        }
    )
    def put(self, request, *args, **kwargs):
        """
        Endpoint for refreshing and updating Keycloak access token
        """
        refresh_token = request.data.get("refresh_token", None)
        form_data = {
            "client_id": os.getenv("CLIENT_ID"),
            "client_secret": os.getenv("CLIENT_SECRET"),
            "grant_type": "refresh_token",
            "refresh_token": refresh_token
        }

        res = requests.post(f"{BASE_URL}/realms/{APP_REALM}/protocol/openid-connect/token",
                            data=form_data)

        if res.status_code == 200:

            data = res.json()
            return Response(data, status=status.HTTP_200_OK)

        return Response({"result": "Failed to get access token."}, status=status.HTTP_400_BAD_REQUEST)

        
class IsKeycloakAuthenticated(BasePermission):


    def has_permission(self, request, view):
        auth_header = request.META.get("HTTP_AUTHORIZATION", "").split()
        if len(auth_header) != 2 or auth_header[0].lower() != "bearer":
            return False

        try:
            userinfo = get_keycloak_openid(request).userinfo(auth_header[1])
        except Exception:
            return False

        if not isinstance(userinfo, dict) or not userinfo.get("sub"):
            return False

        request.userinfo = userinfo
        return True


class PasswordAPI(APIView):

    def get_permissions(self):
        if self.request.method == 'POST':
            return [AllowAny()]
        return [IsKeycloakAuthenticated()]

    """
    API view to create, update Keycloak user password after reset request
    """
    @swagger_auto_schema(
        tags=["Auth"],
        operation_summary="Set password after reset",
        operation_description="Set a new Keycloak password using a reset token received by email.",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=['newPassword', 'confirmPassword', 'token'],
            properties={
                'newPassword': openapi.Schema(type=openapi.TYPE_STRING, description="New password"),
                'confirmPassword': openapi.Schema(type=openapi.TYPE_STRING, description="Must match newPassword"),
                'token': openapi.Schema(type=openapi.TYPE_STRING, description="JWT reset token from the email link"),
            }
        ),
        responses={
            200: "Password created successfully",
            400: "Invalid password or reset token",
            401: "Token expired or invalid",
            500: "Unable to create user password",
        }
    )
    def post(self, request, *args, **kwargs):
        """
        Endpoint for changing password
        """
        newPassword = request.data.get("newPassword", None)
        confirmPassword = request.data.get("confirmPassword", None)
        token = request.data.get("token", None)

        if not newPassword or newPassword != confirmPassword:
            return Response({'errorMessage': 'Invalid password'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            if not token or not isinstance(token, str):
                raise jwt.InvalidTokenError
            decode = jwt.decode(token, PASSWORD_RESET_SIGNING_KEY, algorithms=['HS256'])
            if decode.get('purpose') != PASSWORD_RESET_PURPOSE:
                raise jwt.InvalidTokenError
            user_id = decode.get('id')
            if not user_id:
                raise jwt.InvalidTokenError
        except jwt.ExpiredSignatureError:
            return Response({'errorMessage': 'Reset password token expired'}, status=status.HTTP_401_UNAUTHORIZED)
        except jwt.InvalidTokenError:
            return Response({'errorMessage': 'Invalid reset password token'}, status=status.HTTP_401_UNAUTHORIZED)

        try:
            keycloak_admin = get_keycloak_admin()
            keycloak_admin.set_user_password(user_id=user_id, password=newPassword, temporary=False)
            return Response({'message': 'Password created successfully'}, status=status.HTTP_200_OK)
        except Exception as err:
            return Response({'errorMessage': 'Unable to create user password'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        
    """
    API view to change Keycloak user password
    """
    @swagger_auto_schema(
        tags=["Auth"],
        operation_summary="Change user password",
        operation_description="Update the authenticated Keycloak user's password. Passwords are AES-CBC encrypted before being sent.",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=['currentPassword', 'newPassword', 'confirmPassword'],
            properties={
                'currentPassword': openapi.Schema(type=openapi.TYPE_STRING, description="AES-CBC encrypted current password (base64)"),
                'newPassword': openapi.Schema(type=openapi.TYPE_STRING, description="AES-CBC encrypted new password (base64)"),
                'confirmPassword': openapi.Schema(type=openapi.TYPE_STRING, description="AES-CBC encrypted confirmation password (base64)"),
            }
        ),
        responses={
            200: "Password updated successfully",
            400: "Passwords do not match",
            500: "Unable to decrypt or update user password",
        }
    )
    def put(self, request, *args, **kwargs):
        """
        Endpoint for changing Keycloak password 
        """
        key_hex = os.getenv("PASSWORD_HEX_KEY")
        key = unhexlify(key_hex)
        iv_hex = os.getenv("PASSWORD_IVHEX")
        iv = unhexlify(iv_hex)

        try:
            if "id" in request.data:
                return JsonResponse(
                    {'errorMessage': 'User ID is not accepted'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            userinfo = getattr(request, "userinfo", None)
            user_id = userinfo.get("sub") if userinfo else None
            if not user_id:
                return JsonResponse(
                    {'errorMessage': 'Unable to identify authenticated user'},
                    status=status.HTTP_401_UNAUTHORIZED,
                )

            encrypted_new_password = request.data.get("newPassword", None)
            encrypted_confirm_password = request.data.get("confirmPassword", None)
            encrypted_current_password = request.data.get("currentPassword", None)

            # Function to decrypt and unpad passwords
            def decrypt_password(encrypted_password):
                cipher = Cipher(algorithms.AES(key), modes.CBC(iv), backend=default_backend())
                decryptor = cipher.decryptor()
                unpadder = padding.PKCS7(algorithms.AES.block_size).unpadder()

                decrypted_password = decryptor.update(b64decode(encrypted_password)) + decryptor.finalize()
                unpadded_password = unpadder.update(decrypted_password) + unpadder.finalize()
                return unpadded_password.decode('utf-8')

            # Decrypt both passwords
            new_password = decrypt_password(encrypted_new_password)
            confirm_password = decrypt_password(encrypted_confirm_password)

            if new_password != confirm_password:
                return JsonResponse({'errorMessage': 'Passwords do not match'}, status=status.HTTP_400_BAD_REQUEST)

            keycloak_admin = get_keycloak_admin()

           
            if not encrypted_current_password:
                return JsonResponse({'errorMessage': 'Current password is required'}, status=status.HTTP_400_BAD_REQUEST)

            current_password = decrypt_password(encrypted_current_password)
            try:
                username = keycloak_admin.get_user(user_id).get("username")
                get_keycloak_openid(request).token(username, current_password)
            except KeycloakAuthenticationError:
                return JsonResponse({'errorMessage': 'Current password is incorrect'}, status=status.HTTP_400_BAD_REQUEST)

            keycloak_admin.set_user_password(user_id=user_id, password=new_password, temporary=False)

            return JsonResponse({'message': 'Password updated successfully'}, status=status.HTTP_200_OK)
        except Exception:
            return JsonResponse({'errorMessage': 'Unable to decrypt or update user password'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        

class ResetPasswordAPI(APIView):
    """
    API view to reset users password
    """
    permission_classes = [AllowAny, ]

    @swagger_auto_schema(
        tags=["Auth"],
        operation_summary="Request password reset",
        operation_description="Send a password reset email to the user with the given email address.",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=['email'],
            properties={
                'email': openapi.Schema(type=openapi.TYPE_STRING, description="Email address of the account to reset"),
            }
        ),
        responses={
            200: "Reset password link sent",
            404: "Account not found",
            500: "Unable to reset the user password",
        }
    )
    def post(self, request, **kwargs):
        """
        Endpoint for sending email reset password 
        """
        try:
            keycloak_admin = get_keycloak_admin()
            users = keycloak_admin.get_users({
                "email": request.data.get("email", None)
            })

            if len(users) == 0:
                return Response({'errorMessage': 'Account not found'}, status=status.HTTP_404_NOT_FOUND)
            
            user = users[0]

            now = datetime.utcnow()
            payload = {
                "id": user["id"],
                "purpose": PASSWORD_RESET_PURPOSE,
                "jti": secrets.token_urlsafe(16),
                "iat": now,
                "exp": now + PASSWORD_RESET_TOKEN_TTL,
            }

            token = jwt.encode(payload, PASSWORD_RESET_SIGNING_KEY, algorithm='HS256')
            redirectUri = f"{REST_REDIRECT_URI}?tok={token}"

            SendMail("Speedymesh Reset Password", user, redirectUri)

            return Response({'message': 'Reset password link has been sent to your email'}, status=status.HTTP_200_OK)
        except Exception as err:
            return Response({'errorMessage': 'Unable to reset the user password'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    """
    API endpoint to verify reset password token
    """
    @swagger_auto_schema(
        tags=["Auth"],
        operation_summary="Verify reset password token",
        operation_description="Validate a JWT reset password token received from the reset email link.",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=['token'],
            properties={
                'token': openapi.Schema(type=openapi.TYPE_STRING, description="JWT reset token from the email link"),
            }
        ),
        responses={
            200: "Token is valid ({\"valid\": true})",
            401: "Token expired or invalid",
        }
    )
    def patch(self, request, *args, **kwargs):
        """
        Endpoint for reset password token verification
        """
        try:
            token = request.data.get("token")
            if not token or not isinstance(token, str):
                raise jwt.InvalidTokenError
            decode = jwt.decode(token, PASSWORD_RESET_SIGNING_KEY, algorithms=['HS256'])
            if decode.get('purpose') != PASSWORD_RESET_PURPOSE:
                raise jwt.InvalidTokenError
            return Response({"valid": True}, status=status.HTTP_200_OK)
        except jwt.ExpiredSignatureError:
            return Response({'errorMessage': 'Reset password token expired'}, status=status.HTTP_401_UNAUTHORIZED)
        except jwt.InvalidTokenError:
            return Response({'errorMessage': 'Token provided is invalid'}, status=status.HTTP_401_UNAUTHORIZED)


OTP_EXPIRY_SECONDS = 600  # 10 minutes


def _otp_redis_key(user_id: str) -> str:
    return f"email_otp:{user_id}"


def _send_otp_email(new_email: str, otp: str, name: str = '') -> None:
    subject = "Verify Your Email Address – SpeedyMesh"
    html_message = verifyEmailTemplateView(name=name or new_email, new_email=new_email, otp=otp)
    try:
        send_mail(
            subject=subject,
            message=f"Your SpeedyMesh email verification code is: {otp}. Valid for 10 minutes.",
            from_email=EMAIL_HOST_USER,
            recipient_list=[new_email],
            fail_silently=False,
            html_message=html_message,
        )
    except Exception as e:
        logger.error(f"Failed to send OTP email: {e}")


class EmailOTPSendAPI(APIView):
    """Send a 6-digit OTP to a new email address for verification."""

    @swagger_auto_schema(
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["userId", "newEmail"],
            properties={
                "userId": openapi.Schema(type=openapi.TYPE_STRING),
                "newEmail": openapi.Schema(type=openapi.TYPE_STRING),
            },
        )
    )
    def post(self, request, *args, **kwargs):
        user_id = request.data.get("userId")
        new_email = request.data.get("newEmail")
        name = request.data.get("name", "")

        if not user_id or not new_email:
            return Response(
                {"error": "userId and newEmail are required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        otp = "".join(secrets.choice(string.digits) for _ in range(6))
        payload = json.dumps({"otp": otp, "newEmail": new_email})

        try:
            redis_client_for_hop.setex(_otp_redis_key(user_id), OTP_EXPIRY_SECONDS, payload)
        except Exception as e:
            logger.error(f"Redis error storing OTP: {e}")
            return Response(
                {"error": "Could not store verification code. Please try again."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        _send_otp_email(new_email, otp, name=name)
        return Response({"message": "Verification code sent"}, status=status.HTTP_200_OK)


class EmailOTPVerifyAPI(APIView):
    """Verify the OTP and update the user's email in Keycloak."""

    @swagger_auto_schema(
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["userId", "otp"],
            properties={
                "userId": openapi.Schema(type=openapi.TYPE_STRING),
                "otp": openapi.Schema(type=openapi.TYPE_STRING),
            },
        )
    )
    def post(self, request, *args, **kwargs):
        user_id = request.data.get("userId")
        otp = request.data.get("otp", "").strip()

        if not user_id or not otp:
            return Response(
                {"error": "userId and otp are required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            raw = redis_client_for_hop.get(_otp_redis_key(user_id))
        except Exception as e:
            logger.error(f"Redis error retrieving OTP: {e}")
            return Response(
                {"error": "Verification service unavailable"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        if not raw:
            return Response(
                {"error": "Verification code expired or not found"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        stored = json.loads(raw)
        if stored.get("otp") != otp:
            return Response(
                {"error": "Invalid verification code"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        new_email = stored.get("newEmail")
        try:
            keycloak_admin = get_keycloak_admin()
            keycloak_admin.update_user(user_id, {"email": new_email, "emailVerified": True})
        except Exception as e:
            logger.error(f"Keycloak email update failed: {e}")
            # Keycloak returns 409 when the email is already taken by another account
            if getattr(e, "response_code", None) == 409 or "same email" in str(e).lower():
                return Response(
                    {"error": "This email address is already in use by another account."},
                    status=status.HTTP_409_CONFLICT,
                )
            return Response(
                {"error": "Failed to update email"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        try:
            redis_client_for_hop.delete(_otp_redis_key(user_id))
        except Exception:
            pass

        return Response({"message": "Email updated successfully"}, status=status.HTTP_200_OK)

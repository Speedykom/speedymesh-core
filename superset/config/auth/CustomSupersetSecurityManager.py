import time, functools, logging # type: ignore
from flask import Request
from flask_appbuilder.security.sqla.models import (User) # pyright: ignore[reportMissingImports]
from flask import redirect, request, session, g
from flask_login import  logout_user, current_user # type: ignore
from superset.security import SupersetSecurityManager # type: ignore
from superset.extensions import feature_flag_manager # type: ignore
from keycloak import KeycloakOpenID, KeycloakAdmin
import jose # type: ignore
import requests
from typing import Optional
from config.auth.authview import CustomAuthOAuthView
from ..env import *
from config.keycloak_utils import kc_tls_verify 

logger = logging.getLogger(__name__)
timeout = (3.05, 10)

class CustomSupersetSecurityManager(SupersetSecurityManager):
    # Superset 6.1 registers its own auth view by default. SpeedyMesh supplies
    # CustomAuthOAuthView, so opt out to keep one unambiguous set of OAuth
    # login and callback routes.
    register_superset_auth_view = False
    authoauthview = CustomAuthOAuthView
    # a single admin‐client for looking up realm-roles
    kc_admin = KeycloakAdmin(
        server_url=f"{SUPERSET_KEYCLOAK_INTERNAL_URL}/auth",
        username=SUPERSET_KEYCLOAK_ADMIN_USERNAME,
        password=SUPERSET_KEYCLOAK_ADMIN_PASSWORD,
        realm_name=SUPERSET_KEYCLOAK_APP_REALM,
        user_realm_name="master",
        verify=kc_tls_verify(),
    )

    @functools.lru_cache(maxsize=512)
    def get_dp_name(self, dp_id: str) -> str:
        """
        Look up the display name for a given data product ID by querying Keycloak
        """ 
        try:
            headers = {"Content-Type": "application/x-www-form-urlencoded"}
            data = {
                    "grant_type": "client_credentials",
                    "client_id": KEYCLOAK_CLIENT_ID,
                    "client_secret": BACKEND_CLIENT_SECRET,
                }
            logger.debug(
                "Fetching user resources from Keycloak (server_url=%s, client_id=%s, realm_name=%s)",
                SUPERSET_KEYCLOAK_INTERNAL_URL,
                KEYCLOAK_CLIENT_ID,
                SUPERSET_KEYCLOAK_APP_REALM,
            )
            token_resp = requests.post(
                f"{SUPERSET_KEYCLOAK_INTERNAL_URL}/realms/{SUPERSET_KEYCLOAK_APP_REALM}/protocol/openid-connect/token",
                data=data,
                headers =headers,
                timeout=timeout,
                verify=kc_tls_verify(),
            )
            token_resp.raise_for_status()
            token = token_resp.json().get("access_token")
            if not token:
                logger.error("No access_token returned from token endpoint")
                return None
            headers = {"Authorization": f"Bearer {token}"}
            url = f"{SUPERSET_KEYCLOAK_INTERNAL_URL}/realms/{SUPERSET_KEYCLOAK_APP_REALM}/authz/protection/resource_set/{dp_id}"
            logger.debug("Requesting resource_set for dp_id=%s", dp_id)
            resp = requests.get(url,headers=headers, timeout=timeout, verify=kc_tls_verify())
            resp.raise_for_status()
            resource = resp.json()
            logger.debug("get_dp_name dp_id=%s displayName=%s", dp_id, resource.get("displayName"))
            return resource.get("displayName")
        except Exception as e:
            logger.error(f"Error get_dp_name: {str(e)}")
            return None

    def get_oauth_user_info(self, provider, resp):
        """
        Translates the OAuth provider’s data ( resp ) into something Superset understands ( userinfo dict)
        """
        

        if provider in ["keycloak", "keycloak_before_17"]:
            try:
                me = self.appbuilder.sm.oauth_remotes[provider].get(
                    f"{SUPERSET_KEYCLOAK_EXTERNAL_URL}/realms/{SUPERSET_KEYCLOAK_APP_REALM}/protocol/openid-connect/userinfo",
                    timeout=timeout,
                    verify=kc_tls_verify()
                )
                me.raise_for_status()
                data = me.json()

                keycloak_openid = KeycloakOpenID(server_url=SUPERSET_KEYCLOAK_INTERNAL_URL,
                                                 client_id=SUPERSET_KEYCLOAK_CLIENT_ID,
                                                 realm_name=SUPERSET_KEYCLOAK_APP_REALM,
                                                 client_secret_key=SUPERSET_KEYCLOAK_CLIENT_SECRET,
                                                 verify=kc_tls_verify())
                KEYCLOAK_PUBLIC_KEY = "-----BEGIN PUBLIC KEY-----\n" + keycloak_openid.public_key() + "\n-----END PUBLIC KEY-----"
                options = {"verify_signature": True, "verify_aud": False, "verify_exp": True}
                full_data = keycloak_openid.decode_token(
                    resp['access_token'],
                    key=KEYCLOAK_PUBLIC_KEY,
                    options=options,
                )
                # pull realm roles
                all_roles = full_data.get("resource_access", {}).get(SUPERSET_KEYCLOAK_CLIENT_ID, {}).get("roles", []) + full_data.get("realm_access", {}).get("roles", [])

                return {
                    "username": data.get("preferred_username", ""),
                    "first_name": data.get("given_name", ""),
                    "last_name": data.get("family_name", ""),
                    "email": data.get("email", ""),
                    "role_keys": all_roles,
                    "access_token": resp['access_token'],
                }

            except Exception as e:
                logger.error(f"Error getting OAuth user info: {str(e)}")
                return {}
        else:
            return {}

    def oauth_user_info(self, provider, resp):
        return self.get_oauth_user_info(provider, resp)
    
    def request_loader(self, request: Request) -> Optional[User]:
        """Runs for every request to superset and returns the superset User making the request if possible"""
        keycloak_openid = KeycloakOpenID(server_url=SUPERSET_KEYCLOAK_EXTERNAL_URL,
                                client_id=SUPERSET_KEYCLOAK_CLIENT_ID,
                                realm_name=SUPERSET_KEYCLOAK_APP_REALM,
                                client_secret_key=SUPERSET_KEYCLOAK_CLIENT_SECRET,
                                verify=kc_tls_verify())

        access_token = request.headers.get('X-KeycloakToken')
        if access_token:
            try:
                token_info = keycloak_openid.introspect(access_token)
                logger.info("Keycloak Introspect")
                if token_info['active']:
                    user = self.find_user(username=token_info['preferred_username'])
                    if user:
                        logger.info("Keycloak auth success username=%s", user.username)
                        return user
                    else:
                        try:
                            client_roles = (
                                token_info
                                .get("resource_access", {})
                                .get(SUPERSET_KEYCLOAK_CLIENT_ID, {})
                                .get("roles", [])
                            )
                            realm_roles = token_info.get("realm_access", {}).get("roles", [])
                            all_roles   = client_roles + realm_roles
                            userinfo = {
                                "username": token_info.get("preferred_username", ""),
                                "first_name": token_info.get("given_name", ""),
                                "last_name": token_info.get("family_name", ""),
                                "email": token_info.get("email", ""),
                                "role_keys": all_roles,
                            }
                            created_user = self.auth_user_oauth(userinfo)
                            if created_user:
                                logger.info("User created successfully username=%s", created_user.username)
                                new_user = self.find_user(username=token_info['preferred_username'])
                                if new_user:
                                    logger.info("Created new user username=%s", new_user.username)
                                    return new_user
                                else:
                                    logger.error(f"User creation failed, user not found after creation: {token_info['preferred_username']}")
                            else:
                                logger.error("User creation failed username=%s", userinfo.get("username"))
                            return None
                        except Exception as e:
                            logger.error(f"Error creating user: {str(e)}")
                            return None
                else:
                    logger.error("Keycloak Token is invalid")
                    raise ValueError("Keycloak Token is invalid")
            except Exception as e:
                logger.error(f"Error during Keycloak introspection or user lookup: {str(e)}")
                return None

        if feature_flag_manager.is_feature_enabled("EMBEDDED_SUPERSET"):
            return self.get_guest_user_from_request(request)

        # finally, return None if both methods did not login the user
        return None

    @staticmethod
    def before_request():
        """Runs before every request to superset"""
        from superset import security_manager as sm
        g.user = current_user
        api_token = request.headers.get('X-KeycloakToken')
        if api_token:
            # register user if he did his first sign-in via frontend
            try:
                keycloak_openid = KeycloakOpenID(server_url=SUPERSET_KEYCLOAK_EXTERNAL_URL,
                                                 client_id=SUPERSET_KEYCLOAK_CLIENT_ID,
                                                 realm_name=SUPERSET_KEYCLOAK_APP_REALM,
                                                 client_secret_key=SUPERSET_KEYCLOAK_CLIENT_SECRET,
                                                 verify=kc_tls_verify())
                KEYCLOAK_PUBLIC_KEY = "-----BEGIN PUBLIC KEY-----\n" + keycloak_openid.public_key() + "\n-----END PUBLIC KEY-----"
                options = {"verify_signature": True,
                           "verify_aud": False, "verify_exp": True}
                full_data = keycloak_openid.decode_token(api_token, key=KEYCLOAK_PUBLIC_KEY, options=options)

                user = sm.find_user(username=full_data['preferred_username'])
                if not user:
                    try:
                        userinfo = {
                            "username": full_data.get("preferred_username", ""),
                            "first_name": full_data.get("given_name", ""),
                            "last_name": full_data.get("family_name", ""),
                            "email": full_data.get("email", ""),
                            "role_keys": full_data["resource_access"][SUPERSET_KEYCLOAK_CLIENT_ID]["roles"]
                        }
                        logger.info("Creating user in before_request username=%s roles_count=%s", userinfo.get("username"), len(userinfo.get("role_keys", [])))
                        created_user = sm.auth_user_oauth(userinfo)
                        if created_user:
                            logger.info("User created successfully in before_request username=%s", created_user.username)
                            new_user = sm.find_user(username=full_data['preferred_username'])
                            if new_user:
                                logger.info("Created new user in before_request username=%s", new_user.username)
                            else:
                                logger.error(f"User creation failed in before_request, user not found after creation: {full_data['preferred_username']}")
                        else:
                            logger.error(f"User creation failed in before_request: {userinfo}")
                    except Exception as e:
                        logger.error(f"Error creating user in before_request: {str(e)}")
                else:
                    logger.info("User already exists username=%s", user.username)
            except Exception as e:
                logger.error(f"Error in before_request: {str(e)}")
        elif current_user.is_authenticated and not api_token and session.get('oauth', ""):
            access_token, _ = session.get('oauth', "")
            ts = time.time()
            last_check = session.get('last_sso_check', None)
            # Check if user has active session every 10 sec, else logout
            if access_token and (last_check is None or (ts - last_check) > 300):
                try:
                    keycloak_openid = KeycloakOpenID(server_url=SUPERSET_KEYCLOAK_EXTERNAL_URL,
                                                     client_id=SUPERSET_KEYCLOAK_CLIENT_ID,
                                                     realm_name=SUPERSET_KEYCLOAK_APP_REALM,
                                                     client_secret_key=SUPERSET_KEYCLOAK_CLIENT_SECRET,
                                                     verify=kc_tls_verify())
                    KEYCLOAK_PUBLIC_KEY = "-----BEGIN PUBLIC KEY-----\n" + keycloak_openid.public_key() + "\n-----END PUBLIC KEY-----"
                    options = {"verify_signature": True,
                               "verify_aud": False, "verify_exp": True}
                    full_data = keycloak_openid.decode_token(access_token, key=KEYCLOAK_PUBLIC_KEY, options=options)

                    keycloak_admin = KeycloakAdmin(
                            server_url=SUPERSET_KEYCLOAK_EXTERNAL_URL + "/auth",
                            username=SUPERSET_KEYCLOAK_ADMIN_USERNAME,
                            password=SUPERSET_KEYCLOAK_ADMIN_PASSWORD,
                            realm_name=SUPERSET_KEYCLOAK_APP_REALM,
                            user_realm_name="master",
                            verify=kc_tls_verify())
                    sessions = keycloak_admin.get_sessions(user_id=full_data["sub"])

                    if (len(sessions) > 0):
                        session["last_sso_check"] = ts
                    else:
                        logout_user()
                        return redirect("/")
                except jose.exceptions.ExpiredSignatureError:
                    session.clear()
                    redirect("/login")
                except Exception as e:
                    logger.error(f"Error during token refresh: {str(e)}")
                    session.clear()
                    return redirect("/login")

    # The default implementation will simply look for the numeric user ID in `sub`. Override in
    # order to implement a slightly more complex user account lookup logic
    def load_user_jwt(self, _jwt_header, jwt_data):
        try:
            logger.debug("Loading user from JWT: sub=%s, preferred_username=%s",jwt_data.get("sub"), jwt_data.get("preferred_username"))

            superset_user_name = None
            for claim in ["sub", "preferred_username"]:
                remote = jwt_data[claim]
                if remote in SPEEDYMESH_JWT_USER_MAPPING:
                    superset_user_name = SPEEDYMESH_JWT_USER_MAPPING[remote]
                    break
            if superset_user_name is None:
                superset_user_name = jwt_data["preferred_username"]
            user = self.find_user(username=superset_user_name)
            if user:
                g.user = user
                return user
            else:
                client_roles = (
                    jwt_data
                    .get("resource_access", {})
                    .get(SUPERSET_KEYCLOAK_CLIENT_ID, {})
                    .get("roles", [])
                )
                realm_roles = jwt_data.get("realm_access", {}).get("roles", [])
                userinfo = {
                    "username": jwt_data["preferred_username"],
                    "first_name": jwt_data.get("given_name", ""),
                    "last_name": jwt_data.get("family_name", ""),
                    "email": jwt_data.get("email", ""),
                    "role_keys": client_roles + realm_roles,
                }
                logger.info("Creating new user from JWT: username=%s", userinfo.get("username"))
                created_user = self.auth_user_oauth(userinfo)
                if created_user:
                    g.user = created_user
                    return created_user
                else:
                    logger.error("User creation failed username=%s", userinfo.get("username"))
                    return None
        except Exception as e:
            logger.error(f"Error loading user from JWT: {str(e)}")
            return None
        
    def auth_user_oauth(self, userinfo):
        """
        Uses the userinfo dict from get_oauth_user_info to find or create a Superset User
        and syncs data-product *consumer* roles from UMA permissions.
        """
        user = super().auth_user_oauth(userinfo)
        if user is None:
            logger.warning(
                "auth_user_oauth: parent returned None (userinfo keys=%s)",
                list(userinfo.keys()),
            )
            return None
        logger.debug("User roles before UMA sync: %s", [r.name for r in user.roles])

        access_token = userinfo.get("access_token")
        if not access_token:
            logger.warning("auth_user_oauth called without access_token; skipping UMA role sync")
            return user

        try:
            resources = CustomSupersetSecurityManager.get_user_resources(access_token)
            logger.debug("UMA resources for %s: %s", user.username, resources)

            # 1) Drop any existing *_consumer roles to avoid stale permissions
            for role in list(user.roles):
                if role.name.endswith("_consumer"):
                    user.roles.remove(role)

            required_scope = "consume"

            # 2) For each resource, only create a _consumer role if 'consume' is in keycloak scopes
            for res in resources:
                scopes = res.get("scopes") or []
                if required_scope not in scopes:
                    logger.debug(
                        "Skipping resource %s (name=%s); scopes=%s do not contain '%s'",
                        res.get("resource_id"),
                        res.get("resource_name"),
                        scopes,
                        required_scope,
                    )
                    continue

                dp_id = res["resource_id"]
                dp_name = self.get_dp_name(dp_id)
                if not dp_name:
                    logger.warning(
                        "UMA resource %s has no displayName in Keycloak; skipping", dp_id
                    )
                    continue

                rolename = f"{dp_name}_consumer"
                role = self.find_role(rolename) or self.add_role(rolename)
                if role not in user.roles:
                    user.roles.append(role)
                    logger.debug("Assigned role %s to user %s", rolename, user.username)

            logger.info("User roles after UMA sync: %s", [r.name for r in user.roles])
            self.update_user(user)

        except Exception as e:
            logger.error("Error during UMA role sync: %s", e)

        return user

    @staticmethod
    def get_user_resources(access_token: str) -> list[dict]:
        """
        Given a user's access token, fetch all Keycloak resources the user has access to
        using the UMA Entitlement API (RPT).
        """
        logger.debug(
            "Fetching user resources from Keycloak (manual POST) "
            "server_url=%s, client_id=%s, realm_name=%s",
            SUPERSET_KEYCLOAK_INTERNAL_URL,
            KEYCLOAK_CLIENT_ID,
            SUPERSET_KEYCLOAK_APP_REALM,
        )
        try:
            keycloak_openid = KeycloakOpenID(
                server_url=SUPERSET_KEYCLOAK_INTERNAL_URL,
                client_id=KEYCLOAK_CLIENT_ID,
                realm_name=SUPERSET_KEYCLOAK_APP_REALM,
                client_secret_key=BACKEND_CLIENT_SECRET,
                verify=kc_tls_verify(),
            )

            token_url = f"{SUPERSET_KEYCLOAK_INTERNAL_URL}/realms/{SUPERSET_KEYCLOAK_APP_REALM}/protocol/openid-connect/token"

            payload = {
                "grant_type": "urn:ietf:params:oauth:grant-type:uma-ticket",
                "audience": KEYCLOAK_CLIENT_ID,
                "response_mode": "permissions",
                "claim_token": access_token,
            }

            headers = {"Content-Type": "application/x-www-form-urlencoded"}

            resp = requests.post(
                token_url,
                data=payload,
                headers=headers,
                auth=(KEYCLOAK_CLIENT_ID, BACKEND_CLIENT_SECRET),
                timeout=timeout,
                verify=kc_tls_verify()
            )
            
            if resp.status_code != 200:
                logger.error("Failed to get RPT status=%s", resp.status_code)
                return []

            rpt_token = resp.json()
            if not rpt_token:
                logger.warning("No RPT returned")
                return []

            resources = []
            for perm in rpt_token:
                resources.append({
                    "resource_id": perm.get("rsid"),
                    "resource_name": perm.get("rsname"),
                    "scopes": perm.get("scopes", []),
                })

            return resources

        except Exception as e:
            logger.error(f"Failed to fetch user resources: {e}")
            return []

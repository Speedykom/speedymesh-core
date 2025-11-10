import re, html, time, jwt, functools, logging # type: ignore
from flask import Request
from flask_appbuilder.security.sqla.models import (User) # pyright: ignore[reportMissingImports]
from flask import flash, redirect, request, session, g
from flask_login import  logout_user, current_user # type: ignore
from werkzeug.wrappers import Response as WerkzeugResponse
from config.keycloak_utils import fetch_keycloak_admin_internal,fetch_keycloak_openid_external
from superset.security import SupersetSecurityManager # type: ignore
from superset.extensions import feature_flag_manager # type: ignore
from keycloak import KeycloakOpenID, KeycloakAdmin
import logging
import jose # type: ignore
import requests
from typing import Optional

from config.auth.authview import CustomAuthOAuthView
from ..env import *

logger = logging.getLogger(__name__)
logger.setLevel(logging.DEBUG)

class CustomSupersetSecurityManager(SupersetSecurityManager):
    authoauthview = CustomAuthOAuthView
    # a single admin‐client for looking up realm-roles
    kc_admin = KeycloakAdmin(
        server_url=f"{SUPERSET_KEYCLOAK_INTERNAL_URL}/auth",
        username=SUPERSET_KEYCLOAK_ADMIN_USERNAME,
        password=SUPERSET_KEYCLOAK_ADMIN_PASSWORD,
        realm_name=SUPERSET_KEYCLOAK_APP_REALM,
        user_realm_name="master",
        verify=False,
    )

    @functools.lru_cache(maxsize=512)
    def get_dp_name(self, dp_id: str) -> str:
        """
        Look up the <dp_id>_owner realm-role in Keycloak and parse its
        description ("…: {DataProductName}") to return the human name.
        Fallback to dp_id on any failure.
        """
        try:
            role = self.kc_admin.get_realm_role(f"{dp_id}_owner")
            desc = role.get("description", "")
            if ":" in desc:
                # everything after the last colon is the friendly name
                return desc.rsplit(":", 1)[1].strip()
        except Exception:
            pass
        return dp_id

    def get_oauth_user_info(self, provider, resp):
        """
        Translates the OAuth provider’s data ( resp ) into something Superset understands ( userinfo dict)
        """

        logger.info(f" get_oauth_user_info : {resp}")

        resources = CustomSupersetSecurityManager.get_user_resources(resp['access_token'])
        logger.info(f" get_oauth_user_info.resources : {resources}")
        if provider in ["keycloak", "keycloak_before_17"]:
            try:
                me = self.appbuilder.sm.oauth_remotes[provider].get(
                    f"{SUPERSET_KEYCLOAK_EXTERNAL_URL}/realms/{SUPERSET_KEYCLOAK_APP_REALM}/protocol/openid-connect/userinfo",
                    verify=False
                )
                me.raise_for_status()
                data = me.json()

                keycloak_openid = KeycloakOpenID(server_url=SUPERSET_KEYCLOAK_INTERNAL_URL,
                                                 client_id=SUPERSET_KEYCLOAK_CLIENT_ID,
                                                 realm_name=SUPERSET_KEYCLOAK_APP_REALM,
                                                 client_secret_key=SUPERSET_KEYCLOAK_CLIENT_SECRET)
                KEYCLOAK_PUBLIC_KEY = "-----BEGIN PUBLIC KEY-----\n" + keycloak_openid.public_key() + "\n-----END PUBLIC KEY-----"
                options = {"verify_signature": True, "verify_aud": False, "verify_exp": True}
                full_data = keycloak_openid.decode_token(
                    resp['access_token'],
                    key=KEYCLOAK_PUBLIC_KEY,
                    options=options,
                )
                # pull raw <dp_id>_suffix roles from both client & realm
                raw = (
                    full_data.get("resource_access", {})
                              .get(SUPERSET_KEYCLOAK_CLIENT_ID, {})
                              .get("roles", [])
                    + full_data.get("realm_access", {}).get("roles", [])
                )
                # remap <dp_id>_suffix → <dp_name>_suffix
                all_roles = []
                for r in raw:
                    m = re.match(r"^([A-Za-z0-9_-]+)_(consumer|owner|editor)$", r)
                    if m:
                        dp_id, suffix = m.groups()
                        dp_name = self.get_dp_name(dp_id)
                        all_roles.append(f"{dp_name}_{suffix}")
                    else:
                        all_roles.append(r)

                return {
                    "username": data.get("preferred_username", ""),
                    "first_name": data.get("given_name", ""),
                    "last_name": data.get("family_name", ""),
                    "email": data.get("email", ""),
                    "role_keys": all_roles,
                }

            except Exception as e:
                logger.error(f"Error getting OAuth user info: {str(e)}")
                return {}
        else:
            return {}

    def request_loader(self, request: Request) -> Optional[User]:
        """Runs for every request to superset and returns the superset User making the request if possible"""
        logger.info(f" request_loader : {request.headers}")
        keycloak_openid = KeycloakOpenID(server_url=SUPERSET_KEYCLOAK_EXTERNAL_URL,
                                client_id=SUPERSET_KEYCLOAK_CLIENT_ID,
                                realm_name=SUPERSET_KEYCLOAK_APP_REALM,
                                client_secret_key=SUPERSET_KEYCLOAK_CLIENT_SECRET,
                                verify=False)

        access_token = request.headers.get('X-KeycloakToken')
        if access_token:
            try:
                token_info = keycloak_openid.introspect(access_token)
                logger.info("Keycloak Introspect")
                if token_info['active']:
                    user = self.find_user(username=token_info['preferred_username'])
                    if user:
                        logger.info("Keycloak auth success {}".format(vars(user)))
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
                            logger.info(f"Creating user with info: {userinfo}")
                            created_user = self.auth_user_oauth(userinfo)
                            if created_user:
                                logger.info(f"User created successfully: {vars(created_user)}")
                                new_user = self.find_user(username=token_info['preferred_username'])
                                if new_user:
                                    logger.info("Created new user: {}".format(vars(new_user)))
                                    return new_user
                                else:
                                    logger.error(f"User creation failed, user not found after creation: {token_info['preferred_username']}")
                            else:
                                logger.error(f"User creation failed: {userinfo}")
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
        logger.info(f" before_request : {request.headers}")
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
                                                 verify=False)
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
                        logger.info(f"Creating user in before_request with info: {userinfo}")
                        created_user = sm.auth_user_oauth(userinfo)
                        if created_user:
                            logger.info(f"User created successfully in before_request: {vars(created_user)}")
                            new_user = sm.find_user(username=full_data['preferred_username'])
                            if new_user:
                                logger.info("Created new user in before_request: {}".format(vars(new_user)))
                            else:
                                logger.error(f"User creation failed in before_request, user not found after creation: {full_data['preferred_username']}")
                        else:
                            logger.error(f"User creation failed in before_request: {userinfo}")
                    except Exception as e:
                        logger.error(f"Error creating user in before_request: {str(e)}")
                else:
                    logger.info(f"User already exists: {user.username}")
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
                                                     verify=False)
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
                            verify=False)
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
            logger.info(f"Loading user from JWT data: {jwt_data}")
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
                logger.info(f"Successfully loaded user from JWT: {vars(user)}")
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
                logger.info(f"Creating new user from JWT data: {userinfo}")
                created_user = self.auth_user_oauth(userinfo)
                if created_user:
                    logger.info(f"User created successfully: {vars(created_user)}")
                    g.user = created_user
                    return created_user
                else:
                    logger.error(f"User creation failed: {userinfo}")
                    return None
        except Exception as e:
            logger.error(f"Error loading user from JWT: {str(e)}")
            return None
        
    def auth_user_oauth(self, userinfo):
        """
        uses the userinfo dict from get_oauth_user_info to find or create a superset User
        """
        logger.info(f" auth_user_oauth : {userinfo}")
        user = super().auth_user_oauth(userinfo)

        # 1) build a list of only those dp_id_(consumer|owner|editor) roles
        mapped = []
        for r in userinfo.get("role_keys", []):
            m = re.match(r"^([A-Za-z0-9_-]+)_(consumer|owner|editor)$", r)
            if m:
                dp_id, suffix = m.groups()
                dp_name = self.get_dp_name(dp_id)
                mapped.append(f"{dp_name}_{suffix}")

        # 2) purge any stale dp_* roles
        for role in list(user.roles):
            if re.match(r".*_(consumer|owner|editor)$", role.name):
                user.roles.remove(role)

        # 3) only add the freshly mapped ones
        for name in mapped:
            sup_role = self.find_role(name) or self.add_role(name)
            if sup_role not in user.roles:
                user.roles.append(sup_role)

        self.update_user(user)
        return user

    def _sync_roles(self, user: User, role_keys: list[str]) -> None:
        """On background sync, do exactly the same: only consumer|owner|editor, remapped."""
        logger.info(f" _sync_roles : {user.username} with roles {role_keys}")

        # 1) drop any existing consumer|owner|editor roles
        for role in list(user.roles):
            if re.match(r".*_(consumer|owner|editor)$", role.name):
                user.roles.remove(role)

        # 2) remap only those in role_keys
        remapped = []
        for key in role_keys:
            m = re.match(r"^([A-Za-z0-9_-]+)_(consumer|owner|editor)$", key)
            if m:
                dp_id, suffix = m.groups()
                dp_name = self.get_dp_name(dp_id)
                remapped.append(f"{dp_name}_{suffix}")

        # 3) add them back
        for name in remapped:
            sup_role = self.find_role(name) or self.add_role(name)
            if sup_role not in user.roles:
                user.roles.append(sup_role)

        # 4) persist
        self.update_user(user)
    @staticmethod
    def get_user_resources(access_token: str) -> list[dict]:
        """
        Given a user's access token, fetch all Keycloak resources the user has access to
        using the UMA Entitlement API (RPT).
        """
        logger.debug(
            f"Fetching user resources from Keycloak (manual POST) "
            f"{{server_url={SUPERSET_KEYCLOAK_INTERNAL_URL}, client_id={KEYCLOAK_CLIENT_ID}, "
            f"realm_name={SUPERSET_KEYCLOAK_APP_REALM}, client_secret_key={BACKEND_CLIENT_SECRET}}}"
        )
        try:
            keycloak_openid = KeycloakOpenID(
                server_url=SUPERSET_KEYCLOAK_INTERNAL_URL,
                client_id=KEYCLOAK_CLIENT_ID,
                realm_name=SUPERSET_KEYCLOAK_APP_REALM,
                client_secret_key=BACKEND_CLIENT_SECRET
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
                verify=False
            )

            if resp.status_code != 200:
                logger.error(f"Failed to get RPT: {resp.status_code} {resp.text}")
                return []

            logger.debug(f"response json: {resp.json()}")
            rpt_token = resp.json().get("rpt")
            if not rpt_token:
                logger.warning("No RPT returned")
                return []

            # Decode RPT
            public_key = "-----BEGIN PUBLIC KEY-----\n" + keycloak_openid.public_key() + "\n-----END PUBLIC KEY-----"
            decoded = keycloak_openid.decode_token(
                rpt_token,
                key=public_key,
                options={"verify_signature": True, "verify_aud": False, "verify_exp": True}
            )

            logger.debug(f"Decoded: {decoded}")
            resources = []
            for perm in decoded.get("permissions", []):
                resources.append({
                    "resource_id": perm.get("rsid"),
                    "resource_name": perm.get("rsname"),
                    "scopes": perm.get("scopes", []),
                })

            return resources

        except Exception as e:
            logger.error(f"Failed to fetch user resources: {e}")
            return []

import os
import re
import json
from flask_appbuilder.security.manager import AUTH_OAUTH
from superset.security import SupersetSecurityManager
from flask_appbuilder.security.sqla.models import (
    User
)
import jose
from flask import Request
from flask_appbuilder.views import expose
from werkzeug.wrappers import Response as WerkzeugResponse
from flask import flash, redirect, request, session, g
from flask_appbuilder._compat import as_unicode
from flask_caching.backends.rediscache import RedisCache
from flask_login import login_user, logout_user, current_user
from flask_appbuilder.utils.base import get_safe_redirect
from flask_appbuilder.security.views import AuthOAuthView
import html
import time
import jwt
from typing import Optional
import logging
from keycloak import KeycloakOpenID, KeycloakAdmin
from superset.superset_typing import CacheConfig
from superset.extensions import feature_flag_manager
import functools

log = logging.getLogger(__name__)
DEBUG = True
log.setLevel(logging.DEBUG)

# Superset Oauth2 Docs : https://superset.apache.org/docs/installation/configuring-superset/#custom-oauth2-configuration
# https://flask-appbuilder.readthedocs.io/en/latest/security.html#authentication-oauth

SUPERSET_KEYCLOAK_APP_REALM = os.getenv('SUPERSET_KEYCLOAK_APP_REALM', 'speedymesh')
SUPERSET_KEYCLOAK_CLIENT_ID=os.getenv('SUPERSET_KEYCLOAK_CLIENT_ID')
SUPERSET_KEYCLOAK_CLIENT_SECRET=os.getenv('SUPERSET_KEYCLOAK_CLIENT_SECRET')
SUPERSET_KEYCLOAK_EXTERNAL_URL = os.getenv('SUPERSET_KEYCLOAK_EXTERNAL_URL')
SUPERSET_KEYCLOAK_INTERNAL_URL=os.getenv('SUPERSET_KEYCLOAK_INTERNAL_URL')
SUPERSET_KEYCLOAK_ADMIN_USERNAME=os.getenv('SUPERSET_KEYCLOAK_ADMIN_USERNAME')
SUPERSET_KEYCLOAK_ADMIN_PASSWORD=os.getenv('SUPERSET_KEYCLOAK_ADMIN_PASSWORD')
SUPERSET_DATABASE_URI=os.getenv('SUPERSET_DATABASE_URI')
SECRET_KEY = os.getenv('SUPERSET_SECRET_KEY')
SUPERSET_PUBLIC_URL    = os.getenv("SUPERSET_PUBLIC_URL")
KEYCLOAK_REST_SECRET  = os.getenv("KEYCLOAK_REST_SECRET")

# Set the authentication type to OAuth
AUTH_TYPE = AUTH_OAUTH
OAUTH_PROVIDERS = [
    {
        "name": "keycloak",
        "icon": "fa-key",
        "token_key": "access_token",
        "remote_app": {
            "client_id": SUPERSET_KEYCLOAK_CLIENT_ID,
            "client_secret": SUPERSET_KEYCLOAK_CLIENT_SECRET,
            "api_base_url": f"{SUPERSET_KEYCLOAK_INTERNAL_URL}/realms/{SUPERSET_KEYCLOAK_APP_REALM}/protocol/openid-connect",
            "client_kwargs": {
                "scope": "openid email profile offline_access roles"
            },
            "access_token_url": f"{SUPERSET_KEYCLOAK_INTERNAL_URL}/realms/{SUPERSET_KEYCLOAK_APP_REALM}/protocol/openid-connect/token",
            "authorize_url": f"{SUPERSET_KEYCLOAK_EXTERNAL_URL}/realms/{SUPERSET_KEYCLOAK_APP_REALM}/protocol/openid-connect/auth",
            "server_metadata_url": f"{SUPERSET_KEYCLOAK_INTERNAL_URL}/realms/{SUPERSET_KEYCLOAK_APP_REALM}/.well-known/openid-configuration"
        },
    }
]

# JWTs are decyphered by `JWTManager` from `flask-jwt-extended`. That library fetches its
# configuration from Flask's `current_app.config`. Short of subclassing the `Config` class and
# convincing Superset of using that subclass there does not appear to be a way to have a dynamic
# property in the config for the `JWT_PUBLIC_KEY`. Therefore, we read the key from Keycloak once
# here, even though that strips us of the ability to replace the public key at runtime.
JWT_ALGORITHM="RS256"
keycloak_openid = KeycloakOpenID(server_url=SUPERSET_KEYCLOAK_INTERNAL_URL,
                                client_id=SUPERSET_KEYCLOAK_CLIENT_ID,
                                realm_name=SUPERSET_KEYCLOAK_APP_REALM,
                                client_secret_key=SUPERSET_KEYCLOAK_CLIENT_SECRET)
# Decode token to get the roles
JWT_PUBLIC_KEY = "-----BEGIN PUBLIC KEY-----\n" + keycloak_openid.public_key() + "\n-----END PUBLIC KEY-----"

# Will allow user self registration, allowing to create Flask users from Authorized User
AUTH_USER_REGISTRATION = True
TALISMAN_ENABLED = False
AUTH_ROLES_SYNC_AT_LOGIN = True
AUTH_ROLES_MAPPING = {
    "superset_admin": ["Admin"],
    "superset_public": ["Public"],
    "superset_alpha": ["Alpha"],
    "superset_gamma": ["Gamma"],
    "superset_granter": ["granter"],
    "superset_sql_lab": ["sql_lab"],#
}
# The default user self registration role
AUTH_USER_REGISTRATION_ROLE = os.getenv('AUTH_USER_REGISTRATION_ROLE','Public')

# Mapping of Keycloak user names or ids to superset user names. This is used in JWT-based
# authentication. Taken from env, where `SUPERSET_JWT_USER_MAPPING` is a semicolon(;) separated list
# of colon (:) separated pairs of JWT `sub` or `preferred_username` values to superset usernames,
# e.g.: `jwt_user:superset_user;foo:bar;another:user`
SPEEDYMESH_JWT_USER_MAPPING = dict(
    (jwt, ass) for jwt, ass in
        map(
            lambda pair: pair.split(':'),
            filter(
                lambda str: str != '',
                os.getenv('SUPERSET_JWT_USER_MAPPING', '').split(';')
            )
        )
)

logger = logging.getLogger(__name__)

class CustomAuthOAuthView(AuthOAuthView):
    @expose("/oauth-authorized/<provider>")
    def oauth_authorized(self, provider: str) -> WerkzeugResponse:
        log.debug("Authorized init")
        if provider not in self.appbuilder.sm.oauth_remotes:
            flash("Provider not supported.", "warning")
            log.warning("OAuth authorized got an unknown provider %s", provider)
            return redirect(self.appbuilder.get_url_for_login)
        try:
            resp = self.appbuilder.sm.oauth_remotes[provider].authorize_access_token(claims_options={
                    'iss': {
                        'essential': True,
                        'values': [
                            f"{SUPERSET_KEYCLOAK_INTERNAL_URL}/realms/{SUPERSET_KEYCLOAK_APP_REALM}",
                            f"{SUPERSET_KEYCLOAK_EXTERNAL_URL}/realms/{SUPERSET_KEYCLOAK_APP_REALM}"
                        ]
                    }
                })
            log.debug("Access token (JWT): %s", resp.get("access_token"))
        except Exception as e:
            log.error("Error authorizing OAuth access token: {0}".format(e))
            flash("The request to sign in was denied.", "error")
            return redirect(self.appbuilder.get_url_for_login)
        if resp is None:
            flash("You denied the request to sign in.", "warning")
            return redirect(self.appbuilder.get_url_for_login)
        try:
            self.appbuilder.sm.set_oauth_session(provider, resp)
            userinfo = self.appbuilder.sm.oauth_user_info(provider, resp)
        except Exception as e:
            log.error("Error returning OAuth user info: {0}".format(e))
            user = None
        else:
            if provider in self.appbuilder.sm.oauth_whitelists:
                whitelist = self.appbuilder.sm.oauth_whitelists[provider]
                allow = False
                for email in whitelist:
                    if "email" in userinfo and re.search(email, userinfo["email"]):
                        allow = True
                        break
                if not allow:
                    flash("You are not authorized.", "warning")
                    return redirect(self.appbuilder.get_url_for_login)
            else:
                log.debug("No whitelist for OAuth provider")
            user = self.appbuilder.sm.auth_user_oauth(userinfo)

        if user is None:
            flash(as_unicode(self.invalid_login_message), "warning")
            return redirect(self.appbuilder.get_url_for_login)
        else:
            try:
                state = jwt.decode(
                    request.args["state"], session["oauth_state"], algorithms=["HS256", "RS256"]
                )
            except (jwt.InvalidTokenError, KeyError):
                flash(as_unicode("Invalid state signature"), "warning")
                return redirect(self.appbuilder.get_url_for_login)

            # Update email on login
            if (user.email != userinfo["email"]):
                user.email = userinfo["email"]
                self.appbuilder.sm.update_user(user)

            login_user(user)
            next_url = self.appbuilder.get_url_for_index
            # Check if there is a next url on state
            if "next" in state and len(state["next"]) > 0:
                # Need to run it through html.unescape because Flask will encode `&` in query params as `&amp;`
                next_url = get_safe_redirect(html.unescape(state["next"][0]))
            return redirect(next_url)
        
    @expose("/oauth/keycloak-events", methods=["POST"])
    def keycloak_events(self):
        payload = request.get_json(force=True)
        log.debug("Received Keycloak event payload: %s", payload)

        kc_admin = KeycloakAdmin(
            server_url=f"{SUPERSET_KEYCLOAK_INTERNAL_URL}/auth",
            username=SUPERSET_KEYCLOAK_ADMIN_USERNAME,
            password=SUPERSET_KEYCLOAK_ADMIN_PASSWORD,
            realm_name=SUPERSET_KEYCLOAK_APP_REALM,
            user_realm_name="master",
            verify=False,
        )

        # 1) figure out who we need to sync
        usernames: list[str] = []
        composite_children: list[str] = []
        # grab whatever roles Keycloak just mapped (user or group)
        rep = payload.get("adminEvent", {}).get("representation") or []
        new_roles: list[str] = [r["name"] for r in rep if isinstance(r, dict) and "name" in r]

        if "adminEvent" in payload:
            admin = payload["adminEvent"]
            rtype = admin.get("resourceType")
            path = admin.get("resourcePath", "")
            op = admin.get("operationType")

            log.debug("Processing admin event - Type: %s, Path: %s, Operation: %s", rtype, path, op)

            if payload.get("type") == "composite_role_change":
                role_name = payload.get("role") or payload.get("adminEvent", {}).get("role")
                if role_name == "public_dataproducts":
                    log.info("public_dataproducts composites changed → syncing ALL users")
                    # pull *all* users
                    all_users = kc_admin.get_users({})
                    usernames = [u["username"] for u in all_users if u.get("username")]

                    # **use the event representation** to get exactly the new child roles
                    rep = payload["adminEvent"].get("representation", []) or []
                    composite_children = [r["name"] for r in rep if "name" in r]
                    log.debug("New public_dataproducts composites from event: %s", composite_children)
                    
                else:
                    log.debug(f"Ignoring composite role change for role: {role_name}")
                    return "", 204
                
            # Enhanced group role mapping detection
            elif ("groups/" in path and "/role-mappings/" in path) or (rtype == "GROUP" and "role-mappings" in path):
                group_id = self._extract_group_id_from_path(path)
                if group_id:
                    try:
                        members = kc_admin.get_group_members(group_id)
                        usernames = [m["username"] for m in members]
                        log.debug("Group role mapping change - syncing %d members of group %s", len(usernames), group_id)
                        
                        # Also get members from subgroups
                        subgroups = kc_admin.get_group_children(group_id)
                        for subgroup in subgroups:
                            sub_members = kc_admin.get_group_members(subgroup['id'])
                            usernames.extend([m["username"] for m in sub_members])
                            
                    except Exception as e:
                        log.error("Failed to get group members for group %s: %s", group_id, e)

            # Enhanced group membership detection
            elif (rtype == "GROUP" and "/members" in path) or (rtype == "GROUP_MEMBERSHIP"):
                group_id = self._extract_group_id_from_path(path)
                user_id = self._extract_user_id_from_path(path)
                
                if group_id:
                    try:
                        # Sync all group members when membership changes
                        members = kc_admin.get_group_members(group_id)
                        usernames = [m["username"] for m in members]
                        log.debug("Group membership change - syncing %d members of group %s", len(usernames), group_id)
                    except Exception as e:
                        log.error("Failed to get group members for membership change: %s", e)
                
                # Also sync the specific user if we can identify them
                if user_id:
                    try:
                        user = kc_admin.get_user(user_id)
                        if user and user.get("username") not in usernames:
                            usernames.append(user["username"])
                    except Exception as e:
                        log.error("Failed to get user for membership change: %s", e)

            else:
                # capture new‐role names so we can wait for composites
                if admin.get("representation"):
                    new_roles = [r["name"] for r in admin["representation"] if isinstance(r, dict) and "name" in r]
                elif rtype in ("REALM_ROLE_MAPPING", "CLIENT_ROLE_MAPPING") and op == "CREATE":
                    role_name = path.rsplit("/", 1)[-1] if "/" in path else path
                    new_roles = [role_name]
                    log.debug("Detected new role creation: %s", role_name)

                # user‐specific mapping change
                if path.startswith("users/"):
                    user_id = path.split("/")[1]
                    try:
                        u = kc_admin.get_user(user_id)
                        usernames = [u["username"]]
                        log.debug("User-specific role change for: %s", u["username"])
                    except Exception as e:
                        log.error("Failed to get user for role change: %s", e)
                        
                # any other group path, fall back to all members
                elif path.startswith("groups/"):
                    group_id = path.split("/")[1]
                    try:
                        members = kc_admin.get_group_members(group_id)
                        usernames = [m["username"] for m in members]
                        log.debug("General group change - syncing %d members", len(usernames))
                    except Exception as e:
                        log.error("Failed to get group members for general change: %s", e)
                else:
                    # not a user or group mapping we care about
                    log.debug("Ignoring event - not a user/group role mapping")
                    return "", 204

        elif "username" in payload:
            usernames = [payload["username"]]
            log.debug("Direct user sync request for: %s", payload["username"])
        else:
            log.error("Invalid payload: %s", payload)
            return "invalid event payload", 400

        if not usernames:
            log.debug("No users to sync")
            return "", 204

        # 2) look up our Superset client in KC
        try:
            client_id = kc_admin.get_client_id(SUPERSET_KEYCLOAK_CLIENT_ID)
        except Exception as e:
            log.error("Failed to get Superset client ID: %s", e)
            return "client error", 500

        log.debug("Syncing roles for users: %s", usernames)
        successfully_synced = 0
        
        for username in usernames:
            try:
                kc_user_id = kc_admin.get_user_id(username)
            except Exception:
                log.error("Could not find user ID for %s", username)
                continue

            # 3) if we just created a role, wait for its composite‐grant to land
            if new_roles:
                for role in new_roles:
                    max_wait_attempts = 10  # Increased wait time
                    for attempt in range(1, max_wait_attempts + 1):
                        try:
                            dr = kc_admin.get_realm_roles_of_user(kc_user_id)
                            dc = kc_admin.get_composite_realm_roles_of_user(kc_user_id)
                            cr = kc_admin.get_client_roles_of_user(kc_user_id, client_id)
                            cc = kc_admin.get_composite_client_roles_of_user(kc_user_id, client_id)
                            names = {r["name"] for r in dr + dc + cr + cc}
                            if role in names:
                                log.debug("Role %s found for user %s after %d attempts", role, username, attempt)
                                break
                            log.debug("Attempt %d/%d waiting for role %s for user %s", attempt, max_wait_attempts, role, username)
                            time.sleep(2)  # Increased sleep time
                        except Exception as e:
                            log.error("Error checking roles during wait for user %s: %s", username, e)
                            break

            try:
                # 4) pull *all* direct+composite grants on the user
                realm_direct    = kc_admin.get_realm_roles_of_user(kc_user_id)
                realm_composite = kc_admin.get_composite_realm_roles_of_user(kc_user_id)
                client_direct   = kc_admin.get_client_roles_of_user(kc_user_id, client_id)
                client_composite= kc_admin.get_composite_client_roles_of_user(kc_user_id, client_id)

                all_names = {
                    r["name"]
                    for r in realm_direct + realm_composite
                           + client_direct + client_composite
                }

                # 5) force-add the brand-new roles from the ‘representation’
                for role in new_roles:
                    all_names.add(role)
                for comp in composite_children:
                    all_names.add(comp)
                # 6) *also* pick up any roles assigned to any group the user is in
                user_groups = kc_admin.get_user_groups(kc_user_id)
                for grp in user_groups:
                    grp_id = grp["id"]
                    try:
                        # Get realm roles for the group
                        group_realm_roles = kc_admin.get_group_realm_roles(grp_id)
                        for r in group_realm_roles:
                            all_names.add(r["name"])
                        
                        # Get client roles for the group
                        group_client_roles = kc_admin.get_group_client_roles(grp_id, client_id)
                        for c in group_client_roles:
                            all_names.add(c["name"])
                            
                        # Also get composite roles
                        try:
                            composite_realm = kc_admin.get_composite_group_realm_roles(grp_id)
                            for r in composite_realm:
                                all_names.add(r["name"])
                        except:
                            pass
                            
                    except Exception as e:
                        log.error("Error getting group roles for group %s: %s", grp_id, e)
                
                # Always check for public_dataproducts composite, not just when it's in all_names
                # This ensures we catch composite roles even if the user doesn't have direct assignment
                try:
                    user_has_public_dp = False
                    
                    # Check if user has public_dataproducts through any means (direct, group, composite)
                    for grp in user_groups:
                        grp_id = grp["id"]
                        try:
                            group_realm_roles = kc_admin.get_group_realm_roles(grp_id)
                            if any(r["name"] == "public_dataproducts" for r in group_realm_roles):
                                user_has_public_dp = True
                                break
                        except:
                            pass
                    
                    # Also check direct assignment
                    if "public_dataproducts" in all_names:
                        user_has_public_dp = True
                    
                    if user_has_public_dp:
                        try:
                            composites = kc_admin.get_realm_role_composites("public_dataproducts")
                        except AttributeError:
                            path = (
                                f"admin/realms/{SUPERSET_KEYCLOAK_APP_REALM}"
                                f"/roles/public_dataproducts/composites"
                            )
                            try:
                                result = kc_admin.raw_get(path)
                                if hasattr(result, "json"):
                                    composites = result.json()
                                else:
                                    composites = result
                            except Exception as e:
                                log.error("Failed raw_get fallback for public_dataproducts: %s", e)
                                composites = []

                        for comp in composites:
                            all_names.add(comp["name"])
                        log.debug("Expanded public_dataproducts for %s → %s", username, [c["name"] for c in composites])
                        
                except Exception as e:
                    log.error("Error expanding public_dataproducts composite for %s: %s", username, e)



                log.debug("Final Keycloak roles for %s: %s", username, all_names)

                # 7) push that into Superset
                user = self.appbuilder.sm.find_user(username=username)
                if not user:
                    log.error("Superset user not found: %s", username)
                    continue

                self.appbuilder.sm._sync_roles(user, list(all_names))
                successfully_synced += 1
                log.debug(
                    "Reconciled Superset roles for %s → %s",
                    username,
                    [r.name for r in user.roles],
                )
                
            except Exception as e:
                log.error("Error syncing roles for user %s: %s", username, e)
                continue

        log.info("Successfully synced roles for %d/%d users", successfully_synced, len(usernames))
        return "", 204

    def _extract_group_id_from_path(self, path):
        """Extract group ID from various path formats"""
        if not path:
            return None

        if path.startswith("groups/"):
            parts = path.split("/")
            if len(parts) >= 2:
                return parts[1]
        return None

    def _extract_user_id_from_path(self, path):
        """Extract user ID from various path formats"""
        if not path:
            return None
            
        if path.startswith("users/"):
            parts = path.split("/")
            if len(parts) >= 2:
                return parts[1]
        elif "/members/" in path:
            parts = path.split("/members/")
            if len(parts) >= 2:
                return parts[1].split("/")[0]
        return None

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
        Since there are different OAuth API's with different ways to
        retrieve user info
        """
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
        from superset import security_manager as sm
        g.user = current_user
        api_token = request.headers.get('X-KeycloakToken')
        if api_token:
            # Register user if he did his first sign-in via frontend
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
            if access_token and (last_check is None or (ts - last_check) > 10):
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
                        redirect("/")
                except jose.exceptions.ExpiredSignatureError:
                    session.clear()
                    redirect("/login")
                except Exception as e:
                    logger.error(f"Error during token refresh: {str(e)}")
                    session.clear()
                    redirect("/login")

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
        """On initial login, drop everything except data-product roles, remap them, and persist."""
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
        log.debug("Syncing roles for %s: %s", user.username, role_keys)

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


# Enable MapBox maps
MAPBOX_API_KEY = os.getenv('MAPBOX_API_KEY', 'REDACTED')


GUEST_ROLE_NAME = "Alpha"
CUSTOM_SECURITY_MANAGER = CustomSupersetSecurityManager
ENABLE_PROXY_FIX = True
WTF_CSRF_ENABLED = False
SQLALCHEMY_DATABASE_URI = SUPERSET_DATABASE_URI

FEATURE_FLAGS = {
    "THUMBNAILS": True,
    "LISTVIEWS_DEFAULT_CARD_VIEW": True,
    "THUMBNAILS_SQLA_LISTENERS": True
}

REDIS_HOST = "superset_cache"
REDIS_PORT = "6379"

RATELIMIT_ENABLED = os.environ.get("SUPERSET_ENV") in ("prod", "dev")

# General application rate limit
RATELIMIT_APPLICATION = "100 per minute"

# Authentication limits
AUTH_RATE_LIMITED = True
AUTH_RATE_LIMIT = "5 per minute"

# Redis storage for distributed rate limiting
RATELIMIT_STORAGE_URI = 'redis://%s:%s/0' % (REDIS_HOST, REDIS_PORT)

GLOBAL_ASYNC_QUERIES_TRANSPORT = "polling"
GLOBAL_ASYNC_QUERIES_REDIS_CONFIG = {
    "port": REDIS_PORT,
    "host": REDIS_HOST,
    "password": "",
    "db": 0,
    "ssl": False
}

FILTER_STATE_CACHE_CONFIG: CacheConfig = {
    "CACHE_TYPE": "RedisCache",
    'CACHE_DEFAULT_TIMEOUT': 86400,
    'CACHE_KEY_PREFIX': 'filter_',
    'CACHE_REDIS_URL': 'redis://%s:%s/0' % (REDIS_HOST, REDIS_PORT)
}

# # Cache for chart form data
EXPLORE_FORM_DATA_CACHE_CONFIG: CacheConfig = {
    "CACHE_TYPE": "RedisCache",
    'CACHE_DEFAULT_TIMEOUT': 86400,
    'CACHE_KEY_PREFIX': 'Chart_',
    'CACHE_REDIS_URL': 'redis://%s:%s/1' % (REDIS_HOST, REDIS_PORT)
}

# #Caching the Data from the Database shown in the Dashboards
DATA_CACHE_CONFIG: CacheConfig = {
    "CACHE_TYPE": "RedisCache",
    'CACHE_DEFAULT_TIMEOUT': 86400,
    'CACHE_KEY_PREFIX': 'data_',
    'CACHE_REDIS_URL': 'redis://%s:%s/2' % (REDIS_HOST, REDIS_PORT)
}

THUMBNAIL_CACHE_CONFIG: CacheConfig = {
    'CACHE_TYPE': 'RedisCache',
    'CACHE_DEFAULT_TIMEOUT': 86400,
    'CACHE_KEY_PREFIX': 'thumbnail_',
    'CACHE_REDIS_URL': 'redis://%s:%s/0' % (REDIS_HOST, REDIS_PORT)
}

class CeleryConfig:
    broker_url = 'redis://%s:%s/0' % (REDIS_HOST, REDIS_PORT)
    imports = ('superset.sql_lab', 'superset.tasks', 'superset.tasks.thumbnails')
    result_backend = 'redis://%s:%s/0' % (REDIS_HOST, REDIS_PORT)
    worker_prefetch_multiplier = 10
    task_acks_late = True

CELERY_CONFIG = CeleryConfig

RESULTS_BACKEND = RedisCache(host=REDIS_HOST, port=REDIS_PORT, key_prefix='superset_results')

SCREENSHOT_LOCATE_WAIT = 100
SCREENSHOT_LOAD_WAIT = 600
FAB_ADD_SECURITY_API = True

WEBDRIVER_TYPE= "chrome"

WEBDRIVER_BASEURL = "http://superset:8088"

WEBDRIVER_OPTION_ARGS = [
    "--force-device-scale-factor=2.0",
    "--high-dpi-support=2.0",
    "--headless",
    "--disable-gpu"
    "--disable-dev-shm-usage",
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--disable-extensions",
    "--whitelisted-ips="
]

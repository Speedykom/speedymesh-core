import time, functools, logging # type: ignore
from flask import Request
from flask_appbuilder.security.sqla.models import (User) # pyright: ignore[reportMissingImports]
from flask import redirect, request, session, g
from flask_login import  logout_user, current_user # type: ignore
from superset.security import SupersetSecurityManager # type: ignore
from superset.extensions import feature_flag_manager # type: ignore
from keycloak import KeycloakOpenID, KeycloakAdmin
import jose.jwt # type: ignore
import requests
from typing import Optional
from urllib.parse import urlencode
from config.auth.authview import CustomAuthOAuthView
from config.auth import consumer_role_freshness as freshness
from config.auth.consumer_roles import consumer_role_name
from ..env import *
from config.keycloak_utils import kc_tls_verify

logger = logging.getLogger(__name__)
timeout = (3.05, 10)

CONSUME_SCOPE = "consume"
CONSUMER_ROLE_SUFFIX = "_consumer"
# A token this close to expiry counts as expired, so one that expires before
# Keycloak checks it (or by Keycloak's clock) is never sent and refused.
EXPIRY_LEEWAY_SECONDS = 30


class ConsumerRoleSyncError(Exception):
    """Keycloak could not say which data products the user may consume."""


def _bearer_token(req) -> Optional[str]:
    parts = req.headers.get("Authorization", "").split()
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1]
    return None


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

    # Failures raise rather than return None, so a Keycloak outage is never
    # cached as "no name" and fails the whole sync instead of dropping one role.
    @functools.lru_cache(maxsize=512)
    def get_dp_name(self, dp_id: str) -> Optional[str]:
        """
        Look up the display name for a given data product ID by querying Keycloak.
        Returns None only when Keycloak has no such resource.
        """
        try:
            headers = {"Content-Type": "application/x-www-form-urlencoded"}
            data = {
                    "grant_type": "client_credentials",
                    "client_id": KEYCLOAK_CLIENT_ID,
                    "client_secret": BACKEND_CLIENT_SECRET,
                }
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
                raise ConsumerRoleSyncError("no access_token returned from the token endpoint")
            headers = {"Authorization": f"Bearer {token}"}
            url = f"{SUPERSET_KEYCLOAK_INTERNAL_URL}/realms/{SUPERSET_KEYCLOAK_APP_REALM}/authz/protection/resource_set/{dp_id}"
            resp = requests.get(url,headers=headers, timeout=timeout, verify=kc_tls_verify())
            if resp.status_code == 404:
                return None
            resp.raise_for_status()
            return resp.json().get("displayName")
        except ConsumerRoleSyncError:
            raise
        except Exception as error:
            raise ConsumerRoleSyncError(
                f"data product name lookup failed: {type(error).__name__}"
            ) from error

    @staticmethod
    def get_datasource_access_error_msg(datasource) -> str:
        """
        The message shown on a chart or filter whose dataset the viewer may not read.

        Superset's own text names the dataset by its numeric id and the
        permissions it lacks, which reads like a server fault. A dataset is
        named after the data product it belongs to, so name that product and
        say where access is requested instead.
        """
        name = getattr(datasource, "table_name", None) or getattr(datasource, "name", None)
        if not name:
            return (
                "You do not have access to the data product used by this chart. "
                "Request access to it from the data product's page in the portal."
            )
        return (
            f'You do not have access to the data product "{name}" used by this chart. '
            "Request access to it from the data product's page in the portal."
        )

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

            except Exception as error:
                logger.error("OAuth user info retrieval failed error_type=%s", type(error).__name__)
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
                        logger.info("Keycloak authentication succeeded")
                        self.refresh_consumer_roles_if_stale(user, access_token)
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
                                logger.info("Superset user created successfully")
                                new_user = self.find_user(username=token_info['preferred_username'])
                                if new_user:
                                    logger.info("Superset user lookup after creation succeeded")
                                    return new_user
                                else:
                                    logger.error("Superset user lookup after creation failed")
                            else:
                                logger.error("Superset user creation failed")
                            return None
                        except Exception as error:
                            logger.error("Superset user creation failed error_type=%s", type(error).__name__)
                            return None
                else:
                    logger.error("Keycloak Token is invalid")
                    raise ValueError("Keycloak Token is invalid")
            except Exception as error:
                logger.error(
                    "Keycloak introspection or user lookup failed error_type=%s",
                    type(error).__name__,
                )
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
                        logger.info("Creating Superset user during request authentication")
                        created_user = sm.auth_user_oauth(userinfo)
                        if created_user:
                            logger.info("Superset user created during request authentication")
                            new_user = sm.find_user(username=full_data['preferred_username'])
                            if new_user:
                                logger.info("Superset user lookup after request-time creation succeeded")
                            else:
                                logger.error("Superset user lookup after request-time creation failed")
                        else:
                            logger.error("Superset user creation during request authentication failed")
                    except Exception as error:
                        logger.error(
                            "Superset user creation during request authentication failed error_type=%s",
                            type(error).__name__,
                        )
                else:
                    logger.info("Superset user already exists")
            except Exception as error:
                logger.error("Request authentication failed error_type=%s", type(error).__name__)
        # Not an elif: the header is caller-controlled and must not exempt a
        # browser session from the liveness check or the role refresh below.
        access_token, _ = session.get('oauth') or ("", "")
        if current_user.is_authenticated and access_token:
            # decode_token below does not check exp (python-keycloak 3.12.0 passes
            # check_claims={} to jwcrypto), so an expired token is caught here.
            if _is_expired(access_token):
                return _back_to_login()
            ts = time.time()
            last_check = session.get('last_sso_check', None)
            # Check if user has active session every 10 sec, else logout
            if last_check is None or (ts - last_check) > 300:
                try:
                    keycloak_openid = KeycloakOpenID(server_url=SUPERSET_KEYCLOAK_EXTERNAL_URL,
                                                     client_id=SUPERSET_KEYCLOAK_CLIENT_ID,
                                                     realm_name=SUPERSET_KEYCLOAK_APP_REALM,
                                                     client_secret_key=SUPERSET_KEYCLOAK_CLIENT_SECRET,
                                                     verify=kc_tls_verify())
                    KEYCLOAK_PUBLIC_KEY = "-----BEGIN PUBLIC KEY-----\n" + keycloak_openid.public_key() + "\n-----END PUBLIC KEY-----"
                    full_data = keycloak_openid.decode_token(access_token, key=KEYCLOAK_PUBLIC_KEY)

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
                except Exception as error:
                    logger.error("OAuth token refresh failed error_type=%s", type(error).__name__)
                    return _back_to_login()
            sm.refresh_consumer_roles_if_stale(current_user._get_current_object(), access_token)

    # The default implementation will simply look for the numeric user ID in `sub`. Override in
    # order to implement a slightly more complex user account lookup logic
    def load_user_jwt(self, _jwt_header, jwt_data):
        try:
            logger.debug("Loading Superset user from verified JWT")

            superset_user_name = None
            for claim in ["sub", "preferred_username"]:
                remote = str(jwt_data[claim]).lower()
                if remote in SPEEDYMESH_JWT_USER_MAPPING:
                    superset_user_name = SPEEDYMESH_JWT_USER_MAPPING[remote]
                    break
            mapped_user = superset_user_name is not None
            if superset_user_name is None:
                superset_user_name = jwt_data["preferred_username"]
            user = self.find_user(username=superset_user_name)
            if user:
                g.user = user
                # Mapped service accounts carry no data-product consumer roles.
                if not mapped_user:
                    self.refresh_consumer_roles_if_stale(user, _bearer_token(request))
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
                logger.info("Creating Superset user from verified JWT")
                created_user = self.auth_user_oauth(userinfo)
                if created_user:
                    g.user = created_user
                    return created_user
                else:
                    logger.error("Superset user creation from verified JWT failed")
                    return None
        except Exception as error:
            logger.error("Superset user loading from verified JWT failed error_type=%s", type(error).__name__)
            return None
        
    def auth_user_oauth(self, userinfo):
        """
        Uses the userinfo dict from get_oauth_user_info to find or create a Superset User
        and syncs data-product *consumer* roles from UMA permissions.
        """
        user = super().auth_user_oauth(userinfo)
        if user is None:
            logger.warning("OAuth user authentication returned no Superset user")
            return None

        access_token = userinfo.get("access_token")
        if not access_token:
            logger.warning("auth_user_oauth called without access_token; skipping UMA role sync")
            return user

        generation = freshness.current_generation()
        synced = self.sync_consumer_roles(user, access_token)
        freshness.mark_synced(
            user.username,
            generation,
            freshness.SYNC_TTL_SECONDS if synced else freshness.RETRY_TTL_SECONDS,
        )
        return user

    def refresh_consumer_roles_if_stale(self, user, access_token: Optional[str]) -> None:
        """Re-sync an already signed-in user's consumer roles when their stamp is
        missing or invalidated, so access changes apply without a new login."""
        if user is None or not access_token or freshness.is_fresh(user.username):
            return
        # An expired token is the end of the session, not Keycloak failing to
        # confirm: syncing with it would strip the roles (the sync fails closed).
        # A browser session is sent back through Keycloak login by before_request;
        # for a bearer token this only covers the leeway before exp.
        if _is_expired(access_token):
            return
        # read before the sync: an invalidation that lands during it forces another
        generation = freshness.current_generation()
        synced = self.sync_consumer_roles(user, access_token)
        freshness.mark_synced(
            user.username,
            generation,
            freshness.SYNC_TTL_SECONDS if synced else freshness.RETRY_TTL_SECONDS,
        )

    def sync_consumer_roles(self, user, access_token: str) -> bool:
        """
        Make the user's *_consumer roles match the data products Keycloak lets
        them consume. Fails closed: when Keycloak cannot answer (unreachable,
        or it refuses the request), the user's consumer roles are removed and
        False is returned, so a revoked product never outlives a failed sync.
        The caller retries after RETRY_TTL_SECONDS, and the next successful
        sync restores what Keycloak grants. Other roles are never touched.
        """
        try:
            wanted = self._granted_consumer_roles(access_token)
        except Exception as error:
            # expected degraded mode (e.g. Keycloak unreachable), not a fault
            logger.warning("UMA role synchronization failed; removing consumer roles error_type=%s", type(error).__name__)
            self._set_consumer_roles(user, set())
            return False
        return self._set_consumer_roles(user, wanted)

    def _granted_consumer_roles(self, access_token: str) -> set[str]:
        """The consumer role names of the data products Keycloak lets the user consume."""
        wanted = set()
        for res in self.get_user_resources(access_token):
            if CONSUME_SCOPE not in (res.get("scopes") or []):
                continue
            dp_name = self.get_dp_name(res["resource_id"])
            if not dp_name:
                logger.warning("UMA resource has no display name; skipping")
                continue
            wanted.add(consumer_role_name(dp_name))
        return wanted

    def _set_consumer_roles(self, user, wanted: set[str]) -> bool:
        """Give the user exactly the ``wanted`` consumer roles, keeping their
        other roles. False when a role could not be created or saved; the rest
        is still applied, so a revocation never waits on an unrelated role."""
        current = {role.name for role in user.roles if role.name.endswith(CONSUMER_ROLE_SUFFIX)}
        if current == wanted:
            return True

        kept = [role for role in user.roles if not role.name.endswith(CONSUMER_ROLE_SUFFIX)]
        roles = [self.find_role(name) or self.add_role(name) for name in sorted(wanted)]
        granted = [role for role in roles if role is not None]
        user.roles = kept + granted
        if self.update_user(user) is False:
            logger.error("UMA role synchronization could not save the user's roles")
            return False
        if len(granted) < len(roles):
            logger.error("UMA role synchronization could not create a consumer role; the others were applied")
            return False
        logger.info(
            "UMA role synchronization updated consumer roles granted=%s revoked=%s",
            len(wanted - current),
            len(current - wanted),
        )
        return True

    @staticmethod
    def get_user_resources(access_token: str) -> list[dict]:
        """
        Given a user's access token, fetch all Keycloak resources the user has access to
        using the UMA Entitlement API (RPT). Raises ConsumerRoleSyncError when
        Keycloak cannot answer; an empty list means the user has no permissions.

        The user's token is sent as the bearer, as the backend's python-keycloak
        does. Keycloak 26 refuses a claim_token issued to a client other than the
        one authenticating (Superset's tokens are issued to the Superset client).
        """
        token_url = f"{SUPERSET_KEYCLOAK_INTERNAL_URL}/realms/{SUPERSET_KEYCLOAK_APP_REALM}/protocol/openid-connect/token"
        payload = {
            "grant_type": "urn:ietf:params:oauth:grant-type:uma-ticket",
            "audience": KEYCLOAK_CLIENT_ID,
            "response_mode": "permissions",
        }
        try:
            resp = requests.post(
                token_url,
                data=payload,
                headers={
                    "Content-Type": "application/x-www-form-urlencoded",
                    "Authorization": f"Bearer {access_token}",
                },
                timeout=timeout,
                verify=kc_tls_verify()
            )
        except Exception as error:
            raise ConsumerRoleSyncError(f"UMA request failed: {type(error).__name__}") from error

        # Keycloak answers 403 access_denied when the user holds no permission at all.
        if resp.status_code == 403 and _is_access_denied(resp):
            return []
        if resp.status_code != 200:
            raise ConsumerRoleSyncError(f"UMA request returned status {resp.status_code}")

        try:
            permissions = resp.json() or []
        except ValueError as error:
            raise ConsumerRoleSyncError("UMA response is not JSON") from error

        return [
            {
                "resource_id": perm.get("rsid"),
                "resource_name": perm.get("rsname"),
                "scopes": perm.get("scopes", []),
            }
            for perm in permissions
        ]


def _back_to_login():
    """Clear the session and log in again. /login/ goes straight to Keycloak:
    a live SSO session logs the user in again with a fresh token, the roles
    sync, and `next` (checked by get_safe_redirect) brings them back here."""
    session.clear()
    return redirect("/login/?" + urlencode({"next": request.full_path.rstrip("?")}))


def _is_expired(access_token: str) -> bool:
    """True when the token's exp has passed, or will within
    EXPIRY_LEEWAY_SECONDS. Unverified: it only decides whether
    to ask Keycloak, which verifies the token itself. An unreadable token is
    left for Keycloak to judge."""
    try:
        exp = jose.jwt.get_unverified_claims(access_token).get("exp")
    except jose.JWTError:
        return False
    return isinstance(exp, (int, float)) and exp <= time.time() + EXPIRY_LEEWAY_SECONDS


def _is_access_denied(resp) -> bool:
    try:
        return resp.json().get("error") == "access_denied"
    except Exception:
        return False

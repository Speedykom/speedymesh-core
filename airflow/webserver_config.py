import os
import re
from flask_appbuilder.security.manager import AUTH_OAUTH
from airflow.providers.fab.auth_manager.security_manager.override import (
    FabAirflowSecurityManagerOverride,
)
from airflow.providers.fab.auth_manager.views.auth_oauth import CustomAuthOAuthView
from flask_appbuilder.views import expose
from werkzeug.wrappers import Response as WerkzeugResponse
from flask import flash, redirect, request, session, g
from flask_appbuilder._compat import as_unicode
from flask_login import login_user, logout_user, current_user
from flask_appbuilder.utils.base import get_safe_redirect
import time
import jwt
import logging
from keycloak import KeycloakOpenID, KeycloakAdmin
from jwcrypto.jwt import JWTExpired

basedir = os.path.abspath(os.path.dirname(__file__))
log = logging.getLogger(__name__)

PROVIDER_NAME = os.getenv("PROVIDER_NAME")

# Where an ended SSO session is sent. Airflow's own logout route revokes the
# Airflow 3 UI token (the _token cookie, valid for api_auth.jwt_expiration_time)
# and then goes to the FAB logout, so the user is really signed out. Sending
# them to "/" kept that token and left them signed in (SPEED-2078).
AIRFLOW_LOGOUT_URL = "/api/v2/auth/logout"


# django-environ's BOOLEAN_TRUE_STRINGS. One shared vocabulary so two booleans
# in this file can never disagree on what "true" means — ``y`` and ``ok`` used
# to work in one parser and be ignored by the other.
_TRUE_WORDS = frozenset({"1", "true", "yes", "on", "ok", "y"})


def _env_flag(name: str, default: bool = False) -> bool:
    """Parse a boolean env var, tolerating surrounding whitespace.

    The backend reads these same variables with django-environ, which accepts
    exactly ``_TRUE_WORDS``, so the literals below never drift from it.
    """
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() in _TRUE_WORDS

AIRFLOW_KEYCLOAK_APP_REALM = os.getenv(
    "AIRFLOW_KEYCLOAK_APP_REALM", "speedymesh"
)
AIRFLOW_KEYCLOAK_CLIENT_ID = os.getenv("AIRFLOW_KEYCLOAK_CLIENT_ID")
AIRFLOW_KEYCLOAK_CLIENT_SECRET = os.getenv("AIRFLOW_KEYCLOAK_CLIENT_SECRET")
AIRFLOW_KEYCLOAK_EXTERNAL_URL = os.getenv("AIRFLOW_KEYCLOAK_EXTERNAL_URL")
AIRFLOW_KEYCLOAK_INTERNAL_URL = os.getenv("AIRFLOW_KEYCLOAK_INTERNAL_URL")
AIRFLOW_KEYCLOAK_ADMIN_USERNAME = os.getenv("AIRFLOW_KEYCLOAK_ADMIN_USERNAME")
AIRFLOW_KEYCLOAK_ADMIN_PASSWORD = os.getenv("AIRFLOW_KEYCLOAK_ADMIN_PASSWORD")


def _resolve_keycloak_ssl_verify():
    """What to pass as ``verify=`` on every Keycloak call (SPEED-888).

    Same variable names and same shape as the backend's
    ``settings.KEYCLOAK_SSL_VERIFY``, so the platform has one mechanism
    instead of two: an explicit CA bundle wins, otherwise verification is on
    unless it is switched off on purpose. ``requests`` accepts either a bool
    or a path here.

    Not *identical* to the backend, and deliberately so. The backend uses
    django-environ's ``env.bool``; this file has no such dependency and parses
    the string itself. The accepted words are the same shared ``_TRUE_WORDS``
    as every other boolean here, but without trimming whitespace: any value
    this file cannot read as an explicit affirmative leaves verification
    switched on, so a mismatch can only ever fail towards verifying.

    Only local development needs the bundle, because it terminates TLS with a
    self-signed CA. Dev and production use real certificates, where the system
    trust store is already correct and no path has to be configured.
    """
    bundle = os.getenv("KEYCLOAK_CA_BUNDLE", "").strip()
    if bundle:
        if not os.path.isfile(bundle):
            # Fail at import rather than leaving it to requests, which raises
            # an OSError on the first login and reads like an unrelated crash.
            raise RuntimeError(
                "KEYCLOAK_CA_BUNDLE points at {!r}, which is not a readable file "
                "inside this container. Fix the path or the mount; refusing to "
                "start with an unverifiable Keycloak channel.".format(bundle)
            )
        return bundle

    disabled = (os.getenv("KEYCLOAK_DISABLE_SSL_VERIFICATION") or "").lower()
    return disabled not in _TRUE_WORDS


KEYCLOAK_SSL_VERIFY = _resolve_keycloak_ssl_verify()

AUTH_TYPE = AUTH_OAUTH
AUTH_USER_REGISTRATION = _env_flag("AUTH_USER_REGISTRATION", True)
AUTH_USER_REGISTRATION_ROLE = os.getenv("AUTH_USER_REGISTRATION_ROLE", "Public")
AUTH_ROLES_SYNC_AT_LOGIN = _env_flag("AUTH_ROLES_SYNC_AT_LOGIN", True)

AUTH_ROLES_MAPPING = {
    "airflow_admin": ["Admin"],
    "airflow_op": ["Op"],
    # SPEED-1971: not "User". In FAB 3.6 "User" holds edit/delete on the global
    # DAGs resource and on DAG runs and task instances, which authorises every
    # DAG of every organisation before any per-DAG check. The three tenant realm
    # roles all carry airflow_user, so mapping it to "User" let any tenant user
    # view, trigger, pause and clear every pipeline. Tenants reach pipelines
    # through Core, which calls Airflow with its own admin credentials and
    # enforces ownership itself. "Public" is deliberately left empty (no
    # AUTH_ROLE_PUBLIC, no permissions added). Do not map any role a tenant
    # holds to User/Op/Admin.
    "airflow_user": ["Public"],
    "airflow_viewer": ["Viewer"],
    "airflow_public": ["Public"],
}

OAUTH_PROVIDERS = [
    {
        "name": "keycloak",
        "icon": "fa-key",
        "token_key": "access_token",
        "remote_app": {
            "client_id": AIRFLOW_KEYCLOAK_CLIENT_ID,
            "client_secret": AIRFLOW_KEYCLOAK_CLIENT_SECRET,
            "api_base_url": f"{AIRFLOW_KEYCLOAK_INTERNAL_URL}/realms/{AIRFLOW_KEYCLOAK_APP_REALM}/protocol/openid-connect",
            "client_kwargs": {"scope": "openid email profile offline_access roles"},
            "access_token_url": f"{AIRFLOW_KEYCLOAK_INTERNAL_URL}/realms/{AIRFLOW_KEYCLOAK_APP_REALM}/protocol/openid-connect/token",
            "authorize_url": f"{AIRFLOW_KEYCLOAK_EXTERNAL_URL}/realms/{AIRFLOW_KEYCLOAK_APP_REALM}/protocol/openid-connect/auth",
            "server_metadata_url": f"{AIRFLOW_KEYCLOAK_INTERNAL_URL}/realms/{AIRFLOW_KEYCLOAK_APP_REALM}/.well-known/openid-configuration",
        },
    }
]


class CustomAuthRemoteUserView(CustomAuthOAuthView):
    @expose("/oauth-authorized/<provider>")
    def oauth_authorized(self, provider: str) -> WerkzeugResponse:
        log.debug("Authorized init")
        if provider not in self.appbuilder.sm.oauth_remotes:
            flash("Provider not supported.", "warning")
            log.warning("OAuth authorized got an unknown provider %s", provider)
            return redirect(self.appbuilder.get_url_for_login)
        try:
            resp = self.appbuilder.sm.oauth_remotes[provider].authorize_access_token(
                claims_options={
                    "iss": {
                        "essential": True,
                        "values": [
                            f"{AIRFLOW_KEYCLOAK_INTERNAL_URL}/realms/{AIRFLOW_KEYCLOAK_APP_REALM}",
                            f"{AIRFLOW_KEYCLOAK_EXTERNAL_URL}/realms/{AIRFLOW_KEYCLOAK_APP_REALM}",
                        ],
                    }
                }
            )
        except Exception as error:
            log.error("OAuth access token authorization failed error_type=%s", type(error).__name__)
            flash("The request to sign in was denied.", "error")
            return redirect(self.appbuilder.get_url_for_login)
        if resp is None:
            flash("You denied the request to sign in.", "warning")
            return redirect(self.appbuilder.get_url_for_login)
        log.debug("OAuth token exchange completed provider=%s", provider)
        # Retrieves specific user info from the provider
        try:
            self.appbuilder.sm.set_oauth_session(provider, resp)
            userinfo = self.appbuilder.sm.oauth_user_info(provider, resp)
        except Exception as error:
            log.error(
                "OAuth user info retrieval failed provider=%s error_type=%s",
                provider,
                type(error).__name__,
            )
            user = None
        else:
            log.debug("OAuth user info retrieved provider=%s", provider)
            # User email is not whitelisted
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
                    request.args["state"], session["oauth_state"], algorithms=["HS256"]
                )
            except (jwt.InvalidTokenError, KeyError):
                flash(as_unicode("Invalid state signature"), "warning")
                return redirect(self.appbuilder.get_url_for_login)

            if user.email != userinfo["email"]:
                user.email = userinfo["email"]
                self.appbuilder.sm.update_user(user)

            login_user(user)
            session.modified = True
            next_url = self.appbuilder.get_url_for_index
            # Check if there is a next url on state
            if "next" in state and len(state["next"]) > 0:
                next_url = get_safe_redirect(state["next"][0])
            return redirect(next_url)


class CustomSecurityManager(FabAirflowSecurityManagerOverride):
    authoauthview = CustomAuthRemoteUserView

    def get_oauth_user_info(self, provider, resp):
        """
        Since there are different OAuth API's with different ways to
        retrieve user info
        """
        # for Keycloak
        if provider in ["keycloak", "keycloak_before_17"]:
            me = self.appbuilder.sm.oauth_remotes[provider].get(
                f"{AIRFLOW_KEYCLOAK_EXTERNAL_URL}/realms/{AIRFLOW_KEYCLOAK_APP_REALM}/protocol/openid-connect/userinfo",
                verify=KEYCLOAK_SSL_VERIFY,
            )
            me.raise_for_status()
            data = me.json()

            # Configure client
            keycloak_openid = KeycloakOpenID(
                server_url=AIRFLOW_KEYCLOAK_INTERNAL_URL,
                client_id=AIRFLOW_KEYCLOAK_CLIENT_ID,
                realm_name=AIRFLOW_KEYCLOAK_APP_REALM,
                client_secret_key=AIRFLOW_KEYCLOAK_CLIENT_SECRET,
            )
            # Decode token to get the roles
            full_data = keycloak_openid.decode_token(
                resp["access_token"], 
                True
            )
            return {
                "username": data.get("preferred_username", ""),
                "first_name": data.get("given_name", ""),
                "last_name": data.get("family_name", ""),
                "email": data.get("email", ""),
                "role_keys": full_data["resource_access"][AIRFLOW_KEYCLOAK_CLIENT_ID][
                    "roles"
                ],
            }
        else:
            return {}

    @staticmethod
    def before_request():
        g.user = current_user
        if current_user.is_authenticated and session.get("oauth", ""):
            access_token, _ = session.get("oauth", "")
            ts = time.time()
            last_check = session.get("last_sso_check", None)
            # Check if user has active session every 10 sec, else logout
            if access_token and (last_check is None or (ts - last_check) > 10):
                keycloak_openid = KeycloakOpenID(
                    server_url=AIRFLOW_KEYCLOAK_EXTERNAL_URL,
                    client_id=AIRFLOW_KEYCLOAK_CLIENT_ID,
                    realm_name=AIRFLOW_KEYCLOAK_APP_REALM,
                    client_secret_key=AIRFLOW_KEYCLOAK_CLIENT_SECRET,
                    verify=KEYCLOAK_SSL_VERIFY,
                )  # @todo : add env var for local dev

                try:
                    full_data = keycloak_openid.decode_token(
                        access_token, True
                    )
                    # The internal URL: public hosts hide the master realm and the
                    # admin API when Keycloak administration is closed (SPEED-2078).
                    keycloak_admin = KeycloakAdmin(
                        server_url=AIRFLOW_KEYCLOAK_INTERNAL_URL + "/auth",
                        username=AIRFLOW_KEYCLOAK_ADMIN_USERNAME,
                        password=AIRFLOW_KEYCLOAK_ADMIN_PASSWORD,
                        realm_name=AIRFLOW_KEYCLOAK_APP_REALM,
                        user_realm_name="master",
                        verify=KEYCLOAK_SSL_VERIFY,
                    )
                    sessions = keycloak_admin.get_sessions(user_id=full_data["sub"])

                    if len(sessions) > 0:
                        session["last_sso_check"] = ts
                    else:
                        logout_user()
                        return redirect(AIRFLOW_LOGOUT_URL)
                except JWTExpired:
                    # python-keycloak decodes with jwcrypto, which raises its own
                    # error for an expired token (not jose's), so this is not a
                    # failed check: the user signs in again.
                    session.clear()
                    return redirect(AIRFLOW_LOGOUT_URL)
                except Exception as exc:
                    # Fail closed: when the check itself cannot run (Keycloak
                    # refused the admin login, no route to it), end the session and
                    # send the browser to sign in again, instead of letting the error
                    # break every request (SPEED-2078).
                    log.warning(
                        "SSO session check failed (%s), ending the session",
                        type(exc).__name__,
                    )
                    session.clear()
                    return redirect(AIRFLOW_LOGOUT_URL)


SECURITY_MANAGER_CLASS = CustomSecurityManager

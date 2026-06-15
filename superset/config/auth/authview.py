import re, html, jwt, logging# type: ignore
from flask import flash, redirect, request, session, g
from flask_appbuilder.utils.base import get_safe_redirect# type: ignore
from flask_appbuilder.security.views import AuthOAuthView# type: ignore
from flask_appbuilder.views import expose# type: ignore
from flask_appbuilder._compat import as_unicode# type: ignore
from flask_login import login_user# type: ignore
from werkzeug.wrappers import Response as WerkzeugResponse
from flask_appbuilder.security.utils import generate_random_string
from flask import url_for
from ..env import *

logger = logging.getLogger(__name__)



class CustomAuthOAuthView(AuthOAuthView):
    @expose("/login/<provider>")
    def login_provider(self, provider: str) -> WerkzeugResponse:
        logger.debug("Provider: %s", provider)
        if g.user is not None and g.user.is_authenticated:
            logger.debug("Already authenticated %s", g.user)
            return redirect(self.appbuilder.get_url_for_index)
        
        if provider not in self.appbuilder.sm.oauth_remotes:
            flash("Provider not supported.", "warning")
            return redirect(self.appbuilder.get_url_for_login)

        logger.debug("Going to call authorize for: %s", provider)
        random_state = generate_random_string()
        state = jwt.encode(
            request.args.to_dict(flat=False), random_state, algorithm="HS256"
        )
        session["oauth_state"] = random_state
        try:
            return self.appbuilder.sm.oauth_remotes[provider].authorize_redirect(
                redirect_uri=url_for(
                    ".oauth_authorized", provider=provider, _external=True
                ),
                state=state.decode("ascii") if isinstance(state, bytes) else state,
            )
        except Exception as e:
            logger.error("Error on OAuth authorize: %s", e)
            flash(as_unicode(self.invalid_login_message), "warning")
            return redirect(self.appbuilder.get_url_for_index)
        
    @expose("/login/")
    def login(self) -> WerkzeugResponse:
        if session.get("_flashes"):
            return self.render_template(
                self.login_template,
                title=self.appbuilder.app_name,
                appbuilder=self.appbuilder,
            )

        base_url = url_for(".login_provider", provider="keycloak")
        if request.query_string:
            return redirect(f"{base_url}?{request.query_string.decode('utf-8')}")
        return redirect(base_url)
    
    @expose("/oauth-authorized/<provider>")
    def oauth_authorized(self, provider: str) -> WerkzeugResponse:
        logger.debug("Authorized init")
        if provider not in self.appbuilder.sm.oauth_remotes:
            flash("Provider not supported.", "warning")
            logger.warning("OAuth authorized got an unknown provider %s", provider)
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
            token_len = len(resp.get("access_token", "")) if resp else 0
            logger.debug("Received access token (len=%s)", token_len)
        except Exception as e:
            logger.error("Error authorizing OAuth access token: %s", e)
            flash("The request to sign in was denied.", "error")
            return redirect(self.appbuilder.get_url_for_login)
        if resp is None:
            flash("You denied the request to sign in.", "warning")
            return redirect(self.appbuilder.get_url_for_login)
        try:
            self.appbuilder.sm.set_oauth_session(provider, resp)
            userinfo = self.appbuilder.sm.oauth_user_info(provider, resp)
        except Exception as e:
            logger.error("Error returning OAuth user info: %s", e)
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
                logger.debug("No whitelist for OAuth provider")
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

"""Local HTTP settings layered over the application's Superset configuration."""

from copy import deepcopy
from runpy import run_path

# Superset loads this file under the name superset_config. Load the application
# file by path so it cannot import this partially initialized module again.
_application_config = run_path("/app/pythonpath/superset_config.py")
globals().update({name: value for name, value in _application_config.items() if name.isupper()})

SESSION_COOKIE_DOMAIN = None
SESSION_COOKIE_SECURE = False
SESSION_COOKIE_SAMESITE = "Lax"
FEATURE_FLAGS = {**_application_config["FEATURE_FLAGS"], "EMBEDDED_SUPERSET": True}

# Allow a fresh browser session to show Keycloak's login form. The production
# provider can request silent SSO, which fails when no identity session exists.
OAUTH_PROVIDERS = deepcopy(_application_config["OAUTH_PROVIDERS"])
for _provider in OAUTH_PROVIDERS:
    if _provider["name"] == "keycloak":
        _remote = _provider["remote_app"]
        _remote["client_kwargs"] = {**_remote.get("client_kwargs", {}), "scope": "openid email profile"}
        _remote["client_kwargs"].pop("prompt", None)
        _remote.get("authorize_params", {}).pop("prompt", None)

# Minting uses the internal API host, while the iframe uses the public host.
# Both must validate the same audience with the deployment's guest signing key.
GUEST_TOKEN_JWT_AUDIENCE = "http://localhost:8088"
ENABLE_CORS = True
CORS_OPTIONS = {
    "origins": ["http://localhost:3000"],
    "supports_credentials": True,
    "allow_headers": ["Authorization", "Content-Type", "X-CSRFToken", "X-GuestToken"],
}
TALISMAN_ENABLED = True
TALISMAN_CONFIG = {
    "force_https": False,
    "strict_transport_security": False,
    "session_cookie_secure": False,
    "frame_options": None,
    "content_security_policy": {"frame-ancestors": ["'self'", "http://localhost:3000"]},
}

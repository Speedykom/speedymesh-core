from config.api.api import api_bp as custom_api
from config.branding import *
from config.branding import apply_brand_theme, brand_blueprint
import logging
from config.auth.auth_config import *
from config.auth.CustomSupersetSecurityManager import CustomSupersetSecurityManager
from config.env import *
from flask import Flask
from config.keycloak_utils import fetch_jwt_public_key
from config.migrations import validate_guest_token_dashboard_access

from config.outer_infrastructure.features import *
from config.outer_infrastructure.cache import *
from config.outer_infrastructure.celery import *
from config.outer_infrastructure.rate_limiting import *
from config.outer_infrastructure.webdriver import *

log = logging.getLogger(__name__)


# Flask App Mutator (for custom REST API)
def FLASK_APP_MUTATOR(app: Flask):
    app.register_blueprint(custom_api, url_prefix="/custom")
    apply_brand_theme(app)
    app.register_blueprint(brand_blueprint)


DEBUG = False

JWT_PUBLIC_KEY = fetch_jwt_public_key()
JWT_ALGORITHM = "RS256"

CUSTOM_SECURITY_MANAGER = CustomSupersetSecurityManager
GUEST_TOKEN_VALIDATOR_HOOK = validate_guest_token_dashboard_access

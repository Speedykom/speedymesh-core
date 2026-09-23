"""Superset branding derived from the deployment theme (SPEED-1145).

The portal, Keycloak and Superset must look like one product, so Superset
carries no colours or logo of its own. The image carries every published
portal theme at /app/brand (see brand_theme.py for the layout), and
SUPERSET_BRAND_THEME (NEXT_PUBLIC_FRONTEND_THEME) picks
this deployment's, like the Keycloak login brand. Everything below is
derived from those files when Superset imports
its configuration; a missing or malformed input raises, so Superset refuses
to start rather than come up with stock Apache Superset branding.
"""

import os
from pathlib import Path
from typing import Any

from flask import Blueprint, abort, send_file

from config.brand_theme import (
    LOGO_TYPES,
    build_color_schemes,
    build_themes,
    favicons,
    load_brand,
)

BRAND_ROOT = Path(os.environ.get("SUPERSET_BRAND_ROOT", "/app/brand"))


def make_blueprint(brand: dict[str, Any]) -> Blueprint:
    """Serve exactly the two resolved brand files; nothing else is reachable."""
    files = {"logo": brand["logo"], "favicon": brand["favicon"]}
    blueprint = Blueprint("brand", __name__)

    @blueprint.route("/brand/<name>")
    def brand_file(name: str):
        path = files.get(name)
        if path is None:
            abort(404)
        return send_file(path, mimetype=LOGO_TYPES[path.suffix.lower()], max_age=3600)

    return blueprint


def apply_brand_theme(app) -> None:
    """Merge the brand tokens over Superset's own THEME_DEFAULT.

    Runs from FLASK_APP_MUTATOR, once the app carries the upstream defaults:
    importing superset.config from here would re-enter superset_config while
    it is still loading (the startup script imports it directly) and fail on
    a circular import.
    """
    upstream = app.config.get("THEME_DEFAULT") or {"token": {}, "algorithm": "default"}
    default, dark = build_themes(BRAND, upstream)
    app.config["THEME_DEFAULT"] = default
    app.config["THEME_DARK"] = dark


BRAND = load_brand(BRAND_ROOT, os.environ.get("SUPERSET_BRAND_THEME"))
EXTRA_CATEGORICAL_COLOR_SCHEMES, EXTRA_SEQUENTIAL_COLOR_SCHEMES = build_color_schemes(BRAND)

APP_NAME = BRAND["app_name"]
APP_ICON = "/brand/logo"
LOGO_TOOLTIP = BRAND["app_name"]
FAVICONS = favicons(BRAND)
# The deployment theme is the only source of the system theme; nobody sets
# a different one from the Superset UI.
ENABLE_UI_THEME_ADMINISTRATION = False

brand_blueprint = make_blueprint(BRAND)

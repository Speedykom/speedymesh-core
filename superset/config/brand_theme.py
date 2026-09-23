"""Read a deployment theme and turn it into Superset branding values.

Pure functions read the committed themes without requiring a Superset install.
The Superset wiring lives in ``config/branding.py``.

Inputs are the portal's published theme files, every theme of them, baked
into the image (superset/Dockerfile; the runtime mounts the
same layout from the checkout). NEXT_PUBLIC_FRONTEND_THEME selects one, like
the Keycloak login brand:

    <root>/themes/<name>/config.json    frontend/themes/<name>/config.json
    <root>/public/themes/<name>-theme.css   and the logo files under
    <root>/public/                       frontend/public/ that config.json names
"""

import json
import re
from pathlib import Path
from typing import Any

_COLOR_TOKEN = re.compile(
    r"--color-([a-z0-9-]+)\s*:\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s*;"
)
_THEME_NAME = re.compile(r"[a-z0-9]+(?:[._-][a-z0-9]+)*")
LOGO_TYPES = {
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
}
# Superset semantic tokens and the theme.css tokens that feed them.
_SEMANTIC_TOKENS = (
    ("colorSuccess", "success"),
    ("colorWarning", "warning"),
    ("colorError", "danger"),
    ("colorInfo", "info"),
)
_CATEGORICAL_ORDER = (
    "primary",
    "secondary",
    "info",
    "success",
    "warning",
    "danger",
    "accent",
    "primary-300",
    "secondary-300",
    "primary-700",
    "secondary-700",
    "primary-100",
    "secondary-100",
)
_SEQUENTIAL_STEPS = (100, 200, 300, 400, 500, 600, 700, 800, 900)


class BrandError(RuntimeError):
    """The mounted theme cannot brand Superset; the caller refuses to start."""


def parse_theme_colors(css: str) -> dict[str, str]:
    """Return {token: '#rrggbb'} for every --color-* RGB channel token."""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.DOTALL)
    colors: dict[str, str] = {}
    for match in _COLOR_TOKEN.finditer(css):
        name, *channels = match.groups()
        values = [int(channel) for channel in channels]
        if max(values) > 255:
            raise BrandError(
                f"SUPERSET_BRAND_INVALID: --color-{name} has a channel above 255"
            )
        colors[name] = "#{:02x}{:02x}{:02x}".format(*values)
    if "primary" not in colors:
        raise BrandError("SUPERSET_BRAND_INVALID: theme.css defines no --color-primary")
    return colors


def resolve_logo(web_path: Any, key: str, public_dir: Path) -> Path:
    """Map a config.json logo web path onto a file inside the public directory."""
    if not isinstance(web_path, str) or not web_path.startswith("/") or "\\" in web_path:
        raise BrandError(
            f"SUPERSET_BRAND_INVALID: logos.{key} must be an absolute web path"
        )
    public_root = public_dir.resolve()
    candidate = (public_root / web_path.lstrip("/")).resolve()
    if public_root not in candidate.parents:
        raise BrandError(
            f"SUPERSET_BRAND_INVALID: logos.{key} {web_path!r} escapes the public directory"
        )
    if candidate.suffix.lower() not in LOGO_TYPES:
        raise BrandError(
            f"SUPERSET_BRAND_INVALID: logos.{key} {web_path!r} is not an image file"
        )
    if not candidate.is_file():
        raise BrandError(
            f"SUPERSET_BRAND_MISSING: logos.{key} {web_path!r} is not a file under {public_dir}"
        )
    return candidate


def load_brand(root: Path, theme: Any) -> dict[str, Any]:
    """Read theme ``theme``'s config.json and theme.css below ``root`` into one brand mapping."""
    if not isinstance(theme, str) or not _THEME_NAME.fullmatch(theme):
        raise BrandError(
            f"SUPERSET_BRAND_INVALID: theme {theme!r} must be a lowercase identifier"
        )
    config_path = root / "themes" / theme / "config.json"
    try:
        config = json.loads(config_path.read_text(encoding="utf-8"))
    except OSError as exc:
        raise BrandError(f"SUPERSET_BRAND_MISSING: cannot read {config_path}: {exc}") from exc
    except json.JSONDecodeError as exc:
        raise BrandError(
            f"SUPERSET_BRAND_INVALID: {config_path} is not valid JSON: {exc}"
        ) from exc
    if not isinstance(config, dict):
        raise BrandError(f"SUPERSET_BRAND_INVALID: {config_path} must contain a mapping")

    name = config.get("theme")
    if not isinstance(name, str) or not _THEME_NAME.fullmatch(name):
        raise BrandError(
            f"SUPERSET_BRAND_INVALID: {config_path} theme must be a lowercase identifier"
        )
    app_name = config.get("appName")
    if not isinstance(app_name, str) or not app_name.strip():
        raise BrandError(
            f"SUPERSET_BRAND_INVALID: {config_path} appName must be a non-empty string"
        )
    logos = config.get("logos")
    if not isinstance(logos, dict):
        raise BrandError(f"SUPERSET_BRAND_INVALID: {config_path} logos must be a mapping")

    public_dir = root / "public"
    css_path = public_dir / "themes" / f"{name}-theme.css"
    try:
        css = css_path.read_text(encoding="utf-8")
    except OSError as exc:
        raise BrandError(f"SUPERSET_BRAND_MISSING: cannot read {css_path}: {exc}") from exc

    return {
        "name": name,
        "app_name": app_name.strip(),
        "colors": parse_theme_colors(css),
        "logo": resolve_logo(logos.get("main"), "main", public_dir),
        "favicon": resolve_logo(logos.get("favicon"), "favicon", public_dir),
    }


def build_tokens(brand: dict[str, Any]) -> dict[str, Any]:
    """Theme tokens that override Superset's defaults for this brand."""
    colors = brand["colors"]
    tokens: dict[str, Any] = {
        "brandAppName": brand["app_name"],
        "brandLogoAlt": brand["app_name"],
        "brandLogoUrl": "/brand/logo",
        "colorPrimary": colors["primary"],
        "colorLink": colors["primary"],
    }
    for token, key in _SEMANTIC_TOKENS:
        if key in colors:
            tokens[token] = colors[key]
    return tokens


def build_themes(
    brand: dict[str, Any], upstream_default: dict[str, Any]
) -> tuple[dict[str, Any], dict[str, Any]]:
    """THEME_DEFAULT and THEME_DARK: the upstream tokens with the brand on top."""
    tokens = {**dict(upstream_default.get("token") or {}), **build_tokens(brand)}
    default = {**upstream_default, "token": tokens, "algorithm": "default"}
    dark = {
        **default,
        "token": {**tokens, "colorEditorSelection": "#5c4d1a"},
        "algorithm": "dark",
    }
    return default, dark


def _distinct(values: list) -> list[str]:
    seen: list[str] = []
    for value in values:
        if value and value not in seen:
            seen.append(value)
    return seen


def build_color_schemes(brand: dict[str, Any]) -> tuple[list[dict], list[dict]]:
    """Chart palettes from the theme ramps: one categorical, one sequential."""
    colors = brand["colors"]
    categorical = [
        {
            "id": brand["name"],
            "label": brand["app_name"],
            "description": f"{brand['app_name']} brand palette",
            "isDefault": True,
            "colors": _distinct([colors.get(key) for key in _CATEGORICAL_ORDER]),
        }
    ]
    ramp = _distinct([colors.get(f"primary-{step}") for step in _SEQUENTIAL_STEPS])
    sequential: list[dict] = []
    if len(ramp) >= 2:
        sequential.append(
            {
                "id": f"{brand['name']}_primary",
                "label": f"{brand['app_name']} primary",
                "description": f"{brand['app_name']} primary ramp",
                "isDiverging": False,
                "colors": ramp,
            }
        )
    return categorical, sequential


def favicons(brand: dict[str, Any]) -> list[dict[str, str]]:
    """FAVICONS entry; the type matters because Superset assumes PNG."""
    return [{"href": "/brand/favicon", "type": LOGO_TYPES[brand["favicon"].suffix.lower()]}]

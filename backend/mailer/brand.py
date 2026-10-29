"""The deployment's brand for the emails the backend sends.

The portal, the Keycloak login and Superset brand themselves from the theme
the manifest picks (deployment.theme, published as NEXT_PUBLIC_FRONTEND_THEME);
the emails must look like the same product, so they carry no name, colours or
logo of their own. The image carries every published portal theme at
/brand, in the layout Superset reads
(superset/config/brand_theme.py):

    <root>/themes/<name>/config.json        frontend/themes/<name>/config.json
    <root>/public/themes/<name>-theme.css   frontend/public/themes/<name>-theme.css
    <root>/public/<logos.email>             the PNG under frontend/public/

BACKEND_BRAND_THEME (NEXT_PUBLIC_FRONTEND_THEME) picks this
deployment's. Outside a container, frontend/ is the root, so
runserver sees the committed themes. A missing or malformed input
raises BrandError, so an email fails to send rather than go out with another
deployment's brand.
"""

import functools
import json
import os
import re
import struct
from dataclasses import dataclass
from email.mime.image import MIMEImage
from pathlib import Path
from typing import Any

_BACKEND_DIR = Path(__file__).resolve().parents[1]
BRAND_ROOT = Path(os.environ.get("BACKEND_BRAND_ROOT") or _BACKEND_DIR.parent / "frontend")
DEFAULT_THEME = "speedymesh"

LOGO_CID = "brand_logo"
# The logo is drawn at this height, or narrower when that would exceed the width.
_LOGO_HEIGHT = 36
_LOGO_MAX_WIDTH = 200
_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"

_COLOR_TOKEN = re.compile(r"--color-([a-z0-9-]+)\s*:\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s*;")
_THEME_NAME = re.compile(r"[a-z0-9]+(?:[._-][a-z0-9]+)*")
# The theme.css tokens the templates use, exposed with underscores (primary_50).
_TOKENS = (
    "primary",
    "primary-50",
    "primary-100",
    "primary-700",
    "primary-900",
    "app-bg",
    "fg",
    "border",
    "danger",
)


class BrandError(RuntimeError):
    """The theme cannot brand the emails; the caller does not send them."""


@dataclass(frozen=True)
class EmailBrand:
    app_name: str
    colors: dict[str, str]
    logo: bytes
    logo_width: int
    logo_height: int

    def context(self) -> dict[str, Any]:
        """What a template reads as ``brand``: the name, the logo and the colour tokens."""
        return {
            "app_name": self.app_name,
            "logo_src": f"cid:{LOGO_CID}",
            "logo_width": self.logo_width,
            "logo_height": self.logo_height,
            **self.colors,
        }

    def logo_part(self) -> MIMEImage:
        """The logo as an inline part, so ``cid:`` resolves in the client.

        Inline CID rather than a base64 data URI, because Gmail and most webmail
        clients refuse to render data: image URIs.
        """
        image = MIMEImage(self.logo, "png")
        image.add_header("Content-ID", f"<{LOGO_CID}>")
        image.add_header("Content-Disposition", "inline", filename="logo.png")
        return image


def parse_theme_colors(css: str) -> dict[str, str]:
    """Return {token: '#rrggbb'} for every --color-* token the templates use."""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.DOTALL)
    found: dict[str, str] = {}
    for match in _COLOR_TOKEN.finditer(css):
        name, *channels = match.groups()
        values = [int(channel) for channel in channels]
        if max(values) > 255:
            raise BrandError(f"EMAIL_BRAND_INVALID: --color-{name} has a channel above 255")
        found[name] = "#{:02x}{:02x}{:02x}".format(*values)
    missing = [token for token in _TOKENS if token not in found]
    if missing:
        raise BrandError(
            "EMAIL_BRAND_INVALID: theme.css defines no " + ", ".join(f"--color-{token}" for token in missing)
        )
    return {token.replace("-", "_"): found[token] for token in _TOKENS}


def logo_size(png: bytes) -> tuple[int, int]:
    """The (width, height) to draw a PNG at, keeping its aspect ratio."""
    if png[:8] != _PNG_SIGNATURE or png[12:16] != b"IHDR":
        raise BrandError("EMAIL_BRAND_INVALID: logos.email is not a PNG")
    width, height = struct.unpack(">II", png[16:24])
    if not width or not height:
        raise BrandError("EMAIL_BRAND_INVALID: logos.email has no size")
    scaled_width = round(width * _LOGO_HEIGHT / height)
    if scaled_width <= _LOGO_MAX_WIDTH:
        return scaled_width, _LOGO_HEIGHT
    return _LOGO_MAX_WIDTH, max(1, round(height * _LOGO_MAX_WIDTH / width))


def _read_logo(web_path: Any, public_dir: Path) -> bytes:
    if not isinstance(web_path, str) or not web_path.startswith("/") or "\\" in web_path:
        raise BrandError("EMAIL_BRAND_INVALID: logos.email must be an absolute web path")
    public_root = public_dir.resolve()
    candidate = (public_root / web_path.lstrip("/")).resolve()
    if public_root not in candidate.parents:
        raise BrandError(f"EMAIL_BRAND_INVALID: logos.email {web_path!r} escapes the public directory")
    try:
        return candidate.read_bytes()
    except OSError as exc:
        raise BrandError(f"EMAIL_BRAND_MISSING: cannot read logos.email {web_path!r}: {exc}") from exc


def load_brand(root: Path, theme: Any) -> EmailBrand:
    """Read theme ``theme``'s config.json, theme.css and email logo below ``root``."""
    if not isinstance(theme, str) or not _THEME_NAME.fullmatch(theme):
        raise BrandError(f"EMAIL_BRAND_INVALID: theme {theme!r} must be a lowercase identifier")
    config_path = root / "themes" / theme / "config.json"
    try:
        config = json.loads(config_path.read_text(encoding="utf-8"))
    except OSError as exc:
        raise BrandError(f"EMAIL_BRAND_MISSING: cannot read {config_path}: {exc}") from exc
    except json.JSONDecodeError as exc:
        raise BrandError(f"EMAIL_BRAND_INVALID: {config_path} is not valid JSON: {exc}") from exc
    if not isinstance(config, dict):
        raise BrandError(f"EMAIL_BRAND_INVALID: {config_path} must contain a mapping")

    name = config.get("theme")
    if not isinstance(name, str) or not _THEME_NAME.fullmatch(name):
        raise BrandError(f"EMAIL_BRAND_INVALID: {config_path} theme must be a lowercase identifier")
    app_name = config.get("appName")
    if not isinstance(app_name, str) or not app_name.strip():
        raise BrandError(f"EMAIL_BRAND_INVALID: {config_path} appName must be a non-empty string")
    logos = config.get("logos")
    if not isinstance(logos, dict):
        raise BrandError(f"EMAIL_BRAND_INVALID: {config_path} logos must be a mapping")

    public_dir = root / "public"
    css_path = public_dir / "themes" / f"{name}-theme.css"
    try:
        css = css_path.read_text(encoding="utf-8")
    except OSError as exc:
        raise BrandError(f"EMAIL_BRAND_MISSING: cannot read {css_path}: {exc}") from exc

    logo = _read_logo(logos.get("email"), public_dir)
    width, height = logo_size(logo)
    return EmailBrand(
        app_name=app_name.strip(),
        colors=parse_theme_colors(css),
        logo=logo,
        logo_width=width,
        logo_height=height,
    )


@functools.cache
def email_brand() -> EmailBrand:
    """This deployment's brand, read once per process."""
    return load_brand(BRAND_ROOT, os.environ.get("BACKEND_BRAND_THEME") or DEFAULT_THEME)

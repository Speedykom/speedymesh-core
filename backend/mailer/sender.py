import logging
import os
from datetime import datetime
from email.mime.image import MIMEImage

from django.core.mail import EmailMessage
from jinja2 import Template

from core.settings import EMAIL_HOST_USER

logger = logging.getLogger(__name__)

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Matches the realm's supportedLocales (keycloak/realm/realm.json: ["en", "fr"]).
_LANGUAGES = ("EN", "FR")

_SUBJECTS = {
    "EN": "Reset your SpeedyMesh password",
    "FR": "Réinitialisez votre mot de passe SpeedyMesh",
}

# Navy accent on the rule under the logo, matching the team-scoped invitation.
_ACCENT_COLOR = "#1a3a5c"


def _resolve_language(language: str | None) -> str:
    """Normalise a locale to a template suffix.

    Keycloak hands back whatever the user picked, which may be region-qualified
    ("fr-FR") or a locale we have no copy for; both fall back to English.
    """
    if not language:
        return "EN"
    key = language.replace("_", "-").split("-")[0].upper()
    return key if key in _LANGUAGES else "EN"


def _user_language(user: dict) -> str | None:
    """Read the language the user picked in Keycloak.

    Realm internationalisation stores it under the `locale` user attribute, and
    Keycloak returns attribute values as lists. Absent when the user never chose
    one, in which case we fall back to English.
    """
    locales = (user.get("attributes") or {}).get("locale")
    if isinstance(locales, list):
        return locales[0] if locales else None
    return locales


def SendMail(
    subject: str | None,
    user: dict,
    redirectUri: str,
    expiry_minutes: int = 30,
    language: str | None = None,
):
    email = user.get("email")
    if not email:
        return

    lang = _resolve_language(language or _user_language(user))
    template_file = os.path.join(_BACKEND_DIR, "email_templates", f"reset_password_{lang}.jinja.html")

    # The logo is sent as an inline CID attachment rather than a base64 data URI,
    # because Gmail and most webmail clients refuse to render data: image URIs.
    logo_bytes = b""
    logo_cid = "speedymesh_logo"
    logo_path = os.path.join(_BACKEND_DIR, "email_templates", "logo.png")
    if os.path.exists(logo_path):
        with open(logo_path, "rb") as lf:
            logo_bytes = lf.read()

    with open(template_file) as f:
        body = Template(f.read(), autoescape=True).render(
            name=user.get("firstName", "User"),
            user_email=email,
            reset_link=redirectUri,
            logo_src=f"cid:{logo_cid}",
            accent_color=_ACCENT_COLOR,
            expires_minutes=expiry_minutes,
            current_year=datetime.now().year,
        )

    msg = EmailMessage(
        # Fall back to the localised subject so it can't disagree with the body.
        subject=subject or _SUBJECTS[lang],
        body=body,
        from_email=EMAIL_HOST_USER,
        to=[email],
    )
    msg.content_subtype = "html"

    if logo_bytes:
        # Embed the logo as a related inline part so `cid:` resolves in the client.
        msg.mixed_subtype = "related"
        img = MIMEImage(logo_bytes, "png")
        img.add_header("Content-ID", f"<{logo_cid}>")
        img.add_header("Content-Disposition", "inline", filename="logo.png")
        msg.attach(img)

    try:
        msg.send(fail_silently=False)
    except Exception:
        logger.exception("Failed to send the password reset email to %s", email)
        raise

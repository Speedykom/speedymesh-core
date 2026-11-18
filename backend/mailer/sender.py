import logging
import os
from datetime import datetime

from django.core.mail import EmailMessage
from jinja2 import Template

from core.settings import DEFAULT_FROM_EMAIL
from mailer.brand import email_brand

logger = logging.getLogger(__name__)

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Matches the realm's supportedLocales (keycloak/realm/realm.json: ["en", "fr"]).
_LANGUAGES = ("EN", "FR")

_SUBJECTS = {
    "EN": "Reset your {app_name} password",
    "FR": "Réinitialisez votre mot de passe {app_name}",
}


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
    brand = email_brand()

    with open(template_file) as f:
        body = Template(f.read(), autoescape=True).render(
            name=user.get("firstName", "User"),
            user_email=email,
            reset_link=redirectUri,
            brand=brand.context(),
            # The darker brand shade, matching the team-scoped invitation.
            accent_color=brand.colors["primary_900"],
            expires_minutes=expiry_minutes,
            current_year=datetime.now().year,
        )

    msg = EmailMessage(
        # Fall back to the localised subject so it can't disagree with the body.
        subject=subject or _SUBJECTS[lang].format(app_name=brand.app_name),
        body=body,
        from_email=DEFAULT_FROM_EMAIL,
        to=[email],
    )
    msg.content_subtype = "html"
    msg.mixed_subtype = "related"
    msg.attach(brand.logo_part())

    try:
        msg.send(fail_silently=False)
    except Exception as error:
        # Not logger.exception: SMTP errors carry the full recipient address.
        logger.error("Failed to send the password reset email error_type=%s", type(error).__name__)
        raise

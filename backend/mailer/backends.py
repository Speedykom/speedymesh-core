"""The one way the backend hands mail to a server (SPEED-1949).

Every mail the backend sends - invitations, password reset, the access request
mails - goes through Django's mail API, and Django sends it with this backend
(``EMAIL_BACKEND`` in core/settings.py). Host, port and encryption come from the
deployment's MAIL_* keys and nothing else: there is no default server.

A deployment whose keys are missing or invalid sends nothing. The backend
refuses before it opens a socket and logs which keys are wrong - their names
only, never their values and never anything about the message, so no recipient
address reaches the log.
"""

import logging

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.core.mail.backends.smtp import EmailBackend

from mailer.addresses import is_mail_address

logger = logging.getLogger(__name__)

# tls: STARTTLS on a plain connection (usually port 587).
# ssl: TLS from the first byte (usually port 465).
# none: no encryption, for a relay that needs no login; refused with a password.
ENCRYPTION_MODES = ("tls", "ssl", "none")


class MailNotConfigured(ImproperlyConfigured):
    """Raised instead of sending when the deployment's mail settings are incomplete."""


def mail_settings_problems():
    """Return the names of the MAIL_* keys that stop this deployment from sending.

    An empty list means it can send. Only key names are returned, so the result
    is safe to log.
    """
    problems = []
    if not settings.EMAIL_HOST:
        problems.append("MAIL_HOST")
    port = settings.EMAIL_PORT
    if not isinstance(port, int) or not 0 < port < 65536:
        problems.append("MAIL_PORT")
    encryption = settings.MAIL_ENCRYPTION
    if encryption not in ENCRYPTION_MODES or (encryption == "none" and settings.EMAIL_HOST_PASSWORD):
        # A password never crosses an unencrypted connection.
        problems.append("MAIL_ENCRYPTION")
    if not settings.EMAIL_HOST_USER:
        problems.append("MAIL_USER")
    if not is_mail_address(getattr(settings, "MAIL_FROM_ADDRESS", settings.EMAIL_HOST_USER)):
        # The sender every mail goes out from. Without MAIL_FROM_ADDRESS it is
        # the login, and a login that is a token (Postmark) must never become
        # the From address, so anything that is not an address is refused.
        problems.append("MAIL_FROM_ADDRESS")
    return problems


class ConfiguredSMTPBackend(EmailBackend):
    """Django's SMTP backend, which refuses to connect unless the deployment configured a mail server."""

    def open(self):
        problems = mail_settings_problems()
        if problems:
            logger.error(
                "Outgoing mail is not configured, nothing was sent. Missing or invalid: %s",
                ", ".join(problems),
            )
            if self.fail_silently:
                # send_messages reads None as "could not open" and sends nothing.
                return None
            raise MailNotConfigured(f"Outgoing mail is not configured. Missing or invalid: {', '.join(problems)}")
        return super().open()

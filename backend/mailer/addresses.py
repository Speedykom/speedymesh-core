"""The one rule for "is this a mail address", shared by core.settings and mailer.backends.

No Django imports: core.settings reads it while the settings load.
"""


def is_mail_address(value):
    """True for something shaped like local@domain, with no spaces.

    Only the shape is checked: enough to tell an address from a token or an
    empty value, without guessing at what the mail server accepts.
    """
    if not isinstance(value, str) or not value or any(c.isspace() for c in value):
        return False
    local, at, domain = value.rpartition("@")
    return bool(at and local and domain)

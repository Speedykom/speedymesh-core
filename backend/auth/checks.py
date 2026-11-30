from django.core.checks import Error, register

from utils.env_configs import PASSWORD_RESET_SIGNING_KEY

# HS256 needs a key of at least 32 bytes (RFC 7518, section 3.2).
PASSWORD_RESET_SIGNING_KEY_MIN_BYTES = 32


def password_reset_signing_key_is_valid(key) -> bool:
    return isinstance(key, str) and len(key.encode()) >= PASSWORD_RESET_SIGNING_KEY_MIN_BYTES


# A deployment check: backend/entrypoint.sh runs it before the backend starts. Not a default
# check, because workers on the backend image run without the key (run_dataspace_transfer_worker).
@register("password_reset", deploy=True)
def check_password_reset_signing_key(app_configs, **kwargs):
    if password_reset_signing_key_is_valid(PASSWORD_RESET_SIGNING_KEY):
        return []
    return [
        Error(
            "PASSWORD_RESET_SIGNING_KEY is missing or shorter than 32 bytes, so password reset links cannot be signed.",
            hint="Set BACKEND_PASSWORD_RESET_SIGNING_KEY, for example with: openssl rand -hex 32",
            id="auth.E001",
        )
    ]

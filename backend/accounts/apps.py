from django.apps import AppConfig


class AccountsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "accounts"

    def ready(self):
        # Registers the password reset key check (auth is not an app of its own).
        from auth import checks  # noqa: F401

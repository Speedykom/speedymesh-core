from django.apps import AppConfig


class DataspaceConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "dataspace"

    def ready(self):
        # Register the system checks and the connector-scope audit receivers (SPEED-1288).
        from . import checks, signals  # noqa: F401

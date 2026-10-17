from django.apps import AppConfig


class DataspaceConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "dataspace"

    def ready(self):
        from . import checks  # noqa: F401  (registers the system checks)

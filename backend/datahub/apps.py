from django.apps import AppConfig


class DatahubConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "datahub"

    def ready(self) -> None:
        # The app is installed only when DATAHUB_ENABLED is set, so this is
        # the gate: with the module off, the core hook has no handler and the
        # search endpoint has the ORM provider alone.
        from core import hooks, search_providers

        from . import emitters
        from .search_provider import DataHubProvider

        hooks.register(emitters.handle)
        search_providers.register(DataHubProvider())

from django.apps import AppConfig


class SearchConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "search"

    def ready(self) -> None:
        # The ORM provider is what every deployment has; an optional module
        # registers a better one from its own ready() and is asked first.
        from core import search_providers

        from .orm import OrmProvider

        search_providers.register(OrmProvider())

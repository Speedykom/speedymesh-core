from django.apps import AppConfig


class DataproductConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "data_product"

    def ready(self):
        import data_product.signals  # noqa: F401

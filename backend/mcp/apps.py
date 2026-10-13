from django.apps import AppConfig


class McpConfig(AppConfig):
    name = "mcp"
    verbose_name = "MCP OAuth facade"

    def ready(self):
        from .checks import check_settings

        check_settings()

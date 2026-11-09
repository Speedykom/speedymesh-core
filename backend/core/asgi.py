"""
ASGI config for core project.

It exposes the ASGI callable as a module-level variable named ``application``.

For more information on this file, see
https://docs.djangoproject.com/en/4.2/howto/deployment/asgi/
"""

import os

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "core.settings")

from channels.routing import ProtocolTypeRouter, URLRouter
from channels.security.websocket import OriginValidator
from django.conf import settings
from django.core.asgi import get_asgi_application
from django.core.exceptions import ImproperlyConfigured

django_asgi_app = get_asgi_application()

# Must be imported after get_asgi_application() so Django apps are populated
# before routing pulls in consumers that touch models.
from core.routing import websocket_urlpatterns  # noqa: E402

if os.getenv("BACKEND_DEBUGPY") == "1":
    if not settings.DEBUG:
        raise ImproperlyConfigured("BACKEND_DEBUGPY requires DEBUG=True")
    import debugpy

    # This listener has no authentication; enable it only on a developer laptop.
    debugpy.listen(("0.0.0.0", 5678))

application = ProtocolTypeRouter(
    {
        "http": django_asgi_app,
        "websocket": OriginValidator(URLRouter(websocket_urlpatterns), settings.CORS_ALLOWED_ORIGINS),
    }
)

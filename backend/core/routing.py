from django.urls import re_path

from core.consumers import Consumer

websocket_urlpatterns = [
    re_path(r"^ws/(?P<user_id>[\w-]+)/$", Consumer.as_asgi()),
]

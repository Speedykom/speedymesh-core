from django.urls import re_path
from hop.consumers import HopConsumer

websocket_urlpatterns = [
    re_path(r'^ws/hop/(?P<user_id>[\w-]+)/$', HopConsumer.as_asgi()),
]

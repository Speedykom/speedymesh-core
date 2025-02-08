from django.urls import re_path
from hop.consumers import HopQueueConsumer, HopUserInstanceConsumer

websocket_urlpatterns = [
    re_path(r'^ws/hop/queue/(?P<user_id>[\w-]+)/$', HopQueueConsumer.as_asgi()),
    re_path(r'^ws/hop/instance/(?P<user_id>[\w-]+)/$', HopUserInstanceConsumer.as_asgi()),
]

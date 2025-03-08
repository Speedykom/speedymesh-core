from django.urls import path
from .views import NotificationViewSet

notifications = NotificationViewSet.as_view({
    'get': 'list',
})

urlpatterns = [
    path('', notifications, name='notification-list')
]

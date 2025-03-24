from django.urls import path
from .views import NotificationViewSet

notifications = NotificationViewSet.as_view({
    'get': 'list',
})

urlpatterns = [
    path('', notifications, name='notification-list'),
    path('<uuid:pk>/mark-read/',
         NotificationViewSet.as_view({'post': 'mark_read'}),
         name='notification-mark-read'),
    path('<uuid:pk>/clear/',
         NotificationViewSet.as_view({'delete': 'clear'}),
         name='notification-clear'),
    path('mark-all-read/',
         NotificationViewSet.as_view({'post': 'mark_all_read'}),
         name='notification-mark-all-read'),
    path('clear/',
         NotificationViewSet.as_view({'delete': 'clear_all'}),
         name='notification-clear-all'),
    path('unread-count/',
         NotificationViewSet.as_view({'get': 'unread_count'}),
         name='notification-unread-count'),
]

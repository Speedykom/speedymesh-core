from .base import BaseHandler
from notification.models import Notification
from django.utils import timezone
from channels.layers import get_channel_layer

class NotificationHandler(BaseHandler):
    def __init__(self, consumer=None, user_id=None):
        """Initialize with optional consumer. If no consumer, use channel_layer directly"""
        if not consumer:
            self.channel_layer = get_channel_layer()
            self.user_id = user_id
        else:
            super().__init__(consumer)

    async def handle_read(self, payload):
        notification_id = payload.get('notification_id')
        try:
            notification = await self.get_notification(notification_id)
            if notification and notification.user_id == self.user_id:
                notification.read = True
                await self.save_notification(notification)
        except Notification.DoesNotExist:
            pass

    async def handle_clear(self, payload):
        await Notification.objects.filter(
            user_id=self.user_id,
            deleted_at__isnull=True
        ).aupdate(deleted_at=timezone.now())

    async def broadcast(self, message, title=None, notification_type='INFO'):
        """Create and broadcast a notification"""
        notification = await self.create_notification(
            title or 'New Notification',
            message,
            notification_type
        )        
        await self.channel_layer.group_send(
            f'user_{self.user_id}',
            {
                'type': 'broadcast_message',
                'message': {
                    'type': 'NOTIFICATION',
                    'id': str(notification.id),
                    'title': notification.title,
                    'message': notification.message,
                    'created_at': notification.created_at.isoformat()
                }
            }
        )
        return notification

    async def create_notification(self, title, message, notification_type):
        notification = await Notification.objects.acreate(
            user_id=self.user_id,
            title=title,
            message=message,
            type=notification_type,
            created_at=timezone.now()
        )
        return notification

    async def get_notification(self, notification_id):
        return await Notification.objects.aget(id=notification_id)

    async def save_notification(self, notification):
        await notification.asave()

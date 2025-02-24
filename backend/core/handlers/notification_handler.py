from .base import BaseHandler

class NotificationHandler(BaseHandler):
    async def handle_notification_read(self, payload):
        notification_id = payload.get('notification_id')
        # Add logic to mark notification as read
        
    async def handle_notification_delete(self, payload):
        notification_id = payload.get('notification_id')
        # Add logic to delete notification

    async def handle_notification_subscribe(self, payload):
        topic = payload.get('topic')
        await self.channel_layer.group_add(
            f'topic_{topic}',
            self.consumer.channel_name
        )

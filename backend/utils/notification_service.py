import asyncio
from core.handlers.notification_handler import NotificationHandler
import threading

class NotificationService:
    def __init__(self):
        self.handler = NotificationHandler()

    async def notify_user(self, user_id, message, title=None, notification_type='INFO', metadata=None):
        """Send a notification to a specific user asynchronously"""
        self.handler.user_id = str(user_id.get('id', '')) if isinstance(user_id, dict) else str(user_id)
        title = str(title)[:255] if title else 'New Notification'
        
        notification = await self.handler.broadcast(
            message=message,
            title=title,
            notification_type=notification_type,
            metadata=metadata
        )
        return notification

    def notify_user_sync(self, user_id, message, title=None, notification_type=None, metadata=None):
        """
        Synchronous wrapper that runs the async notification in a background thread
        Sends a notification to a specific user
        
        Args:
            user_id: The ID of the user to notify
            message: The notification message
            title: Optional title for the notification
            notification_type: Type of notification (default: 'INFO')
            metadata: Optional metadata payload (e.g., i18n keys/params)
        """
        notification_type = notification_type or "INFO"
        
        def run_async():
            async def async_notify():
                await self.notify_user(user_id, message, title, notification_type, metadata)

            loop = asyncio.new_event_loop()
            asyncio.set_event_loop(loop)
            try:
                loop.run_until_complete(async_notify())
            finally:
                loop.close()

        thread = threading.Thread(target=run_async)
        thread.daemon = True
        thread.start()

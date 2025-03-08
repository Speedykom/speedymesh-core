from core.handlers.notification_handler import NotificationHandler

class NotificationService:
    def __init__(self):
        """Initialize NotificationService"""
        self.handler = NotificationHandler()

    async def notify_user(self, user_id, message, title=None, notification_type='INFO'):
        """
        Send a notification to a specific user
        
        Args:
            user_id: The ID of the user to notify
            message: The notification message
            title: Optional title for the notification
            notification_type: Type of notification (default: 'INFO')
        """
        self.handler.user_id = user_id
        notification = await self.handler.broadcast(
            message=message,
            title=title,
            notification_type=notification_type
        )
        return notification

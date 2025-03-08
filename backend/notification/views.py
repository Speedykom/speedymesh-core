from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from .models import Notification
from utils.keycloak_auth import get_current_user

class NotificationViewSet(viewsets.ViewSet):
    def list(self, request):
        """Get user's notifications with pagination"""
        current_user = get_current_user(request)
        user_id = current_user['id']
        
        notifications = Notification.objects.filter(
            user_id=user_id
        ).order_by('-created_at')

        return Response({
            'notifications': [
                {
                    'id': str(n.id),
                    'title': n.title,
                    'message': n.message,
                    'type': n.type,
                    'read': n.read,
                    'created_at': n.created_at.isoformat(),
                    'metadata': n.metadata
                } for n in notifications
            ],
        })

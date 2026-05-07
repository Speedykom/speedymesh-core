from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from .models import Notification
from utils.keycloak_auth import get_current_user


def _get_user_or_401(request):
    current_user = get_current_user(request)
    if current_user is None:
        return None, Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)
    return current_user, None


class NotificationViewSet(viewsets.ViewSet):
    def list(self, request):
        """Get user's notifications with pagination"""
        current_user, err = _get_user_or_401(request)
        if err:
            return err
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

    @action(detail=True, methods=['post'])
    def mark_read(self, request, pk=None):
        """Mark a notification as read"""
        current_user, err = _get_user_or_401(request)
        if err:
            return err
        try:
            notification = Notification.objects.get(
                id=pk, 
                user_id=current_user['id']
            )
            notification.read = True
            notification.save()
            return Response(status=status.HTTP_204_NO_CONTENT)
        except Notification.DoesNotExist:
            return Response(
                {'error': 'Notification not found'}, 
                status=status.HTTP_404_NOT_FOUND
            )

    @action(detail=False, methods=['post'])
    def mark_all_read(self, request):
        """Mark all notifications as read"""
        current_user, err = _get_user_or_401(request)
        if err:
            return err
        Notification.objects.filter(
            user_id=current_user['id'],
            read=False
        ).update(read=True)
        return Response(status=status.HTTP_204_NO_CONTENT)
    
    @action(detail=True, methods=['delete'])
    def clear(self, request, pk=None):
        """Deletes a notification"""
        current_user, err = _get_user_or_401(request)
        if err:
            return err
        try:
            notification = Notification.objects.get(
                id=pk, 
                user_id=current_user['id']
            )
            notification.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        except Notification.DoesNotExist:
            return Response(
                {'error': 'Notification not found'},
                status=status.HTTP_404_NOT_FOUND
            )

    @action(detail=False, methods=['delete'])
    def clear_all(self, request):
        """Delete all notifications"""
        current_user, err = _get_user_or_401(request)
        if err:
            return err
        Notification.objects.filter(user_id=current_user['id']).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=False, methods=['get'])
    def unread_count(self, request):
        """Get count of unread notifications"""
        current_user, err = _get_user_or_401(request)
        if err:
            return err
        count = Notification.objects.filter(
            user_id=current_user['id'],
            read=False
        ).count()
        return Response({'count': count})

from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from .models import Notification
from utils.keycloak_auth import get_current_user
from drf_yasg.utils import swagger_auto_schema
from drf_yasg import openapi


def _get_user_or_401(request):
    current_user = get_current_user(request)
    if current_user is None:
        return None, Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)
    return current_user, None


class NotificationViewSet(viewsets.ViewSet):
    keycloak_scopes = {
        "GET": "user:read",
        "POST": "user:update",
        "DELETE": "user:update",
    }

    @swagger_auto_schema(
        operation_summary="List notifications",
        operation_description="Returns all notifications for the current user, ordered by creation date (newest first).",
        tags=["Notifications"],
        responses={200: openapi.Response(description="List of notifications")},
    )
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

    @swagger_auto_schema(
        operation_summary="Mark a notification as read",
        operation_description="Marks the specified notification as read for the current user.",
        tags=["Notifications"],
        responses={
            204: "Marked as read",
            401: "Not authenticated",
            404: "Notification not found",
        },
    )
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

    @swagger_auto_schema(
        operation_summary="Mark all notifications as read",
        operation_description="Marks all of the current user's notifications as read.",
        tags=["Notifications"],
        responses={204: "All notifications marked as read", 401: "Not authenticated"},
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
    
    @swagger_auto_schema(
        operation_summary="Delete a notification",
        operation_description="Deletes a specific notification for the current user.",
        tags=["Notifications"],
        responses={
            204: "Deleted",
            401: "Not authenticated",
            404: "Notification not found",
        },
    )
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

    @swagger_auto_schema(
        operation_summary="Delete all notifications",
        operation_description="Deletes all notifications for the current user.",
        tags=["Notifications"],
        responses={204: "All notifications deleted", 401: "Not authenticated"},
    )
    @action(detail=False, methods=['delete'])
    def clear_all(self, request):
        """Delete all notifications"""
        current_user, err = _get_user_or_401(request)
        if err:
            return err
        Notification.objects.filter(user_id=current_user['id']).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @swagger_auto_schema(
        operation_summary="Get unread notification count",
        tags=["Notifications"],
        responses={200: openapi.Response(description="Unread count")},
    )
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

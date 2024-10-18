from rest_framework import viewsets, status
from rest_framework.response import Response
from .models import Tag
from .serializers import TagSerializer 
from rest_framework.decorators import action

class TagViewSet(viewsets.ViewSet):
    """
    ViewSet for managing Tag objects.
    """

    TAGS_LIST = [
        'bug',
        'documentation',
        'duplicate',
        'enhancement',
        'feature',
        'good first issue',
        'help wanted',
        'invalid'
    ]

    @action(detail=False, methods=['get'], url_path='tags')
    def list_tags(self, request):
        """Return a list of available tags for selection."""
        return Response({"tags": self.TAGS_LIST}, status=status.HTTP_200_OK)

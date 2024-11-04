from rest_framework import viewsets, status
from rest_framework.response import Response
from .models import Tag
from .serializers import TagSerializer 
from rest_framework.decorators import action

class TagViewSet(viewsets.ViewSet):
    """
    ViewSet for managing Tag objects.
    """

    TAGS_LIST = ['healthcare', 'analytics', 'public health']

    @action(detail=False, methods=['get'], url_path='tags')
    def list_tags(self, request):
        """Return a list of available tags for selection."""
        return Response({"tags": self.TAGS_LIST}, status=status.HTTP_200_OK)
    

    @action(detail=False, methods=['post'], url_path='tags')
    def create(self, request):
        serializer = TagSerializer(data=request.data)
        if serializer.is_valid():
            serializer.save()
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

from rest_framework import viewsets
from rest_framework.response import Response
from rest_framework import status
from .models import Tag
from .serializers import TagSerializer

class TagViewSet(viewsets.ViewSet):
  
    TAGS_LIST = ['healthcare', 'analytics', 'public health']

    def list_tags(self, request):
        return Response({"tags": self.TAGS_LIST}, status=status.HTTP_200_OK)

    def create(self, request):
        serializer = TagSerializer(data=request.data)
        if serializer.is_valid():
            serializer.save()
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

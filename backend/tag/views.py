from rest_framework import viewsets
from rest_framework.response import Response
from rest_framework import status
from .models import Tag
from .serializers import TagSerializer

class TagViewSet(viewsets.ViewSet):

    def list_tags(self, request):
        """
        Fetch all tags from the database, including both their names and IDs.
        """
        tags = Tag.objects.all().values("id", "name")
        return Response({"tags": list(tags)}, status=status.HTTP_200_OK)

    def create(self, request):
        """
        Allow creating new tags dynamically.
        """
        serializer = TagSerializer(data=request.data)
        if serializer.is_valid():
            serializer.save()
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

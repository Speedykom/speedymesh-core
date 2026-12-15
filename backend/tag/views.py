from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework import status, viewsets
from rest_framework.response import Response

from core import hooks

from .models import Tag
from .serializers import TagSerializer


class TagViewSet(viewsets.ViewSet):
    keycloak_scopes = {
        "GET": "data-product:read",
        "POST": "data-product:add",
    }

    @swagger_auto_schema(
        operation_summary="List all tags",
        operation_description="Returns all tags from the database including their IDs and names.",
        tags=["Tags"],
        responses={200: openapi.Response(description="List of tags")},
    )
    def list_tags(self, request):
        """
        Fetch all tags from the database, including both their names and IDs.
        """
        tags = Tag.objects.all().values("id", "name")
        return Response({"tags": list(tags)}, status=status.HTTP_200_OK)

    @swagger_auto_schema(
        operation_summary="Create a tag",
        operation_description="Creates a new tag. Tag names must be unique.",
        tags=["Tags"],
        request_body=TagSerializer,
        responses={
            201: TagSerializer(),
            400: "Validation error",
        },
    )
    def create(self, request):
        """
        Allow creating new tags dynamically.
        """
        # Names are unique in any case.
        name = str(request.data.get("name") or "").strip()
        if name and Tag.objects.filter(name__iexact=name).exists():
            return Response({"name": ["tag with this name already exists."]}, status=status.HTTP_400_BAD_REQUEST)
        serializer = TagSerializer(data=request.data)
        if serializer.is_valid():
            tag = serializer.save()
            hooks.metadata_changed_on_commit("tag", tag.id, "created")
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

from rest_framework import serializers
from rest_framework.views import APIView
from rest_framework.pagination import CursorPagination
from drf_yasg.utils import swagger_auto_schema
from drf_yasg import openapi

from .models import DataspacePublication


class DataspaceAssetSerializer(serializers.ModelSerializer):
    asset_id = serializers.UUIDField(read_only=True)
    asset_name = serializers.CharField(source="data_product.name")
    asset_description = serializers.JSONField(source="data_product.description")
    policy = serializers.CharField(source="policy_template_ref")
    publisher_did = serializers.SerializerMethodField()

    def get_publisher_did(self, obj):
        return obj.published_by.username if obj.published_by else None

    class Meta:
        model = DataspacePublication
        fields = [
            "asset_id",
            "asset_name",
            "asset_description",
            "policy",
            "publisher_did",
            "visibility",
            "published_at",
        ]


class DataspaceAssetCursorPagination(CursorPagination):
    page_size = 50
    ordering = "published_at"
    page_size_query_param = "page_size"


class DataspaceAssetsView(APIView):

    @swagger_auto_schema(
        operation_summary="List published dataspace assets",
        tags=["Dataspace"],
        operation_description=(
            "Returns all approved publications as dataspace assets. "
            "Filter by dataspace ID and paginate with cursors."
        ),
        manual_parameters=[
            openapi.Parameter(
                "dataspace",
                openapi.IN_QUERY,
                type=openapi.TYPE_STRING,
                required=False,
                description="Filter by dataspace ID",
            ),
        ],
        responses={200: openapi.Response("Paginated list of dataspace assets")},
    )
    def get(self, request):
        qs = (
            DataspacePublication.objects
            .filter(status=DataspacePublication.Status.APPROVED)
            .select_related("data_product", "published_by")
        )
        dataspace = request.query_params.get("dataspace")
        if dataspace:
            qs = qs.filter(dataspace_id=dataspace)

        paginator = DataspaceAssetCursorPagination()
        page = paginator.paginate_queryset(qs, request)
        serializer = DataspaceAssetSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)

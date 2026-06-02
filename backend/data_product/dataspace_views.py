from django.conf import settings
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView
from rest_framework.pagination import CursorPagination
from drf_yasg.utils import swagger_auto_schema
from drf_yasg import openapi

from .models import DataspacePublication


class DataspaceAssetSerializer(serializers.ModelSerializer):
    id = serializers.UUIDField(source="asset_id", read_only=True)
    title = serializers.CharField(source="data_product.name")
    policy_id = serializers.CharField(source="policy_template_ref")
    modified = serializers.DateTimeField(source="published_at")
    publisher_did = serializers.SerializerMethodField()
    participant_did = serializers.SerializerMethodField()
    operator_did = serializers.SerializerMethodField()

    def get_publisher_did(self, obj):
        # TODO(v1.1): resolve per-publisher DID from tenant config
        return settings.OPERATOR_DID

    def get_participant_did(self, obj):
        # TODO(v1.1): resolve per-participant DID; same as publisher in v1.0-draft
        return settings.OPERATOR_DID

    def get_operator_did(self, obj):
        # TODO(v1.1): resolve per-operator DID; same as publisher in v1.0-draft
        return settings.OPERATOR_DID

    class Meta:
        model = DataspacePublication
        fields = ["id", "title", "policy_id", "modified", "publisher_did", "participant_did", "operator_did"]


class DataspaceAssetCursorPagination(CursorPagination):
    page_size = 50
    ordering = ("-published_at", "asset_id")
    page_size_query_param = "page_size"


class DataspaceAssetsView(APIView):
    # TODO(connector-auth): replace with mTLS / TAT-signed token check — separate ticket
    permission_classes = [IsAuthenticated]

    @swagger_auto_schema(
        operation_summary="List published dataspace assets",
        tags=["Dataspace"],
        operation_description=(
            "Returns all approved, listed publications as dataspace assets. "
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
            .filter(
                status=DataspacePublication.Status.APPROVED,
                visibility=DataspacePublication.Visibility.LISTED,
            )
            .select_related("data_product", "published_by")
        )
        dataspace = request.query_params.get("dataspace")
        if dataspace:
            qs = qs.filter(dataspace_id=dataspace)

        paginator = DataspaceAssetCursorPagination()
        page = paginator.paginate_queryset(qs, request)
        serializer = DataspaceAssetSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)

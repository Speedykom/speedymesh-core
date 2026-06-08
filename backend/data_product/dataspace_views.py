from django.conf import settings
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView
from rest_framework.pagination import CursorPagination
from rest_framework.response import Response
from drf_yasg.utils import swagger_auto_schema
from drf_yasg import openapi

from .models import DataspacePublication

_DCAT_CONTEXT = {
    "dcat": "https://www.w3.org/ns/dcat#",
    "dct": "http://purl.org/dc/terms/",
    "odrl": "http://www.w3.org/ns/odrl/2/",
    "xsd": "http://www.w3.org/2001/XMLSchema#",
    "foaf": "http://xmlns.com/foaf/0.1/",
}

_PARQUET_FORMAT_IRI = "https://www.iana.org/assignments/media-types/application/vnd.apache.parquet"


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


class DataspaceAssetSelfDescriptionSerializer(serializers.ModelSerializer):
    def to_representation(self, pub):
        dp = pub.data_product
        desc = dp.description
        if isinstance(desc, dict):
            desc = desc.get("text", "")

        distributions = []
        for port in (dp.output_ports or []):
            contract_id = port.get("dataContractId")
            if contract_id:
                distributions.append({
                    "@type": "dcat:Distribution",
                    "dct:format": {"@id": _PARQUET_FORMAT_IRI},
                    "dcat:accessService": {"@id": f"urn:uuid:{contract_id}"},
                })

        doc = {
            "@context": _DCAT_CONTEXT,
            "@type": "dcat:Dataset",
            "@id": f"urn:uuid:{pub.asset_id}",
            "dct:title": dp.name,
            "dct:description": desc,
            "dct:issued": dp.creation_date.isoformat() if dp.creation_date else None,
            "dct:modified": dp.last_update.isoformat() if dp.last_update else None,
            "dcat:version": dp.version,
            "dcat:keyword": [t.name for t in dp.tags.all()],
            "dcat:theme": dp.domain.name if dp.domain_id else None,
            "dct:publisher": {
                "@type": "foaf:Agent",
                "@id": settings.OPERATOR_DID,
            },
            "dcat:distribution": distributions,
        }

        if pub.policy_template_ref:
            doc["odrl:hasPolicy"] = {"@id": pub.policy_template_ref}

        return doc

    class Meta:
        model = DataspacePublication
        fields = []


class DataspaceAssetDetailView(APIView):
    # TODO(connector-auth): replace with mTLS / TAT-signed token check — separate ticket
    permission_classes = [IsAuthenticated]

    @swagger_auto_schema(
        operation_summary="Get dataspace asset self-description",
        tags=["Dataspace"],
        operation_description=(
            "Returns the full DCAT v3 self-description of a published dataspace asset as JSON-LD. "
            "Returns 404 if the asset does not exist or is not approved and listed."
        ),
        responses={
            200: openapi.Response("DCAT v3 JSON-LD self-description"),
            404: openapi.Response("Asset not found or not published"),
        },
    )
    def get(self, request, asset_id):
        pub = get_object_or_404(
            DataspacePublication.objects
                .select_related("data_product", "data_product__domain", "published_by")
                .prefetch_related("data_product__tags"),
            asset_id=asset_id,
            status=DataspacePublication.Status.APPROVED,
            visibility=DataspacePublication.Visibility.LISTED,
        )
        serializer = DataspaceAssetSelfDescriptionSerializer(pub)
        return Response(serializer.data, content_type="application/ld+json")

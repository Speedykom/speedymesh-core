import uuid

from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError
from django.core.validators import URLValidator
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.views import APIView
from rest_framework.pagination import CursorPagination
from rest_framework.response import Response
from drf_yasg.utils import swagger_auto_schema
from drf_yasg import openapi

from .models import DataspacePublication, DataspaceTransfer

_DSPACE_CONTEXT = "https://w3id.org/dspace/2024/1/context.json"
_TERMINAL_STATES = frozenset({DataspaceTransfer.State.COMPLETED, DataspaceTransfer.State.TERMINATED})
_validate_url = URLValidator()


def _transfer_process_body(transfer):
    return {
        "@context": _DSPACE_CONTEXT,
        "@type": "dspace:TransferProcess",
        "@id": f"urn:uuid:{transfer.provider_pid}",
        "dspace:providerPid": f"urn:uuid:{transfer.provider_pid}",
        "dspace:consumerPid": f"urn:uuid:{transfer.consumer_pid}",
        "dspace:state": f"dspace:{transfer.state}",
    }


def _transfer_error_body(consumer_pid, code, reasons):
    body = {
        "@context": _DSPACE_CONTEXT,
        "@type": "dspace:TransferError",
        "dspace:code": code,
        "dspace:reasons": [{"@language": "en", "@value": r} for r in reasons],
    }
    if consumer_pid:
        body["dspace:consumerPid"] = f"urn:uuid:{consumer_pid}"
    return body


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
    keycloak_scopes = {"GET": "data-product:read"}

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
    keycloak_scopes = {"GET": "data-product:read"}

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


class DataspaceTransferRequestView(APIView):
    keycloak_scopes = {"POST": "data-product:read"}

    @swagger_auto_schema(
        operation_summary="Initiate a dataspace transfer",
        tags=["Dataspace"],
        operation_description=(
            "Consumer-side Connector sends a TransferRequestMessage to begin a transfer "
            "under an existing agreement. Returns a TransferProcess in REQUESTED state. "
            "Idempotent: repeated calls with the same consumerPid return the existing transfer."
        ),
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["dspace:consumerPid", "dspace:agreementId", "dct:format", "dspace:callbackAddress"],
            properties={
                "dspace:consumerPid": openapi.Schema(
                    type=openapi.TYPE_STRING,
                    description="Consumer-side process identifier (urn:uuid:<uuid>)",
                    example="urn:uuid:6ba7b810-9dad-11d1-80b4-00c04fd430c8",
                ),
                "dspace:agreementId": openapi.Schema(
                    type=openapi.TYPE_STRING,
                    description="Agreement ID referencing a published dataspace asset",
                    example="urn:policy:test-001",
                ),
                "dct:format": openapi.Schema(
                    type=openapi.TYPE_STRING,
                    description="Data format IRI",
                    example="https://www.iana.org/assignments/media-types/application/vnd.apache.parquet",
                ),
                "dspace:callbackAddress": openapi.Schema(
                    type=openapi.TYPE_STRING,
                    description="Consumer callback URL for transfer status updates",
                    example="https://consumer.example/callback",
                ),
            },
        ),
        responses={
            201: openapi.Response("TransferProcess JSON-LD (state: REQUESTED)"),
            400: openapi.Response("TransferError JSON-LD (INVALID_REQUEST / AGREEMENT_NOT_FOUND)"),
            409: openapi.Response("TransferError JSON-LD (INVALID_REQUEST — consumerPid bound to different agreement or format)"),
        },
    )
    def post(self, request):
        data = request.data

        consumer_pid_raw = data.get("dspace:consumerPid")
        agreement_id = data.get("dspace:agreementId")
        fmt = data.get("dct:format")
        callback_address = data.get("dspace:callbackAddress")

        missing = [
            f for f, v in [
                ("dspace:consumerPid", consumer_pid_raw),
                ("dspace:agreementId", agreement_id),
                ("dct:format", fmt),
                ("dspace:callbackAddress", callback_address),
            ] if not v
        ]
        if missing:
            return Response(
                _transfer_error_body(None, "INVALID_REQUEST", [f"Missing required field(s): {', '.join(missing)}"]),
                status=status.HTTP_400_BAD_REQUEST,
                content_type="application/ld+json",
            )

        consumer_pid_str = str(consumer_pid_raw).removeprefix("urn:uuid:")
        try:
            consumer_pid = uuid.UUID(consumer_pid_str)
        except ValueError:
            return Response(
                _transfer_error_body(None, "INVALID_REQUEST", ["dspace:consumerPid is not a valid UUID"]),
                status=status.HTTP_400_BAD_REQUEST,
                content_type="application/ld+json",
            )

        try:
            _validate_url(callback_address)
        except DjangoValidationError:
            return Response(
                _transfer_error_body(consumer_pid, "INVALID_CALLBACK", ["dspace:callbackAddress is not a valid URL"]),
                status=status.HTTP_400_BAD_REQUEST,
                content_type="application/ld+json",
            )

        existing = (
            DataspaceTransfer.objects
            .filter(consumer_pid=consumer_pid)
            .exclude(state__in=_TERMINAL_STATES)
            .first()
        )
        if existing:
            if existing.agreement_id != agreement_id or existing.format != fmt:
                return Response(
                    _transfer_error_body(
                        consumer_pid, "INVALID_REQUEST",
                        ["consumerPid already bound to a different agreement or format"],
                    ),
                    status=status.HTTP_409_CONFLICT,
                    content_type="application/ld+json",
                )
            return Response(
                _transfer_process_body(existing),
                status=status.HTTP_201_CREATED,
                content_type="application/ld+json",
            )

        # TODO(SPEED-468): agreementId is matched against policy_template_ref (a shared template string),
        pub = (
            DataspacePublication.objects
            .select_related("data_product")
            .filter(
                policy_template_ref=agreement_id,
                status=DataspacePublication.Status.APPROVED,
                visibility=DataspacePublication.Visibility.LISTED,
            )
            .first()
        )
        if pub is None:
            return Response(
                _transfer_error_body(
                    consumer_pid, "AGREEMENT_NOT_FOUND",
                    [f"No approved publication found for agreement '{agreement_id}'"],
                ),
                status=status.HTTP_400_BAD_REQUEST,
                content_type="application/ld+json",
            )

        applied_rules = {
            "policy": pub.policy_template_ref,
            "data_contract_ids": [
                port["dataContractId"]
                for port in (pub.data_product.output_ports or [])
                if port.get("dataContractId")
            ],
            "requested_format": fmt,
        }

        try:
            transfer = DataspaceTransfer.objects.create(
                consumer_pid=consumer_pid,
                agreement_id=agreement_id,
                publication=pub,
                format=fmt,
                callback_address=callback_address,
                applied_rules=applied_rules,
            )
        except IntegrityError:
            existing = (
                DataspaceTransfer.objects
                .filter(consumer_pid=consumer_pid)
                .exclude(state__in=_TERMINAL_STATES)
                .first()
            )
            if existing is None:
                return Response(
                    _transfer_error_body(consumer_pid, "INVALID_REQUEST", ["Concurrent request conflict; please retry"]),
                    status=status.HTTP_409_CONFLICT,
                    content_type="application/ld+json",
                )
            return Response(
                _transfer_process_body(existing),
                status=status.HTTP_201_CREATED,
                content_type="application/ld+json",
            )

        return Response(
            _transfer_process_body(transfer),
            status=status.HTTP_201_CREATED,
            content_type="application/ld+json",
        )


class DataspaceTransferDetailView(APIView):
    keycloak_scopes = {"GET": "data-product:read"}

    @swagger_auto_schema(
        operation_summary="Get transfer process status",
        tags=["Dataspace"],
        operation_description=(
            "Returns the current state of a transfer process identified by providerPid."
        ),
        responses={
            200: openapi.Response("TransferProcess JSON-LD"),
            404: openapi.Response("Transfer not found"),
        },
    )
    def get(self, request, provider_pid):
        transfer = get_object_or_404(DataspaceTransfer, provider_pid=provider_pid)
        return Response(_transfer_process_body(transfer), content_type="application/ld+json")

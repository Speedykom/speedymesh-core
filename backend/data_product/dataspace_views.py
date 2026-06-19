import json
import uuid as uuid_module

from django.conf import settings
from django.http import HttpResponse
from rest_framework.permissions import AllowAny
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView
from rest_framework.pagination import CursorPagination
from rest_framework.response import Response
from drf_yasg.utils import swagger_auto_schema
from drf_yasg import openapi
import uuid
from urllib.parse import parse_qs, urlparse

from audit_log.models import AuditLog
from .models import DataspacePublication
from utils.policy_signing import build_odrl_policy, sign_odrl_policy, policy_etag

_LD_JSON = "application/ld+json"
_PROBLEM_JSON = "application/problem+json"


def _request_id(request) -> str:
    return request.META.get("HTTP_X_REQUEST_ID") or str(uuid_module.uuid4())


def _problem_response(status: int, problem_type: str, title: str, detail: str, request_id: str) -> HttpResponse:
    body = json.dumps({
        "type": f"https://speedymesh.io/problems/{problem_type}",
        "title": title,
        "status": status,
        "detail": detail,
        "request_id": request_id,
    })
    resp = HttpResponse(body, status=status, content_type=_PROBLEM_JSON)
    resp["X-Request-Id"] = request_id
    return resp

_DCAT_CONTEXT = {
    "dcat": "https://www.w3.org/ns/dcat#",
    "dct": "http://purl.org/dc/terms/",
    "odrl": "http://www.w3.org/ns/odrl/2/",
    "xsd": "http://www.w3.org/2001/XMLSchema#",
    "foaf": "http://xmlns.com/foaf/0.1/",
}

_PARQUET_FORMAT_IRI = "https://www.iana.org/assignments/media-types/application/vnd.apache.parquet"


MAX_AUDIT_BATCH_SIZE = 500
DATASPACE_AUDIT_NAMESPACE = uuid.uuid5(uuid.NAMESPACE_URL, "speedymesh:dataspace-audit")


class DataspaceAuditEventSerializer(serializers.Serializer):
    CATALOG_VIEWED = "CATALOG_VIEWED"
    NEGOTIATION_REQUESTED = "NEGOTIATION_REQUESTED"
    NEGOTIATION_AGREED = "NEGOTIATION_AGREED"
    NEGOTIATION_DECLINED = "NEGOTIATION_DECLINED"
    TRANSFER_STARTED = "TRANSFER_STARTED"
    TRANSFER_COMPLETED = "TRANSFER_COMPLETED"
    TRANSFER_FAILED = "TRANSFER_FAILED"
    POLICY_VIOLATION_OBSERVED = "POLICY_VIOLATION_OBSERVED"
    ASSET_CATALOGUE_REGISTERED = "ASSET_CATALOGUE_REGISTERED"
    ASSET_CATALOGUE_WITHDRAWN = "ASSET_CATALOGUE_WITHDRAWN"

    EVENT_TYPES = [
        CATALOG_VIEWED,
        NEGOTIATION_REQUESTED,
        NEGOTIATION_AGREED,
        NEGOTIATION_DECLINED,
        TRANSFER_STARTED,
        TRANSFER_COMPLETED,
        TRANSFER_FAILED,
        POLICY_VIOLATION_OBSERVED,
        ASSET_CATALOGUE_REGISTERED,
        ASSET_CATALOGUE_WITHDRAWN,
    ]
    SEVERITIES = ["INFO", "WARN", "ERROR"]

    id = serializers.CharField(max_length=128)
    type = serializers.ChoiceField(choices=EVENT_TYPES)
    occurred_at = serializers.DateTimeField()
    actor_did = serializers.CharField(required=False, allow_null=True, allow_blank=True)
    asset_id = serializers.CharField(required=False, allow_null=True, allow_blank=True)
    agreement_id = serializers.CharField(required=False, allow_null=True, allow_blank=True)
    transfer_id = serializers.CharField(required=False, allow_null=True, allow_blank=True)
    severity = serializers.ChoiceField(choices=SEVERITIES)
    payload = serializers.DictField(required=False, default=dict)

    REQUIRED_FIELDS_BY_TYPE = {
        NEGOTIATION_REQUESTED: ["actor_did", "asset_id"],
        NEGOTIATION_AGREED: ["actor_did", "asset_id", "agreement_id"],
        NEGOTIATION_DECLINED: ["actor_did", "asset_id"],
        TRANSFER_STARTED: ["transfer_id", "agreement_id"],
        TRANSFER_COMPLETED: ["transfer_id"],
        TRANSFER_FAILED: ["transfer_id"],
        POLICY_VIOLATION_OBSERVED: ["actor_did", "asset_id"],
        ASSET_CATALOGUE_REGISTERED: ["asset_id"],
        ASSET_CATALOGUE_WITHDRAWN: ["asset_id"],
    }

    def validate(self, attrs):
        event_type = attrs["type"]
        missing = [
            field for field in self.REQUIRED_FIELDS_BY_TYPE.get(event_type, [])
            if not attrs.get(field)
        ]
        if missing:
            raise serializers.ValidationError({
                field: "This field is required for this event type."
                for field in missing
            })

        payload = attrs.get("payload") or {}
        if event_type == self.NEGOTIATION_DECLINED and not payload.get("reason"):
            raise serializers.ValidationError({
                "payload.reason": "This field is required for this event type."
            })
        if event_type == self.TRANSFER_FAILED and not payload.get("error_code"):
            raise serializers.ValidationError({
                "payload.error_code": "This field is required for this event type."
            })
        return attrs


class DataspaceAuditBatchSerializer(serializers.Serializer):
    events = serializers.ListField(
        child=DataspaceAuditEventSerializer(),
        allow_empty=False,
        max_length=MAX_AUDIT_BATCH_SIZE,
    )

    def validate_events(self, events):
        event_ids = [event["id"] for event in events]
        duplicate_ids = sorted({event_id for event_id in event_ids if event_ids.count(event_id) > 1})
        if duplicate_ids:
            raise serializers.ValidationError(
                f"Duplicate event IDs in batch: {', '.join(duplicate_ids)}"
            )
        return events


def _stable_dataspace_uuid(value):
    return uuid.uuid5(DATASPACE_AUDIT_NAMESPACE, value)


def _dataspace_actor_uuid(event, request):
    actor = event.get("actor_did")
    if actor:
        return _stable_dataspace_uuid(f"actor:{actor}")
    return _stable_dataspace_uuid(f"connector-user:{request.user.pk}")


def _dataspace_resource_uuid(event):
    identifier = (
        event.get("asset_id")
        or event.get("agreement_id")
        or event.get("transfer_id")
        or event["id"]
    )
    return _stable_dataspace_uuid(f"resource:{identifier}")


def _dataspace_audit_metadata(event, request):
    return {
        "category": "dataspace_federation",
        "source": "dataspace_connector",
        "source_event_id": event["id"],
        "severity": event["severity"],
        "actor_did": event.get("actor_did"),
        "asset_id": event.get("asset_id"),
        "agreement_id": event.get("agreement_id"),
        "transfer_id": event.get("transfer_id"),
        "payload": event.get("payload") or {},
        "request_id": request.headers.get("X-Request-Id"),
    }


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
    page_size_query_param = "limit"
    max_page_size = 500

    def get_paginated_response(self, data):
        next_link = self.get_next_link()
        next_cursor = None
        if next_link:
            next_cursor = parse_qs(urlparse(next_link).query).get(self.cursor_query_param, [None])[0]
        return Response({
            "items": data,
            "next_cursor": next_cursor,
        })


class DataspaceAssetsView(APIView):
    # TODO(connector-auth): replace with mTLS / TAT-signed token check — separate ticket
    permission_classes = [AllowAny]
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
            openapi.Parameter(
                "limit",
                openapi.IN_QUERY,
                type=openapi.TYPE_INTEGER,
                required=False,
                description="Maximum number of assets to return",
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



class AssetPolicyView(APIView):
    permission_classes = [AllowAny]

    @swagger_auto_schema(
        operation_summary="ODRL policy bound to a published asset",
        tags=["Dataspace"],
        operation_description=(
            "Returns the ODRL policy document governing access to the asset. "
            "Only policies for approved publications can be retrieved. "
            "The document includes a JsonWebSignature2020 proof block signed with "
            "the operator's private key (when DATASPACE_SIGNING_KEY_PEM is configured), "
            "allowing consumers to verify the policy has not been tampered with. "
            "The verification method is {OPERATOR_DID}#policy-signing-key. "
            "Supports ETag revalidation."
        ),
        responses={
            200: openapi.Response("ODRL policy document (application/ld+json)"),
            304: "Not modified",
            401: "Not authenticated",
            404: "No policy found for this asset or asset is not approved",
        },
    )
    def get(self, request, asset_id):
        req_id = _request_id(request)

        try:
            pub = (
                DataspacePublication.objects
                .select_related("data_product")
                .get(asset_id=asset_id, status=DataspacePublication.Status.APPROVED)
            )
        except DataspacePublication.DoesNotExist:
            return _problem_response(
                404, "policy-not-found",
                "Policy not found",
                f"No policy is bound to asset {asset_id}",
                req_id,
            )

        policy_doc = build_odrl_policy(pub)

        # ETag is computed before signing so it is stable regardless of the
        # timestamp embedded in the proof block.
        etag = policy_etag(policy_doc)

        if request.META.get("HTTP_IF_NONE_MATCH") == etag:
            resp = HttpResponse(status=304)
            resp["ETag"] = etag
            resp["X-Request-Id"] = req_id
            return resp

        signed_doc = sign_odrl_policy(policy_doc)
        body = json.dumps(signed_doc, default=str)

        resp = HttpResponse(body, content_type=_LD_JSON)
        resp["ETag"] = etag
        resp["X-Request-Id"] = req_id
        return resp
class DataspaceAssetSelfDescriptionSerializer(serializers.ModelSerializer):
    def to_representation(self, pub):
        dp = pub.data_product
        desc = dp.description
        if isinstance(desc, dict):
            desc = desc.get("purpose", desc.get("text", ""))

        distributions = []
        for port in (dp.output_ports or []):
            contract_id = port.get("dataContractId")
            if contract_id:
                distributions.append({
                    "@type": "dcat:Distribution",
                    "dct:format": {"@id": _PARQUET_FORMAT_IRI},
                    "dcat:accessService": {"@id": f"urn:uuid:{contract_id}"},
                })

        keywords = [t.name for t in dp.tags.all()]

        doc = {
            "@context": _DCAT_CONTEXT,
            "@type": "dcat:Dataset",
            "@id": f"urn:uuid:{pub.asset_id}",
            "dct:title": dp.name,
            "dct:description": desc,
            "dct:issued": dp.creation_date.isoformat() if dp.creation_date else None,
            "dct:modified": dp.last_update.isoformat() if dp.last_update else None,
            "dcat:version": dp.version,
            "dct:publisher": {
                "@type": "foaf:Agent",
                "@id": settings.OPERATOR_DID,
            },
            "dcat:distribution": distributions,
        }

        if keywords:
            doc["dcat:keyword"] = keywords
        if dp.domain_id:
            doc["dcat:theme"] = dp.domain.name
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


class DataspaceAuditView(APIView):
    # TODO(connector-auth): replace with mTLS / TAT-signed token check — separate ticket
    permission_classes = [IsAuthenticated]

    @swagger_auto_schema(
        operation_summary="Record dataspace audit events",
        tags=["Dataspace"],
        operation_description=(
            "Accepts an atomic batch of external dataspace events from the Connector "
            "and persists them to the backend audit log. Existing event IDs are "
            "treated as already recorded."
        ),
        request_body=DataspaceAuditBatchSerializer,
        responses={
            204: "Audit events recorded",
            400: "Invalid audit batch",
        },
    )
    def post(self, request):
        serializer = DataspaceAuditBatchSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        events = serializer.validated_data["events"]

        source_event_ids = [event["id"] for event in events]
        existing_event_ids = set(
            AuditLog.objects
            .filter(source_event_id__in=source_event_ids)
            .values_list("source_event_id", flat=True)
        )

        with transaction.atomic():
            for event in events:
                if event["id"] in existing_event_ids:
                    continue
                AuditLog.objects.create(
                    event_type=event["type"],
                    user_id=_dataspace_actor_uuid(event, request),
                    timestamp=event["occurred_at"],
                    resource_type="dataspace",
                    resource_id=_dataspace_resource_uuid(event),
                    metadata=_dataspace_audit_metadata(event, request),
                    source_event_id=event["id"],
                )

        return Response(status=status.HTTP_204_NO_CONTENT)

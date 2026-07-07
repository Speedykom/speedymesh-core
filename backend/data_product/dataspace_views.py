import json
import uuid as uuid_module
from django.conf import settings
from django.http import HttpResponse
from rest_framework.permissions import AllowAny
import uuid
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import URLValidator
from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView
from rest_framework.pagination import CursorPagination
from rest_framework.response import Response
from drf_yasg.utils import swagger_auto_schema
from drf_yasg import openapi
from urllib.parse import parse_qs, urlparse
from audit_log.models import AuditLog
from .models import DataspacePublication, DataspaceTransfer
from utils.policy_signing import build_odrl_policy, sign_odrl_policy, policy_etag
_DSPACE_CONTEXT = "https://w3id.org/dspace/2024/1/context.json"
_TERMINAL_STATES = frozenset({DataspaceTransfer.State.COMPLETED, DataspaceTransfer.State.TERMINATED})
_validate_url = URLValidator()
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
                .get(
                    asset_id=asset_id,
                    status=DataspacePublication.Status.APPROVED,
                    visibility=DataspacePublication.Visibility.LISTED,
                )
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

        # GZipMiddleware (and upstream proxies) rewrite our strong ETag to a
        # weak one (W/"..."), so strip the marker before comparing or 304
        # revalidation would silently never match.
        if_none_match = request.META.get("HTTP_IF_NONE_MATCH", "")
        if if_none_match.startswith("W/"):
            if_none_match = if_none_match[2:]
        if if_none_match == etag:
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

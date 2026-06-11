import json
import uuid as uuid_module

from django.conf import settings
from django.http import HttpResponse
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView
from rest_framework.pagination import CursorPagination
from drf_yasg.utils import swagger_auto_schema
from drf_yasg import openapi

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



class AssetPolicyView(APIView):
    permission_classes = [IsAuthenticated]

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

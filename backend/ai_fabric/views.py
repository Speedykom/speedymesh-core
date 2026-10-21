import logging
from datetime import timedelta

from django.conf import settings
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from minio.error import S3Error
from rest_framework import serializers as drf_serializers
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from data_product.datalens_catalogue import (
    data_product_contract_context,
    data_product_object_key,
    datalens_organization_context,
    datalens_subject_access_scope,
)
from data_product.datalens_superset import DataLensPublishError, datalens_user_has_consume_access
from data_product.models import DataProduct
from utils.keycloak_auth import DataProductScope, get_current_user, user_has_dp_permission
from utils.minio import client as minio_client

from .admin_scope import maximum_role, resolve_admin_scope
from .catalog import feature_catalog
from .client import AIGovernanceClient, AIGovernanceError
from .serializers import (
    AISessionCreateSerializer,
    DataProductExchangeSerializer,
    PersonalActivityQuerySerializer,
)
from .service_auth import FabricServiceJWTAuthentication, IsFabricServicePrincipal, require_service_scope
from .service_scopes import DATA_PRODUCT_EXCHANGE
from .services import (
    create_datalens_ai_session,
    deployment_is_enabled,
    evaluate_current_user_access,
    governed_datalens_enabled,
)

logger = logging.getLogger(__name__)


def _error_response(error: AIGovernanceError, request_id: str = "") -> Response:
    payload = {
        "code": error.code,
        "message": error.message,
        "request_id": error.request_id or request_id,
        "retryable": error.retryable,
    }
    if error.errors is not None:
        payload["errors"] = error.errors
    return Response(payload, status=error.status_code)


def _datalens_disabled_response(request) -> Response:
    return Response(
        {
            "code": "AI_FABRIC_DATALENS_DISABLED",
            "message": "Governed DataLens is not enabled for this deployment.",
            "request_id": getattr(request, "request_id", ""),
            "retryable": False,
        },
        status=status.HTTP_503_SERVICE_UNAVAILABLE,
    )


class AIGovernanceHealthView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        if not settings.AI_GOVERNANCE["ENABLED"]:
            return Response(
                {
                    "status": "disabled",
                    "service": "ai-governance",
                    "request_id": getattr(request, "request_id", ""),
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        try:
            result = AIGovernanceClient().health(getattr(request, "request_id", ""))
        except AIGovernanceError as error:
            return _error_response(error)
        return Response(
            {"service": "ai-governance", "status": result["status"]},
            status=status.HTTP_200_OK,
        )


class AISessionCreateView(APIView):
    keycloak_scopes = {"POST": "data-product:read"}

    def post(self, request):
        if not governed_datalens_enabled():
            return _datalens_disabled_response(request)
        if not settings.AI_GOVERNANCE["ENABLED"]:
            return Response(
                {
                    "code": "AI_GOVERNANCE_DISABLED",
                    "message": "AI Governance is disabled for this deployment.",
                    "request_id": getattr(request, "request_id", ""),
                    "retryable": False,
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        current_user = get_current_user(request)
        if not current_user or not current_user.get("id"):
            return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)
        # Authorization comes before body validation. The object id is the only
        # field the permission check needs, so validate just that one, refuse
        # 403 on it, and only then validate the rest of the body.
        serializer = AISessionCreateSerializer(data=request.data)
        raw_id = request.data.get("data_product_id") if hasattr(request.data, "get") else None
        try:
            data_product_id = serializer.fields["data_product_id"].run_validation(raw_id)
        except drf_serializers.ValidationError as exc:
            raise drf_serializers.ValidationError({"data_product_id": exc.detail}) from exc
        if not user_has_dp_permission(request, data_product_id, DataProductScope.CONSUME):
            return Response(
                {
                    "code": "AI_FEATURE_FORBIDDEN",
                    "message": "You do not have permission to use AI with this data product.",
                    "request_id": getattr(request, "request_id", ""),
                    "retryable": False,
                },
                status=status.HTTP_403_FORBIDDEN,
            )
        serializer.is_valid(raise_exception=True)
        try:
            data_product = DataProduct.objects.get(id=data_product_id)
        except DataProduct.DoesNotExist:
            return Response(
                {
                    "code": "DATA_PRODUCT_NOT_FOUND",
                    "message": "Data product not found.",
                    "request_id": getattr(request, "request_id", ""),
                    "retryable": False,
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        request_id = getattr(request, "request_id", "")
        try:
            result = create_datalens_ai_session(
                data_product=data_product,
                current_user=current_user,
                request_id=request_id,
            )
        except AIGovernanceError as error:
            return _error_response(error)
        return Response(result, status=status.HTTP_201_CREATED)


class DataProductExchangeView(APIView):
    """Exchange an active, DataLens-bound AI session for a short-lived data URL."""

    authentication_classes = [FabricServiceJWTAuthentication]
    permission_classes = [IsFabricServicePrincipal]

    def post(self, request):
        require_service_scope(request.user, DATA_PRODUCT_EXCHANGE)
        if not governed_datalens_enabled():
            return _datalens_disabled_response(request)
        serializer = DataProductExchangeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ai_session_id = str(serializer.validated_data["ai_session_id"])
        data_product_id = str(serializer.validated_data["data_product_id"])
        request_id = getattr(request, "request_id", "")

        try:
            governed_session = AIGovernanceClient().get_session(ai_session_id, request_id)
        except AIGovernanceError as error:
            return _error_response(error)
        if (
            governed_session.get("active") is not True
            or governed_session.get("feature") != "datalens"
            or governed_session.get("resource")
            != {
                "type": "data-product",
                "id": data_product_id,
            }
        ):
            return Response(
                {
                    "code": "AI_SESSION_RESOURCE_MISMATCH",
                    "message": "The AI session is not bound to this DataLens data product.",
                    "request_id": request_id,
                    "retryable": False,
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            data_product = DataProduct.objects.get(id=data_product_id)
        except DataProduct.DoesNotExist:
            return Response(
                {
                    "code": "DATA_PRODUCT_NOT_FOUND",
                    "message": "Data product not found.",
                    "request_id": request_id,
                    "retryable": False,
                },
                status=status.HTTP_404_NOT_FOUND,
            )
        subject = str(governed_session.get("subject") or "")
        if not subject or not datalens_user_has_consume_access(subject, data_product):
            return Response(
                {
                    "code": "DATA_PRODUCT_ACCESS_REVOKED",
                    "message": "The governed user no longer has access to this data product.",
                    "request_id": request_id,
                    "retryable": False,
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        # Fail closed on the scope DataLens will be told it holds: a subject
        # that is view-only or lost its permission gets no data and no scope.
        try:
            access_scope = datalens_subject_access_scope(subject, data_product)
        except DataLensPublishError as error:
            return Response(
                {
                    "code": error.code,
                    "message": error.message,
                    "request_id": request_id,
                    "retryable": error.status_code >= 500,
                },
                status=error.status_code,
            )
        if access_scope is None:
            return Response(
                {
                    "code": "DATA_PRODUCT_SCOPE_REVOKED",
                    "message": "The governed user no longer has a DataLens scope on this data product.",
                    "request_id": request_id,
                    "retryable": False,
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        object_key = data_product_object_key(data_product)
        bucket_name = settings.AI_GOVERNANCE.get("DATA_PRODUCTS_BUCKET", "data-products")
        try:
            object_stat = minio_client.stat_object(bucket_name, object_key)
            if not object_stat.size or object_stat.size <= 0:
                raise FileNotFoundError
            session_expiry = parse_datetime(str(governed_session["expires_at"]))
            remaining = session_expiry - timezone.now() if session_expiry else timedelta()
            ttl = min(timedelta(minutes=5), remaining)
            if ttl.total_seconds() <= 0:
                raise FileNotFoundError
            source_url = minio_client.presigned_get_object(bucket_name, object_key, expires=ttl)
        except FileNotFoundError:
            return Response(
                {
                    "code": "DATA_PRODUCT_NOT_READY",
                    "message": "The governed data product has no available output.",
                    "request_id": request_id,
                    "retryable": False,
                },
                status=status.HTTP_404_NOT_FOUND,
            )
        except S3Error:
            return Response(
                {
                    "code": "DATA_PRODUCT_EXCHANGE_UNAVAILABLE",
                    "message": "The data product could not be exchanged.",
                    "request_id": request_id,
                    "retryable": True,
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        except Exception:
            logger.exception("Governed data-product exchange failed")
            return Response(
                {
                    "code": "DATA_PRODUCT_EXCHANGE_UNAVAILABLE",
                    "message": "The data product could not be exchanged.",
                    "request_id": request_id,
                    "retryable": True,
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return Response(
            {
                "contract_version": "1.0",
                "ai_session_id": ai_session_id,
                "resource": {"type": "data-product", "id": data_product_id},
                "data_product": {
                    "id": data_product_id,
                    "name": data_product.name,
                    "organization": str(data_product.organization or ""),
                    "object_key": object_key,
                    "size": object_stat.size,
                    "last_modified": (object_stat.last_modified.isoformat() if object_stat.last_modified else None),
                },
                "source_url": source_url,
                "expires_at": (timezone.now() + ttl).isoformat(),
                "access_scope": access_scope,
                "data_contract": data_product_contract_context(data_product),
                "organization": datalens_organization_context(data_product),
            }
        )


def _local_error(request, *, code: str, message: str, errors: dict | None = None) -> Response:
    return _error_response(
        AIGovernanceError(
            code=code,
            message=message,
            status_code=400,
            retryable=False,
            errors=errors,
        ),
        getattr(request, "request_id", ""),
    )


def _reject_query_params(request) -> Response | None:
    supplied = sorted(request.query_params.keys())
    if not supplied:
        return None
    return _local_error(
        request,
        code="AI_ADMIN_QUERY_INVALID",
        message="This AI Fabric endpoint does not accept query parameters.",
        errors={"unknown_fields": supplied},
    )


def _disabled_response(request) -> Response:
    return _error_response(
        AIGovernanceError(
            code="AI_GOVERNANCE_DISABLED",
            message="AI Governance is disabled for this deployment.",
            status_code=503,
            retryable=False,
        ),
        getattr(request, "request_id", ""),
    )


class AIFabricAccessView(APIView):
    """Return only the caller's own AI admin navigation capability and scope."""

    keycloak_scopes = {"GET": "dashboard:read"}

    def get(self, request):
        current_user = get_current_user(request)
        role = maximum_role(current_user)
        if role not in {"super_admin", "organization_admin", "team_admin"}:
            # Personal access is exposed separately by /me/. This older route
            # remains the navigation capability contract for the admin shell.
            return Response(
                {
                    "feature_id": settings.AI_GOVERNANCE["FEATURE_ID"],
                    "enabled": deployment_is_enabled(),
                    "admin": {
                        "can_read": False,
                        "can_write": False,
                        "role": role or "standard_user",
                        "scope_type": None,
                        "scope_id": None,
                    },
                }
            )

        try:
            scope = resolve_admin_scope(current_user)
        except AIGovernanceError as error:
            return _error_response(error, getattr(request, "request_id", ""))
        return Response(
            {
                "feature_id": settings.AI_GOVERNANCE["FEATURE_ID"],
                "enabled": deployment_is_enabled(),
                "admin": {
                    "can_read": True,
                    "can_write": deployment_is_enabled(),
                    "role": scope.role,
                    "scope_type": scope.scope_type,
                    "scope_id": scope.scope_id,
                },
            }
        )


class AIFabricMeView(APIView):
    """Return the caller's personal, metadata-only AI access decision."""

    keycloak_scopes = {"GET": "dashboard:read"}

    def get(self, request):
        invalid_query = _reject_query_params(request)
        if invalid_query is not None:
            return invalid_query
        request_id = getattr(request, "request_id", "")
        current_user = get_current_user(request)
        try:
            result = evaluate_current_user_access(
                current_user=current_user,
                request_id=request_id,
            )
        except AIGovernanceError as error:
            return _error_response(error, request_id)
        return Response(
            {
                "feature_id": settings.AI_GOVERNANCE["FEATURE_ID"],
                **result,
            }
        )


class AIFabricFeatureCatalogView(APIView):
    """The AI features this deployment offers.

    Read-only and free of tenant data: the same answer for everyone, because
    which features *exist* is a deployment fact. Which ones a given tenant may
    use is a different question, and the entitlement reads already answer it.

    Deliberately not gated on an administrative scope. A Standard User has none
    and still has to be told what "AI Fabric" covers and which of it is
    operational, and there is nothing here that an administrative scope would be
    protecting. It is also served while AI Governance is switched off, so a
    disabled page can still explain what it is a page for.
    """

    keycloak_scopes = {"GET": "dashboard:read"}

    def get(self, request):
        invalid_query = _reject_query_params(request)
        if invalid_query is not None:
            return invalid_query
        results = feature_catalog()
        return Response(
            {
                "count": len(results),
                "governed_feature_id": settings.AI_GOVERNANCE["FEATURE_ID"],
                "results": results,
            }
        )


class AIFabricMyActivityView(APIView):
    """The caller's own governed AI calls, and nobody else's.

    The one read in this module with no administrative scope behind it, because
    a Standard User has none and still has to be able to see what they
    themselves did. Core supplies the subject from the authenticated human, so
    the browser has no way to name one -- the query serializer does not accept
    the field at all, which turns an attempt to read someone else's activity
    into a validation error rather than a widened read.
    """

    keycloak_scopes = {"GET": "dashboard:read"}

    def get(self, request):
        serializer = PersonalActivityQuerySerializer(data=request.query_params.dict())
        serializer.is_valid(raise_exception=True)
        request_id = getattr(request, "request_id", "")
        current_user = get_current_user(request)
        subject = str((current_user or {}).get("id") or "").strip()
        if not subject:
            return _error_response(
                AIGovernanceError(
                    code="AI_UNAUTHENTICATED",
                    message="The current user could not be identified.",
                    status_code=401,
                    retryable=False,
                ),
                request_id,
            )
        if not settings.AI_GOVERNANCE["ENABLED"]:
            return _disabled_response(request)

        params = {
            key: value.isoformat() if hasattr(value, "isoformat") else value
            for key, value in serializer.validated_data.items()
        }
        try:
            result = AIGovernanceClient().get_personal_activity(
                params={
                    **params,
                    "subject": subject,
                    "feature_id": settings.AI_GOVERNANCE["FEATURE_ID"],
                },
                request_id=request_id,
            )
        except AIGovernanceError as error:
            return _error_response(error, request_id)
        return Response(result)

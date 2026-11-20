import logging

from django.conf import settings
from rest_framework import serializers as drf_serializers
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from data_product.models import DataProduct
from utils.keycloak_auth import DataProductScope, get_current_user, get_keycloak_admin, user_has_dp_permission

from .admin_scope import maximum_role, resolve_admin_scope
from .authorization import authorize_batch
from .catalog import feature_catalog
from .catalogue import build_workspace_catalogue
from .client import AIGovernanceClient, AIGovernanceError
from .exchange import exchange_product
from .serializers import (
    AISessionCreateSerializer,
    DataLensAuthorizeSerializer,
    DataLensCatalogueSerializer,
    DataLensSessionBindingSerializer,
    DataProductExchangeSerializer,
    PersonalActivityQuerySerializer,
)
from .service_auth import FabricServiceJWTAuthentication, IsFabricServicePrincipal, require_service_scope
from .service_scopes import (
    DATA_PRODUCT_AUTHORIZE,
    DATA_PRODUCT_CATALOGUE,
    DATA_PRODUCT_EXCHANGE,
    DATA_PRODUCT_SESSION_BINDING,
)
from .services import (
    create_datalens_ai_session,
    deployment_is_enabled,
    evaluate_current_user_access,
    governed_datalens_enabled,
)
from .workspace_session import verify_datalens_workspace_session

logger = logging.getLogger(__name__)


def _keycloak_username(subject: str) -> str | None:
    """The real Keycloak username of ``subject``, exactly as stored, or None.

    None when the lookup fails or yields no non-empty string: the binding then
    omits the field rather than substituting the sub or an email. A failure is
    logged without the username value and never fails the binding.
    """
    try:
        username = get_keycloak_admin().get_user(subject).get("username")
    except Exception as error:
        logger.warning(
            "Could not read the Keycloak username for a DataLens session binding error_type=%s",
            type(error).__name__,
        )
        return None
    if isinstance(username, str) and username.strip():
        return username
    return None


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
    """Readiness of the governance service, for anyone, in three words.

    The route is public and every call reaches the governance service, so
    the answer is a fixed status and nothing of what that service said: its
    error codes, messages and validation details stay inside the deployment.
    The scoped throttle keeps an anonymous caller from turning the probe
    into load on the governance service.
    """

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_scope = "ai_fabric_health"

    def get(self, request):
        if not settings.AI_GOVERNANCE["ENABLED"]:
            return Response(
                {"service": "ai-governance", "status": "disabled"}, status=status.HTTP_503_SERVICE_UNAVAILABLE
            )
        try:
            AIGovernanceClient().health(getattr(request, "request_id", ""))
        except AIGovernanceError as error:
            logger.warning("AI Governance readiness probe failed: %s", error.code)
            return Response(
                {"service": "ai-governance", "status": "unavailable"}, status=status.HTTP_503_SERVICE_UNAVAILABLE
            )
        # The client raises on anything but a ready answer, so this is the one 200.
        return Response({"service": "ai-governance", "status": "ready"}, status=status.HTTP_200_OK)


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


class DataLensSessionBindingView(APIView):
    """Which workspace an AI session is bound to, and that its owner is the subject.

    The binding DataLens relies on before it stores or resumes an analysis. It
    answers only after the shared verification: a session, a workspace or a
    caller that do not agree gets a coded 403 and no metadata.
    """

    authentication_classes = [FabricServiceJWTAuthentication]
    permission_classes = [IsFabricServicePrincipal]

    def post(self, request):
        require_service_scope(request.user, DATA_PRODUCT_SESSION_BINDING)
        if not governed_datalens_enabled():
            return _datalens_disabled_response(request)
        serializer = DataLensSessionBindingSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request_id = getattr(request, "request_id", "")
        try:
            verified = verify_datalens_workspace_session(
                ai_session_id=str(serializer.validated_data["ai_session_id"]),
                request_id=request_id,
            )
        except AIGovernanceError as error:
            return _error_response(error, request_id)
        binding = {
            "contract_version": "1.0",
            "ai_session_id": verified.ai_session_id,
            "active": True,
            "feature": verified.feature,
            "subject": verified.subject,
            "issuer": verified.issuer,
            "deployment_id": verified.deployment_id,
            "workspace_id": str(verified.workspace.id),
            "owner_match": True,
            "expires_at": verified.expires_at,
        }
        # Optional and additive: DataLens signs its publish token with it so a
        # governed publish is made as the user. Omitted when it cannot be read.
        username = _keycloak_username(verified.subject)
        if username is not None:
            binding["username"] = username
        return Response(binding)


class DataLensCatalogueView(APIView):
    """The products a workspace session may open: names and metadata, never data.

    A failure to decide (Governance, Keycloak, storage) is a retriable error and
    never an empty or shorter catalogue.
    """

    authentication_classes = [FabricServiceJWTAuthentication]
    permission_classes = [IsFabricServicePrincipal]

    def post(self, request):
        require_service_scope(request.user, DATA_PRODUCT_CATALOGUE)
        if not governed_datalens_enabled():
            return _datalens_disabled_response(request)
        serializer = DataLensCatalogueSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request_id = getattr(request, "request_id", "")
        try:
            verified = verify_datalens_workspace_session(
                ai_session_id=str(serializer.validated_data["ai_session_id"]),
                request_id=request_id,
            )
            page = build_workspace_catalogue(
                subject=verified.subject,
                page=serializer.validated_data["page"],
                page_size=serializer.validated_data["page_size"],
                search=serializer.validated_data["search"],
            )
        except AIGovernanceError as error:
            return _error_response(error, request_id)
        return Response(
            {
                "contract_version": "1.0",
                "ai_session_id": verified.ai_session_id,
                "workspace_id": str(verified.workspace.id),
                **page,
            }
        )


class DataLensAuthorizeView(APIView):
    """Authorize a batch of products for a workspace session, all or nothing.

    One product the subject cannot use fails the whole batch, and the refusal
    names none of them. Failing to decide is a retriable error, never a refusal.
    """

    authentication_classes = [FabricServiceJWTAuthentication]
    permission_classes = [IsFabricServicePrincipal]

    def post(self, request):
        require_service_scope(request.user, DATA_PRODUCT_AUTHORIZE)
        if not governed_datalens_enabled():
            return _datalens_disabled_response(request)
        serializer = DataLensAuthorizeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request_id = getattr(request, "request_id", "")
        try:
            verified = verify_datalens_workspace_session(
                ai_session_id=str(serializer.validated_data["ai_session_id"]),
                request_id=request_id,
            )
            decision = authorize_batch(
                verified=verified,
                product_ids=serializer.validated_data["data_product_ids"],
                client_request_id=serializer.validated_data["request_id"],
                request_id=request_id,
            )
        except AIGovernanceError as error:
            return _error_response(error, request_id)
        return Response(
            {
                "contract_version": "1.0",
                "ai_session_id": verified.ai_session_id,
                "workspace_id": str(verified.workspace.id),
                **decision,
            }
        )


class DataProductExchangeView(APIView):
    """Exchange one product for a short-lived URL, for a governed workspace session.

    The one place a product becomes data. The permission is checked live, as the
    session's subject, on every call.
    """

    authentication_classes = [FabricServiceJWTAuthentication]
    permission_classes = [IsFabricServicePrincipal]

    def post(self, request):
        require_service_scope(request.user, DATA_PRODUCT_EXCHANGE)
        if not governed_datalens_enabled():
            return _datalens_disabled_response(request)
        serializer = DataProductExchangeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request_id = getattr(request, "request_id", "")
        try:
            verified = verify_datalens_workspace_session(
                ai_session_id=str(serializer.validated_data["ai_session_id"]),
                request_id=request_id,
            )
            exchange = exchange_product(
                verified=verified,
                data_product_id=str(serializer.validated_data["data_product_id"]),
                client_request_id=serializer.validated_data["request_id"],
                expected_version=serializer.validated_data.get("expected_version"),
                request_id=request_id,
            )
        except AIGovernanceError as error:
            return _error_response(error, request_id)
        return Response(
            {
                "contract_version": "1.0",
                "ai_session_id": verified.ai_session_id,
                "workspace_id": str(verified.workspace.id),
                **exchange,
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

"""Human-authenticated, service-authorized facade for AI Governance admin reads."""

from __future__ import annotations

from dataclasses import dataclass

from django.conf import settings
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from utils.keycloak_auth import get_current_user

from .admin_scope import resolve_admin_scope
from .admin_targets import resolve_child_target
from .catalog import ACCESS_ONLY, METERED, governance_mode
from .client import AIGovernanceClient, AIGovernanceError
from .serializers import (
    ChildBudgetWriteSerializer,
    ChildEntitlementWriteSerializer,
    ChildRequestLimitWriteSerializer,
    FeatureWriteSerializer,
    ModelPolicyActivateSerializer,
    ModelPolicyCreateSerializer,
    ReasonSerializer,
    is_safe_admin_id,
)
from .services import feature_configuration, feature_is_enabled
from .views import _disabled_response, _error_response, _local_error, _reject_query_params, _selected_feature


@dataclass(frozen=True)
class _AdminRead:
    query_fields: frozenset[str]
    feature_filtered: bool = False
    deployment_filtered: bool = False
    #: The governance modes this read exists for (SPEED-1355): budgets, sessions,
    #: usage and model policy only for a metered feature; request limits and
    #: call metadata only for an access-only one.
    modes: frozenset[str] = frozenset({METERED})


_PAGINATION = frozenset({"limit", "offset"})
_DATE_RANGE = frozenset({"since", "until"})
#: Narrowing *within* the scope Core asserts, not a statement of it.
#:
#: Deliberately not in _SERVER_OWNED_FIELDS. Those five are Core's assertion of
#: who the caller is and what they may reach, and a caller supplying one is
#: rejected. These two are a filter applied on top of that assertion --
#: Governance still restricts every read to the asserted scope first -- so an
#: Organization Admin naming another organization's team gets nothing back
#: rather than reaching it. That is what lets a team or member
#: filter return totals that agree with the detail rows.
_TENANCY = frozenset({"organization_id", "team_id"})
_BOTH_MODES = frozenset({METERED, ACCESS_ONLY})
_ACCESS_ONLY = frozenset({ACCESS_ONLY})
_ADMIN_READS = {
    "overview": _AdminRead(_DATE_RANGE | _TENANCY | {"subject"}, feature_filtered=True),
    # Entitlements are per deployment (SPEED-1355), so they are read for this one.
    "entitlements": _AdminRead(
        _PAGINATION | {"enabled", "scope_id_filter", "scope_type_filter"},
        feature_filtered=True,
        deployment_filtered=True,
        modes=_BOTH_MODES,
    ),
    "request_limits": _AdminRead(
        _PAGINATION | {"scope_id_filter", "scope_type_filter"},
        feature_filtered=True,
        deployment_filtered=True,
        modes=_ACCESS_ONLY,
    ),
    "calls": _AdminRead(
        _PAGINATION | _DATE_RANGE | _TENANCY | {"decision", "outcome", "subject", "tool"},
        feature_filtered=True,
        deployment_filtered=True,
        modes=_ACCESS_ONLY,
    ),
    "budgets": _AdminRead(
        _PAGINATION | {"period", "scope_id_filter", "scope_type_filter"},
        feature_filtered=True,
        deployment_filtered=True,
    ),
    "sessions": _AdminRead(
        _PAGINATION | _DATE_RANGE | _TENANCY | {"resource_id", "resource_type", "state", "subject"},
        feature_filtered=True,
        deployment_filtered=True,
    ),
    "reservations": _AdminRead(
        _PAGINATION | _DATE_RANGE | _TENANCY | {"ai_session_id", "model_alias", "provider", "state", "subject"},
        feature_filtered=True,
    ),
    "usage": _AdminRead(
        _PAGINATION | _DATE_RANGE | _TENANCY | {"ai_session_id", "event_type", "subject"},
        feature_filtered=True,
    ),
    "usage_series": _AdminRead(
        _PAGINATION | _DATE_RANGE | _TENANCY | {"group_by", "subject"},
        feature_filtered=True,
    ),
    "usage_models": _AdminRead(
        _PAGINATION | _DATE_RANGE | _TENANCY | {"provider", "subject"},
        feature_filtered=True,
    ),
    "usage_hourly": _AdminRead(
        _PAGINATION | _DATE_RANGE | _TENANCY | {"subject"},
        feature_filtered=True,
    ),
    "audit": _AdminRead(
        _PAGINATION | _DATE_RANGE | _TENANCY | {"ai_session_id", "event_type", "outcome", "subject"},
        feature_filtered=True,
    ),
    "changes": _AdminRead(
        _PAGINATION | _DATE_RANGE | {"event_type", "target_id", "target_type"},
        modes=_BOTH_MODES,
    ),
    # The active assignment is a deployment-wide fact, so there is nothing to
    # filter, page or window it by -- and nothing to feature-scope it to either:
    # Governance validates this one against the bare asserted scope, so a
    # feature_id we helpfully added would come back a 400.
    "model_policy": _AdminRead(frozenset()),
}
_SERVER_OWNED_FIELDS = frozenset(
    {
        "scope_type",
        "scope_id",
        "actor_subject",
        "feature_id",
        "deployment_id",
    }
)


def _feature_deployment(feature_id: str) -> str:
    return feature_configuration(feature_id).get("deployment_id", settings.AI_GOVERNANCE["DEPLOYMENT_ID"])


def _query_params(request, read: _AdminRead, scope) -> dict | Response:
    supplied = set(request.query_params.keys())
    server_owned = supplied & _SERVER_OWNED_FIELDS
    if server_owned:
        return _local_error(
            request,
            code="AI_ADMIN_SERVER_CONTEXT_REJECTED",
            message="Server-derived AI administration fields cannot be supplied by callers.",
            errors={"server_owned_fields": sorted(server_owned)},
        )

    unknown = supplied - read.query_fields - {"feature"}
    if unknown:
        return _local_error(
            request,
            code="AI_ADMIN_QUERY_INVALID",
            message="Unsupported AI administration query parameters were supplied.",
            errors={"unknown_fields": sorted(unknown)},
        )

    repeated = sorted(field for field in supplied if len(request.query_params.getlist(field)) != 1)
    if repeated:
        return _local_error(
            request,
            code="AI_ADMIN_QUERY_INVALID",
            message="AI administration query parameters cannot be repeated.",
            errors={"repeated_fields": repeated},
        )

    params = {field: request.query_params[field] for field in supplied if field != "feature"}
    params.update(
        {
            "scope_type": scope.scope_type,
            "scope_id": scope.scope_id,
            "actor_subject": scope.actor_subject,
        }
    )
    if read.feature_filtered:
        params["feature_id"] = request.ai_fabric_feature_id
    if read.deployment_filtered:
        params["deployment_id"] = _feature_deployment(request.ai_fabric_feature_id)
    return params


class AIAdminReadView(APIView):
    """Forward one allowlisted read after injecting Core-derived authority."""

    keycloak_scopes = {"GET": "dashboard:read"}
    operation = ""

    def get(self, request):
        # as_view() is used only with constants in urls.py; keep a second strict
        # allowlist here so this can never become an arbitrary-path proxy.
        read = _ADMIN_READS.get(self.operation)
        if read is None:
            return Response(status=status.HTTP_404_NOT_FOUND)

        request_id = getattr(request, "request_id", "")
        # Same order as every admin write: authorization, then the disabled
        # gate, then the query. A disabled deployment answers 503 whatever the
        # query looks like.
        scope = _enabled_scope(request, modes=read.modes)
        if isinstance(scope, Response):
            return scope

        query = _query_params(request, read, scope)
        if isinstance(query, Response):
            return query

        try:
            result = AIGovernanceClient().get_admin_read(
                self.operation,
                params=query,
                request_id=request_id,
            )
        except AIGovernanceError as error:
            return _error_response(error, request_id)
        return Response(result)


def _scope_payload(scope) -> dict:
    return {
        "scope_type": scope.scope_type,
        "scope_id": scope.scope_id,
        "actor_subject": scope.actor_subject,
    }


def _invalid_governance_response() -> None:
    raise AIGovernanceError(
        code="AI_GOVERNANCE_INVALID_RESPONSE",
        message="AI Governance returned an invalid administration response.",
        status_code=503,
        retryable=True,
    )


_PROFILE_FIELDS = ("profile_id", "label", "provider", "model", "available")
_POLICY_FIELDS = (
    "policy_id",
    "profile_id",
    "default_alias",
    "provider",
    "model",
    "active",
    "created_by",
    "created_at",
)


def _safe_profile_item(item) -> dict:
    if (
        not isinstance(item, dict)
        or any(not isinstance(item.get(field), str) for field in _PROFILE_FIELDS[:-1])
        or not isinstance(item.get("available"), bool)
    ):
        _invalid_governance_response()
    return {field: item[field] for field in _PROFILE_FIELDS}


def _safe_policy_item(item) -> dict:
    string_fields = tuple(field for field in _POLICY_FIELDS if field != "active")
    if (
        not isinstance(item, dict)
        or any(not isinstance(item.get(field), str) for field in string_fields)
        or not isinstance(item.get("active"), bool)
    ):
        _invalid_governance_response()
    return {field: item[field] for field in _POLICY_FIELDS}


def _safe_profile_list(payload: dict) -> dict:
    if not isinstance(payload, dict) or not isinstance(payload.get("results"), list):
        _invalid_governance_response()
    results = [_safe_profile_item(item) for item in payload["results"]]
    return {"count": len(results), "results": results}


def _safe_policy_list(payload: dict) -> dict:
    if (
        not isinstance(payload, dict)
        or not isinstance(payload.get("results"), list)
        or payload.get("source") not in {"database", "environment"}
        or not isinstance(payload.get("active_policy_id"), str)
    ):
        _invalid_governance_response()
    results = [_safe_policy_item(item) for item in payload["results"]]
    return {
        "count": len(results),
        "source": payload["source"],
        "active_policy_id": payload["active_policy_id"],
        "results": results,
    }


def _admin_scope(request, *, platform_only: bool = False):
    request_id = getattr(request, "request_id", "")
    try:
        scope = resolve_admin_scope(get_current_user(request))
    except AIGovernanceError as error:
        return _error_response(error, request_id)
    if platform_only and scope.scope_type != "platform":
        return _error_response(
            AIGovernanceError(
                code="AI_ADMIN_FORBIDDEN",
                message="Only a Super Admin may manage the global AI configuration.",
                status_code=403,
                retryable=False,
            ),
            request_id,
        )
    return scope


def _local_conflict(request, *, code: str, message: str) -> Response:
    return _error_response(
        AIGovernanceError(code=code, message=message, status_code=409, retryable=False),
        getattr(request, "request_id", ""),
    )


def _mode_error(request, feature_id: str, modes: frozenset[str]) -> Response | None:
    """Refuse a read or write that does not exist for the feature's governance mode.

    There is no budget for MCP and no request limit for DataLens. This holds
    whether the feature was selected with ``?feature=`` or by default.
    """
    mode = governance_mode(feature_id)
    if mode in modes:
        return None
    if mode == ACCESS_ONLY:
        return _local_conflict(
            request,
            code="AI_FEATURE_NOT_METERED",
            message="This AI feature is governed by access and request limits; it has no budget or model policy.",
        )
    return _local_conflict(
        request,
        code="AI_FEATURE_NOT_ACCESS_ONLY",
        message="This AI feature is metered; it has budgets, not request limits.",
    )


def _enabled_scope(request, *, platform_only: bool = False, modes: frozenset[str] = frozenset({METERED})):
    """Authorize first, then refuse if the selected governed feature is off.

    ``modes`` are the governance modes the route exists for; a feature of
    another mode is refused after the selector is validated.
    """
    scope = _admin_scope(request, platform_only=platform_only)
    if isinstance(scope, Response):
        return scope
    feature_id, feature_error = _selected_feature(request)
    # Keep the established order: a disabled deployment answers before any bad
    # query is reported. Invalid selectors fall back to the server default only
    # for this precedence check; they are still rejected below when enabled.
    try:
        feature_enabled = feature_is_enabled(feature_id)
    except AIGovernanceError as error:
        return _error_response(error, getattr(request, "request_id", ""))
    if not feature_enabled:
        return _disabled_response(request)
    if feature_error is not None:
        return feature_error
    if "feature_id" in request.query_params:
        return _local_error(
            request,
            code="AI_ADMIN_SERVER_CONTEXT_REJECTED",
            message="Server-derived AI administration fields cannot be supplied by callers.",
            errors={"server_owned_fields": ["feature_id"]},
        )
    mode_error = _mode_error(request, feature_id, modes)
    if mode_error is not None:
        return mode_error
    request.ai_fabric_feature_id = feature_id
    return scope


class _AIAdminChildWriteView(APIView):
    keycloak_scopes = {"PUT": "dashboard:read"}
    serializer_class = None
    #: The governance modes this write exists for (see _AdminRead.modes).
    modes = frozenset({METERED})

    def governance_write(self, client, payload, request_id):
        raise NotImplementedError

    def enrich_payload(self, request, payload):
        return payload

    def put(self, request, target_id):
        scope = _enabled_scope(request, modes=self.modes)
        if isinstance(scope, Response):
            return scope
        serializer = self.serializer_class(data=request.data)
        serializer.is_valid(raise_exception=True)
        request_id = getattr(request, "request_id", "")
        try:
            target = resolve_child_target(scope, target_id)
            payload = {
                **_scope_payload(scope),
                "target_scope_type": target.scope_type,
                "target_scope_id": target.scope_id,
                "parent_scope_id": target.parent_scope_id,
                "deployment_id": _feature_deployment(request.ai_fabric_feature_id),
                **serializer.validated_data,
            }
            payload = self.enrich_payload(request, payload)
            result = self.governance_write(AIGovernanceClient(), payload, request_id)
        except AIGovernanceError as error:
            return _error_response(error, request_id)
        return Response(result)


class AIAdminChildBudgetView(_AIAdminChildWriteView):
    serializer_class = ChildBudgetWriteSerializer

    def enrich_payload(self, request, payload):
        return {**payload, "feature_id": request.ai_fabric_feature_id}

    def governance_write(self, client, payload, request_id):
        return client.set_child_budget(payload=payload, request_id=request_id)


class AIAdminChildEntitlementView(_AIAdminChildWriteView):
    serializer_class = ChildEntitlementWriteSerializer
    modes = _BOTH_MODES

    def enrich_payload(self, request, payload):
        return {**payload, "feature_id": request.ai_fabric_feature_id}

    def governance_write(self, client, payload, request_id):
        return client.set_child_entitlement(
            payload=payload,
            request_id=request_id,
        )


class AIAdminChildRequestLimitView(_AIAdminChildWriteView):
    """Request limits of an access-only feature for one child, or (platform) the deployment (SPEED-1355)."""

    serializer_class = ChildRequestLimitWriteSerializer
    modes = _ACCESS_ONLY

    def enrich_payload(self, request, payload):
        return {**payload, "feature_id": request.ai_fabric_feature_id}

    def governance_write(self, client, payload, request_id):
        return client.set_request_limit(payload=payload, request_id=request_id)


class AIAdminSessionRevokeView(APIView):
    keycloak_scopes = {"POST": "dashboard:read"}

    def post(self, request, session_id):
        scope = _enabled_scope(request)
        if isinstance(scope, Response):
            return scope
        serializer = ReasonSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request_id = getattr(request, "request_id", "")
        try:
            result = AIGovernanceClient().revoke_admin_session(
                str(session_id),
                payload={
                    **_scope_payload(scope),
                    "deployment_id": settings.AI_GOVERNANCE["DEPLOYMENT_ID"],
                    **serializer.validated_data,
                },
                request_id=request_id,
            )
        except AIGovernanceError as error:
            return _error_response(error, request_id)
        return Response(result)


class AIAdminFeatureView(APIView):
    keycloak_scopes = {"PUT": "dashboard:read"}

    def put(self, request):
        scope = _enabled_scope(request, platform_only=True, modes=_BOTH_MODES)
        if isinstance(scope, Response):
            return scope
        serializer = FeatureWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request_id = getattr(request, "request_id", "")
        try:
            result = AIGovernanceClient().set_feature(
                request.ai_fabric_feature_id,
                payload={
                    **_scope_payload(scope),
                    "deployment_id": _feature_deployment(request.ai_fabric_feature_id),
                    **serializer.validated_data,
                },
                request_id=request_id,
            )
        except AIGovernanceError as error:
            return _error_response(error, request_id)
        return Response(result)


class AIAdminDeploymentBudgetView(APIView):
    """The deployment's own monthly ceiling -- the organization-level parent
    budget writes require (:class:`AIAdminChildBudgetView`'s target) but
    nothing in this facade ever creates. Platform only: an organization's own
    budget is its child, not this deployment's, and ``require_mutable_target``
    on the governance side rejects anything else as the target here.
    """

    keycloak_scopes = {"PUT": "dashboard:read"}

    def put(self, request):
        scope = _enabled_scope(request, platform_only=True)
        if isinstance(scope, Response):
            return scope
        serializer = ChildBudgetWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request_id = getattr(request, "request_id", "")
        deployment_id = settings.AI_GOVERNANCE["DEPLOYMENT_ID"]
        try:
            result = AIGovernanceClient().set_child_budget(
                payload={
                    **_scope_payload(scope),
                    "target_scope_type": "deployment",
                    "target_scope_id": deployment_id,
                    "deployment_id": deployment_id,
                    "feature_id": request.ai_fabric_feature_id,
                    **serializer.validated_data,
                },
                request_id=request_id,
            )
        except AIGovernanceError as error:
            return _error_response(error, request_id)
        return Response(result)


class AIAdminModelProfileListView(APIView):
    keycloak_scopes = {"GET": "dashboard:read"}

    def get(self, request):
        scope = _enabled_scope(request, platform_only=True)
        if isinstance(scope, Response):
            return scope
        invalid_query = _reject_query_params(request, allowed_fields=frozenset({"feature"}))
        if invalid_query is not None:
            return invalid_query
        request_id = getattr(request, "request_id", "")
        try:
            result = AIGovernanceClient().get_admin_read(
                "model_profiles",
                params=_scope_payload(scope),
                request_id=request_id,
            )
            result = _safe_profile_list(result)
        except AIGovernanceError as error:
            return _error_response(error, request_id)
        return Response(result)


class AIAdminModelPolicyListView(APIView):
    keycloak_scopes = {"GET": "dashboard:read", "POST": "dashboard:read"}

    def get(self, request):
        scope = _enabled_scope(request, platform_only=True)
        if isinstance(scope, Response):
            return scope
        invalid_query = _reject_query_params(request, allowed_fields=frozenset({"feature"}))
        if invalid_query is not None:
            return invalid_query
        request_id = getattr(request, "request_id", "")
        try:
            result = AIGovernanceClient().get_admin_read(
                "model_policies",
                params={**_scope_payload(scope), "feature_id": request.ai_fabric_feature_id},
                request_id=request_id,
            )
            result = _safe_policy_list(result)
        except AIGovernanceError as error:
            return _error_response(error, request_id)
        return Response(result)

    def post(self, request):
        scope = _enabled_scope(request, platform_only=True)
        if isinstance(scope, Response):
            return scope
        serializer = ModelPolicyCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request_id = getattr(request, "request_id", "")
        try:
            result = AIGovernanceClient().create_model_policy(
                payload={
                    **_scope_payload(scope),
                    "deployment_id": settings.AI_GOVERNANCE["DEPLOYMENT_ID"],
                    "feature_id": request.ai_fabric_feature_id,
                    **serializer.validated_data,
                },
                request_id=request_id,
            )
            result = _safe_policy_item(result)
        except AIGovernanceError as error:
            return _error_response(error, request_id)
        return Response(result, status=status.HTTP_201_CREATED)


class AIAdminModelPolicyActivateView(APIView):
    keycloak_scopes = {"POST": "dashboard:read"}

    def post(self, request, policy_id):
        scope = _enabled_scope(request, platform_only=True)
        if isinstance(scope, Response):
            return scope
        # After authorization (an unauthorized caller learns nothing about id
        # rules), before body validation and any Governance call: the id becomes
        # a URL path segment. Resource identity is checked before the payload.
        if not is_safe_admin_id(policy_id):
            return _local_error(
                request,
                code="AI_ADMIN_POLICY_ID_INVALID",
                message="policy_id is not a valid model policy identifier.",
                errors={"policy_id": ["Invalid model policy identifier."]},
            )
        serializer = ModelPolicyActivateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request_id = getattr(request, "request_id", "")
        try:
            result = AIGovernanceClient().activate_model_policy(
                policy_id,
                payload={
                    **_scope_payload(scope),
                    "deployment_id": settings.AI_GOVERNANCE["DEPLOYMENT_ID"],
                    "feature_id": request.ai_fabric_feature_id,
                    **serializer.validated_data,
                },
                request_id=request_id,
            )
            if not isinstance(result, dict) or not isinstance(result.get("changed"), bool):
                _invalid_governance_response()
            result = {
                "policy": _safe_policy_item(result.get("policy")),
                "changed": result["changed"],
            }
        except AIGovernanceError as error:
            return _error_response(error, request_id)
        return Response(result)

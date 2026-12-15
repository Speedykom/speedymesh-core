"""The four query endpoints of RFC 0012 (SPEED-1992): ``/api/dataproduct/<id>/agent/<tool>/``.

They exist for MCP calls only. Every call has already passed the resolver
(allow-list, grant, gates 1 to 5 and the tool declaration); here the rest of
the chain runs, on every call and without caching:

* the deployment switch ``MCP_DATA_QUERY_ENABLED`` (off by default);
* gate 6: the user's own backend permission on the product (own, edit or
  consume; a viewer who only sees the preview does not qualify), read live from
  Keycloak with the user's token;
* gate 7 and the owner's ``agentQuery`` level (``agent_query.policy``), read from
  the governing contract on this call;
* the request is validated, the column policy applied, the budget charged.

The audit rows are the resolver's; this view hands it the facts of the query
(``request.mcp_query``: hash, column names, counts, ClickHouse query id,
refusal code) which ``mcp.audit`` adds to the outcome row. Filter values, rows
and SQL never reach it.
"""

import logging

from django.conf import settings
from django.http import JsonResponse
from rest_framework.views import APIView

from core.permissions import IsKeycloakAuthenticated, IsNotOrganizationAdmin
from data_product.models import DataProduct
from utils.keycloak_auth import DataProductScope, get_user_dp_permissions

from .budget import QueryBudget
from .policy import ACTION_AGGREGATE, ACTION_PROFILE, ACTION_QUERY, ACTION_SCHEMA, resolve_policy
from .request_model import MAX_BODY_BYTES, RequestError, parse, strict_json
from .service import QueryService, ServiceError, level_denial

logger = logging.getLogger(__name__)

#: The tool each endpoint serves; a call that declares another tool is refused (the audit row names the tool).
TOOL_BY_ACTION = {
    ACTION_SCHEMA: "data_products.schema",
    ACTION_PROFILE: "data_products.profile",
    ACTION_AGGREGATE: "data_products.aggregate",
    ACTION_QUERY: "data_products.query",
}
#: Scopes that let a user read the data itself; ``view`` (preview only) does not.
READ_SCOPES = frozenset({DataProductScope.OWN, DataProductScope.EDIT, DataProductScope.CONSUME})


def error_response(request, error: ServiceError) -> JsonResponse:
    body = {
        "code": error.code,
        "message": error.message,
        "request_id": getattr(request, "request_id", None),
        "retryable": error.retryable,
    }
    if error.hint:
        body["hint"] = error.hint
    if error.path:
        body["path"] = error.path
    if error.retry_after is not None:
        body["retry_after_seconds"] = error.retry_after
    response = JsonResponse(body, status=error.status)
    response["Cache-Control"] = "no-store"
    if error.retry_after is not None:
        response["Retry-After"] = str(error.retry_after)
    return response


def _note(request, **facts) -> None:
    """Facts for the outcome audit row, on the Django request the resolver holds (never values)."""
    raw = getattr(request, "_request", request)
    raw.mcp_query = {**getattr(raw, "mcp_query", {}), **facts}


class AgentQueryView(APIView):
    """Base of the four endpoints; a subclass names its ``action``."""

    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {"GET": "data-product:read", "POST": "data-product:read"}
    # Not ``action``: DRF's schema generation reads that name on a ViewSet and breaks on an APIView.
    tool_action: str = ""
    service_class = QueryService

    def _refuse(self, request, code, message, status, **extra):
        _note(request, action=self.tool_action, refused=code)
        return error_response(request, ServiceError(code, message, status, **extra))

    def _handle(self, request, pk):
        mcp = getattr(request._request, "mcp", None)
        if mcp is None:
            return self._refuse(
                request, "MCP_REQUIRED", "These endpoints answer assistants through the MCP server only.", 403
            )
        if mcp.tool != TOOL_BY_ACTION[self.tool_action]:
            return self._refuse(request, "MCP_TOOL_MISMATCH", "The declared tool does not match this endpoint.", 403)
        if not settings.MCP_DATA_QUERY_ENABLED:
            return self._refuse(
                request, "MCP_DATA_QUERY_DISABLED", "Data queries by assistants are switched off on this platform.", 403
            )
        # Gate 6, live, as the user.
        try:
            scopes = get_user_dp_permissions(request, str(pk))
        except Exception:
            logger.exception("The permission check of an agent query failed")
            return self._refuse(
                request,
                "PERMISSION_CHECK_UNAVAILABLE",
                "Access could not be confirmed, please retry.",
                503,
                retryable=True,
            )
        granted = set(scopes[0].scopes) if scopes else set()
        if not granted & READ_SCOPES:
            return self._refuse(request, "FORBIDDEN", "You may not read this data product.", 403)
        try:
            product = DataProduct.objects.get(pk=pk)
        except DataProduct.DoesNotExist:
            return self._refuse(request, "PRODUCT_NOT_FOUND", "Data product not found.", 404)
        # Gate 7 and the owner's level, on this call.
        policy = resolve_policy(product)
        _note(request, action=self.tool_action, level=policy.level)
        spec = None
        if self.tool_action == ACTION_SCHEMA:
            if denial := level_denial(policy, self.tool_action):
                _note(request, refused=denial.code)
                return error_response(request, denial)
        else:
            if denial := level_denial(policy, self.tool_action):
                # Before the body is read, so a denied call parses nothing.
                _note(request, refused=denial.code)
                if denial.refused_by:
                    _note(request, refused_by=denial.refused_by)
                return error_response(request, denial)
            try:
                spec = self._spec(request)
            except RequestError as exc:
                return self._refuse(request, exc.code, exc.message, 400, path=exc.path)
        try:
            answer = self.service_class().run(
                self.tool_action,
                spec,
                policy,
                budget=QueryBudget(mcp.grant),
                request_id=getattr(request._request, "request_id", None),
                as_of=product.last_update.isoformat() if product.last_update else None,
            )
        except ServiceError as exc:
            _note(request, refused=exc.code)
            return error_response(request, exc)
        except Exception:
            logger.exception("An agent query failed unexpectedly")
            _note(request, refused="QUERY_FAILED")
            return error_response(request, ServiceError("QUERY_FAILED", "The query could not be run.", 500))
        _note(request, **answer.audit)
        body = dict(answer.body)
        body["request_id"] = getattr(request._request, "request_id", None)
        body["query_id"] = answer.audit.get("query_id")
        response = JsonResponse(body)
        response["Cache-Control"] = "no-store"
        return response

    def _spec(self, request):
        raw = request._request.body
        if len(raw) > MAX_BODY_BYTES:
            raise RequestError("the request is larger than a query may be")
        return parse(self.tool_action, strict_json(raw))


class SchemaView(AgentQueryView):
    tool_action = ACTION_SCHEMA

    def get(self, request, pk):
        return self._handle(request, pk)


class ProfileView(AgentQueryView):
    tool_action = ACTION_PROFILE

    def post(self, request, pk):
        return self._handle(request, pk)


class AggregateView(AgentQueryView):
    tool_action = ACTION_AGGREGATE

    def post(self, request, pk):
        return self._handle(request, pk)


class QueryView(AgentQueryView):
    tool_action = ACTION_QUERY

    def post(self, request, pk):
        return self._handle(request, pk)

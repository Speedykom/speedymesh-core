"""Session resolver for calls from the MCP server (SPEED-1358, ADR 2026-10-09 §4).

The MCP server calls Core with its own Keycloak service JWT (``svc-speedymesh-mcp``)
and, in the ``X-SpeedyMesh-MCP-Grant`` header, the reference of the user's grant.
For an allow-listed endpoint the resolver loads the grant, puts the user's stored
Keycloak access token on the request as the bearer and attaches an MCP context;
then the unchanged chain runs on that token: CurrentUserMiddleware,
KeycloakMiddleware with the view's ``keycloak_scopes``, membership checks and
throttling keyed by the user.

A request claims to be an MCP call when it carries the grant header, a bearer
with the MCP token prefix (live, expired, rotated or revoked), or a bearer JWT
that names the MCP service principal in ``azp`` or ``client_id`` (anywhere but
the introspection endpoint, where the MCP server uses it on its own). Such a
request is either accepted as below or refused and audited; it never falls
through to the chain.

It fails closed. A request carrying the grant header to anything off the
allow-list is refused with 403 before any credential is touched; a grant
reference without a valid service credential, a service credential (valid or
not) without a grant, a grant that is not live, and an agent's own MCP token
presented as a bearer are refused with 401. On every accepted call the AI
Fabric switches of feature ``mcp`` are evaluated synchronously, with no cache
(ADR §5, concept step 6): a disabled level denies the call with its gate code
and leaves the grant in place, an unreachable governance service denies with a
retryable error. Gate 5's personal opt-in (SPEED-1360) is read from the
database on every call; gate 7's product access classifies the call by its
catalogue tool and reads the governing contract and the product's approved
Data Space publications on every call (``mcp.gates``). The call must also name an active tool of the catalogue
version Core runs (``declaration_refusal``, SPEED-1990): no tool header, an unknown
or retired tool, a tool that does not own the endpoint called and an unknown catalogue
version are refused with their own codes and audited, before the grant's scopes and the gates are looked at. With ``MCP_ENABLED`` off every MCP claim is
refused (gate 1). Every refusal is audited; a failed audit write raises, so
the call is refused all the same (ADR §6). Refusals that carry no verified MCP
service credential are limited per caller address before they are audited
(SPEED-1444, ``mcp.refusal_limit``): over ``MCP_REFUSAL_RATE`` they get a 429
and one summary row per window instead of a row each. Requests that do not
claim to be MCP are untouched.
"""

import logging
import re
from dataclasses import dataclass

import jwt
from django.conf import settings
from django.contrib.auth.models import AnonymousUser
from django.http import JsonResponse
from django.urls import Resolver404, resolve
from redis.exceptions import RedisError
from rest_framework.exceptions import APIException
from rest_framework.settings import api_settings

from ai_fabric.client import AIGovernanceError
from ai_fabric.service_auth import FabricServiceJWTAuthentication
from ai_fabric.services import evaluate_feature_access

from . import catalogue, gates, refusal_limit
from .audit import (
    CATALOGUE_VERSION_HEADER,
    TOOL_HEADER,
    audit_refused_call,
    audit_tool_call_attempt,
    audit_tool_call_outcome,
    grant_uuid,
)
from .facade import Facade
from .store import is_mcp_token

logger = logging.getLogger(__name__)

GRANT_HEADER = "HTTP_X_SPEEDYMESH_MCP_GRANT"
INTROSPECTION_PATH = "api/mcp/oauth/introspect/"
# Other credentials an MCP call must not carry along to the view.
OTHER_CREDENTIAL_HEADERS = ("HTTP_X_SPEEDYMESH_DATALENS_TOKEN",)
# The same headers as raw ASGI names, stripped from ``request.scope`` too. Names
# are compared lowercased with "_" read as "-", the way Django builds META.
STRIPPED_ASGI_HEADERS = frozenset({b"authorization", b"x-speedymesh-mcp-grant", b"x-speedymesh-datalens-token"})

# Never reachable via MCP, whatever MCP_ALLOWED_ENDPOINTS lists (ADR §4): on top
# of every Keycloak-exempt path and every view with its own authentication, the
# auth API (logout first), the facade, metrics, the Hop proxy, the AI Fabric
# service paths, the Adapter API, webhooks and the Data Lens token and launch paths.
NEVER_ALLOWED_PATHS = (
    r"^api/auth/",
    r"^api/mcp/",
    r"^\.well-known/",
    r"^metrics",
    r"^api/hop/",
    r"^api/ai-fabric/internal/",
    r"^api/dataspace/(assets|transfers|audit)(/|$)",
    r"webhooks/",
    r"datalens",
)

# reason -> (status, envelope code, message). The gate reasons carry the codes of ADR §5.
REFUSALS = {
    # Gates 1 to 5, shared with consent (mcp.gates).
    **{gate: (403, code, message) for gate, (code, message) in gates.FABRIC_DENIALS.items()},
    "endpoint_not_allowed": (403, "MCP_ENDPOINT_NOT_ALLOWED", "This endpoint cannot be called through MCP."),
    # The rulebook (SPEED-1990, mcp.catalogue): the call must name an active tool of a catalogue version Core runs.
    "tool_not_declared": (400, "MCP_TOOL_NOT_DECLARED", "The call does not name the tool it is made for."),
    "tool_unknown": (403, "MCP_TOOL_UNKNOWN", "The named tool is not in SpeedyMesh's tool catalogue."),
    "tool_inactive": (403, "MCP_TOOL_INACTIVE", "The named tool has been retired and can no longer be called."),
    "tool_endpoint_mismatch": (
        403,
        "MCP_TOOL_ENDPOINT_MISMATCH",
        "The named tool does not own the endpoint it was used to call.",
    ),
    "catalogue_version_unknown": (
        409,
        "MCP_CATALOGUE_VERSION_UNKNOWN",
        "The call declares no tool catalogue version SpeedyMesh runs.",
    ),
    "scope_not_granted": (403, "MCP_SCOPE_NOT_GRANTED", "The user did not grant the scope this endpoint needs."),
    "service_credential_invalid": (401, "MCP_SERVICE_CREDENTIAL_INVALID", "The MCP service credential is not valid."),
    "service_credential_without_grant": (
        401,
        "MCP_SERVICE_CREDENTIAL_WITHOUT_GRANT",
        "The MCP service credential needs a grant reference.",
    ),
    "agent_token_as_bearer": (401, "MCP_AGENT_TOKEN_AS_BEARER", "MCP agent tokens are not accepted by Core."),
    "grant_inactive": (401, "MCP_GRANT_INACTIVE", "The MCP grant is expired, revoked or its session has ended."),
    "grant_store_unavailable": (
        503,
        "MCP_GRANT_STORE_UNAVAILABLE",
        "The MCP grant store is unavailable, please retry.",
    ),
    "fabric_unavailable": (503, "AI_GOVERNANCE_UNAVAILABLE", "Agent access could not be confirmed, please retry."),
    # Refused claims over MCP_REFUSAL_RATE from one caller (SPEED-1444, mcp.refusal_limit).
    refusal_limit.RATE_LIMITED: (
        429,
        "MCP_REFUSALS_RATE_LIMITED",
        "Too many refused MCP calls from this address, please retry later.",
    ),
    # Gate 5, the user's own switch (SPEED-1360), and gate 7's product policy (mcp.gates).
    "user_not_opted_in": (403, *gates.OPT_OUT_ON_CALL),
    "agent_access_denied": (403, "AGENT_ACCESS_DENIED", "Agents may not access this data."),
}
# The AI Fabric level that denied -> the gate of ADR §5. A missing or unknown level denies too.
FABRIC_GATES = gates.FABRIC_GATES


@dataclass(frozen=True)
class MCPContext:
    """Marks a request as an MCP call; audit records both identities (ADR §4, §6)."""

    service_principal: str
    client_id: str
    subject: str
    grant: str  # the audit UUID of the grant, never the reference itself
    scopes: tuple[str, ...]
    # What the rulebook says about the call (SPEED-1990): later gates read the tier and tool from here,
    # never from the header again.
    tool: str | None = None
    tier: str | None = None
    catalogue_version: str | None = None


def _view_class(path_info: str):
    try:
        func = resolve(path_info).func
    except Resolver404:
        return None
    return getattr(func, "cls", None) or getattr(func, "view_class", None)


def endpoint_scope(method: str, path_info: str) -> str | None:
    """The MCP scope an allow-listed endpoint needs, or None when MCP may not call it.

    An entry of ``MCP_ALLOWED_ENDPOINTS`` is ``(method, path regex, MCP scope)``,
    matched against the path without its leading slash. Excluded by construction,
    even when listed: Keycloak-exempt paths, ``NEVER_ALLOWED_PATHS``, and views
    that do not declare ``keycloak_scopes`` for the method or bring their own
    authentication classes.
    """
    path = path_info.lstrip("/")
    scope = next(
        (s for m, p, s in settings.MCP_ALLOWED_ENDPOINTS if m == method and re.fullmatch(p, path)),
        None,
    )
    if scope is None:
        return None
    if any(re.match(p, path) for p in settings.KEYCLOAK_BEARER_AUTHENTICATION_EXEMPT_PATHS):
        return None
    if any(re.search(p, path) for p in NEVER_ALLOWED_PATHS):
        return None
    view = _view_class(path_info)
    scopes = getattr(view, "keycloak_scopes", None) or {}
    if not (scopes.get(method) or scopes.get("DEFAULT")):
        return None
    if list(getattr(view, "authentication_classes", [])) != list(api_settings.DEFAULT_AUTHENTICATION_CLASSES):
        return None
    return scope


def _bearer(request) -> str | None:
    parts = request.META.get("HTTP_AUTHORIZATION", "").split()
    return parts[1] if len(parts) == 2 and parts[0].lower() == "bearer" else None


def _claims_service_principal(token: str) -> bool:
    """Whether a JWT names the MCP service principal, unverified; only used to pick the check."""
    if token.count(".") != 2:
        return False
    try:
        claims = jwt.decode(token, options={"verify_signature": False})
    except jwt.PyJWTError:
        return False
    return settings.MCP_SERVICE_PRINCIPAL in (claims.get("azp"), claims.get("client_id"))


def _claims_mcp(request, grant_ref: str | None, bearer: str | None) -> bool:
    """Whether the request claims to be an MCP call (see the module docstring)."""
    if grant_ref is not None:
        return True
    if not bearer:
        return False
    if is_mcp_token(bearer):
        return True
    return _claims_service_principal(bearer) and request.path_info.lstrip("/") != INTROSPECTION_PATH


def declaration_refusal(request) -> str | None:
    """The reason the rulebook refuses this call, or None when it names an active tool of a version Core runs.

    The server must send ``X-SpeedyMesh-MCP-Tool`` and ``X-SpeedyMesh-MCP-Catalogue-Version``
    (SPEED-1361, SPEED-1990). Required because two tools can share an endpoint
    (``platform.capabilities`` and ``users.me`` both read ``/api/myrealmrole/``), and so
    the audit row names the tool. The named tool must list the method and path of the call,
    so the audited tier is the tier of the endpoint actually called; a server can still pick
    any tool that owns the endpoint. The allow-list, grant scopes, gates and image signing
    are the other limits. Reasons, in the order they are checked: ``tool_not_declared``,
    ``catalogue_version_unknown``, ``tool_unknown``, ``tool_inactive``,
    ``tool_endpoint_mismatch``. Matched on the exact header values, never on the shortened
    audit copy.
    """
    name = request.META.get(TOOL_HEADER)
    if not name:
        return "tool_not_declared"
    if not catalogue.is_accepted_version(request.META.get(CATALOGUE_VERSION_HEADER)):
        return "catalogue_version_unknown"
    entry = catalogue.tool_by_name(name)
    if entry is None:
        return "tool_unknown"
    if not catalogue.is_callable(entry):
        return "tool_inactive"
    if not catalogue.owns_endpoint(entry, request.method, request.path_info):
        return "tool_endpoint_mismatch"
    return None


class MCPSessionResolverMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        request.mcp = None
        grant_ref = request.META.get(GRANT_HEADER)
        bearer = _bearer(request)
        if not _claims_mcp(request, grant_ref, bearer):
            return self.get_response(request)
        if not settings.MCP_ENABLED:
            return self._refuse(request, "mcp_disabled", grant_ref=grant_ref)
        if grant_ref is None:
            return self._without_grant(request, bearer)
        return self._mcp_call(request, grant_ref, bearer)

    def _without_grant(self, request, bearer):
        """An agent token, or a JWT naming the MCP principal, without a grant: always refused."""
        if is_mcp_token(bearer):
            return self._refuse(request, "agent_token_as_bearer")
        principal = self._service_principal(request)
        if principal is None:
            return self._refuse(request, "service_credential_invalid")
        return self._refuse(request, "service_credential_without_grant", principal=principal)

    def _mcp_call(self, request, grant_ref, bearer):
        scope = endpoint_scope(request.method, request.path_info)
        if scope is None:
            return self._refuse(request, "endpoint_not_allowed", grant_ref=grant_ref)
        if bearer and is_mcp_token(bearer):
            return self._refuse(request, "agent_token_as_bearer", grant_ref=grant_ref)
        principal = self._service_principal(request)
        if principal is None:
            return self._refuse(request, "service_credential_invalid", grant_ref=grant_ref)
        try:
            resolved = Facade().call_grant(grant_ref)
        except RedisError:
            logger.exception("the MCP grant store is unreachable; refusing the call")
            return self._refuse(request, "grant_store_unavailable", grant_ref=grant_ref, principal=principal)
        if resolved is None:
            return self._refuse(request, "grant_inactive", grant_ref=grant_ref, principal=principal)
        grant, access_token = resolved
        if declined := declaration_refusal(request):
            return self._refuse(request, declined, grant_ref=grant_ref, grant=grant, principal=principal)
        if scope not in grant.scopes:
            return self._refuse(request, "scope_not_granted", grant_ref=grant_ref, grant=grant, principal=principal)
        if denial := self._fabric_denial(request, grant) or self._own_gate_denial(request, grant):
            return self._refuse(request, denial, grant_ref=grant_ref, grant=grant, principal=principal)

        self._swap_credentials(request, access_token)
        request.mcp = MCPContext(
            service_principal=principal,
            client_id=grant.client_id,
            subject=grant.user.subject,
            grant=str(grant_uuid(grant.id)),
            scopes=tuple(grant.scopes),
            tool=request.META[TOOL_HEADER],
            tier=catalogue.tool_by_name(request.META[TOOL_HEADER])["tier"],
            catalogue_version=request.META[CATALOGUE_VERSION_HEADER],
        )
        tool = request.mcp.tool
        try:
            audit_tool_call_attempt(grant=grant, request=request, tool=tool)
        except Exception:
            # ADR §6: a call whose attempt cannot be recorded is refused, not run.
            logger.exception("the MCP attempt could not be audited; refusing the call")
            return self._audit_unavailable(request)
        try:
            response = self.get_response(request)
        except Exception:
            try:
                audit_tool_call_outcome(grant=grant, request=request, tool=tool, status_code=500)
            except Exception:
                logger.exception("the MCP outcome could not be audited")
            raise
        if gates.derived_unsettled(request, response.status_code):
            # A derived tool (SPEED-1993) must say it settled gate 7 for every product behind its answer; one that
            # did not is refused, never leaked. The audit row names the reason.
            logger.error("the derived MCP tool %s answered without settling gate 7; refusing", tool)
            request.mcp_query = {**getattr(request, "mcp_query", {}), "refused": "DERIVED_UNSETTLED"}
            response = self._response(request, "agent_access_denied")
        try:
            audit_tool_call_outcome(grant=grant, request=request, tool=tool, status_code=response.status_code)
        except Exception:
            # The read already ran; a 503 tells the caller its record is missing.
            logger.exception("the MCP outcome could not be audited; answering 503")
            return self._audit_unavailable(request)
        return response

    @staticmethod
    def _audit_unavailable(request):
        response = JsonResponse(
            {
                "code": "MCP_AUDIT_UNAVAILABLE",
                "message": "The call could not be recorded and was refused.",
                "request_id": getattr(request, "request_id", None),
                "retryable": True,
            },
            status=503,
        )
        response["Cache-Control"] = "no-store"
        return response

    @staticmethod
    def _swap_credentials(request, access_token: str) -> None:
        """Put the user's Keycloak token on the request as its only credential.

        META (the WSGI environ under WSGI), the cached ``request.headers`` and,
        under ASGI (daphne), the raw headers of ``request.scope`` all lose the
        service JWT, the grant reference and the Data Lens token.
        """
        bearer = f"Bearer {access_token}"
        request.META["HTTP_AUTHORIZATION"] = bearer
        for header in (GRANT_HEADER, *OTHER_CREDENTIAL_HEADERS):
            request.META.pop(header, None)
        request.__dict__.pop("headers", None)  # HttpHeaders is a cached copy of META
        scope = getattr(request, "scope", None)
        if isinstance(scope, dict) and "headers" in scope:
            headers = [
                (name, value)
                for name, value in scope["headers"]
                if name.lower().replace(b"_", b"-") not in STRIPPED_ASGI_HEADERS
            ]
            # A new scope dict, so the server's own copy is not mutated.
            request.scope = {**scope, "headers": [*headers, (b"authorization", bearer.encode("latin-1"))]}
        request.user = AnonymousUser()  # no session user rides along on an MCP call

    @staticmethod
    def _service_principal(request) -> str | None:
        """The verified MCP service principal (ADR §4: the resolver checks the principal id itself).

        The principal must hold exactly the MCP-only scope, no more and no less:
        both in the credential and in its configuration, so a principal that
        could also act on another service path is not the MCP server.
        """
        try:
            principal, _ = FabricServiceJWTAuthentication().authenticate(request)
        except APIException:
            return None
        mcp_only = frozenset({settings.MCP_SERVICE_SCOPE})
        configured = frozenset(settings.AI_FABRIC_SERVICE_AUTH["PRINCIPALS"].get(principal.principal_id) or ())
        if (
            principal.principal_id != settings.MCP_SERVICE_PRINCIPAL
            or principal.scopes != mcp_only
            or configured != mcp_only
        ):
            return None
        return principal.principal_id

    @staticmethod
    def _fabric_denial(request, grant) -> str | None:
        """The ADR §5 gate that denies this call in the AI Fabric, or None when allowed.

        Evaluated on every call, never cached. A denial suspends nothing in Core:
        the grant stays, and the next call is evaluated again.
        """
        try:
            access = evaluate_feature_access(
                feature_id=settings.MCP_FABRIC_FEATURE_ID,
                current_user={"id": grant.user.subject},
                request_id=getattr(request, "request_id", None) or "-",
                timeout=settings.MCP_GOVERNANCE_TIMEOUT_SECONDS,
            )
        except AIGovernanceError as exc:
            logger.warning("AI Fabric check for an MCP call failed: %s", exc.code)
            return "fabric_unavailable"
        except Exception:
            logger.exception("AI Fabric check for an MCP call failed")
            return "fabric_unavailable"
        return gates.fabric_denial(access)

    @staticmethod
    def _own_gate_denial(request, grant) -> str | None:
        """Gates 5 (the user's opt-in, SPEED-1360) and 7 (product access) of ADR §5, in Core.

        Gate 7 classifies the call by its catalogue tool, then reads the
        governing contract (SPEED-1357) and the product's approved Data Space
        publications (SPEED-1362); an unclassified call or a gate that raises
        denies too.
        """
        for reason, check, args in (
            ("user_not_opted_in", gates.user_opted_in, (grant,)),
            ("agent_access_denied", gates.agent_access_allowed, (request, grant)),
        ):
            try:
                allowed = check(*args) is True
            except Exception:
                logger.exception("an MCP gate failed; denying the call with %s", reason)
                allowed = False
            if not allowed:
                return reason
        return None

    @staticmethod
    def _refuse(request, reason, *, grant_ref=None, grant=None, principal=None):
        if principal is None:
            # Nothing proves the MCP server sent it: count it per caller before
            # anything is written (SPEED-1444). A refusal carrying the server's
            # verified credential is never limited.
            address = refusal_limit.caller_address(request)
            admission = refusal_limit.admit(address)
            if not admission.audit:
                if admission.summary:
                    refusal_limit.audit_rate_limited(
                        request=request, address=address, retry_after=admission.retry_after
                    )
                response = MCPSessionResolverMiddleware._response(request, refusal_limit.RATE_LIMITED)
                response["Retry-After"] = str(admission.retry_after)
                return response
        # Raises on a failed write (ADR §6): the call is then refused with a 500
        # rather than answered without its audit row.
        audit_refused_call(reason=reason, request=request, grant_ref=grant_ref, grant=grant, principal=principal)
        return MCPSessionResolverMiddleware._response(request, reason)

    @staticmethod
    def _response(request, reason):
        status, code, message = REFUSALS[reason]
        response = JsonResponse(
            {
                "code": code,
                "message": message,
                "request_id": getattr(request, "request_id", None),
                "retryable": status in (429, 503),
            },
            status=status,
        )
        response["Cache-Control"] = "no-store"
        if status == 401:
            response["WWW-Authenticate"] = "Bearer"
        return response

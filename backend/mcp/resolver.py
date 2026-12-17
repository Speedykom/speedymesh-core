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
Fabric admits the call synchronously, with no cache (ADR §5, concept step 6;
SPEED-1355): the switches of feature ``mcp`` and the person's request limits
(burst, daily cap, concurrency). A disabled level denies the call with its gate
code and leaves the grant in place, a limit with 429 and Retry-After, an
unreachable governance service with a retryable error, one that cannot serve
the admission at all (an image without the admit routes, a missing scope or
feature configuration) with a non-retryable one. The admitted call holds a
lease that the resolver releases with the call's outcome and latency. Gate 5's
personal opt-in (SPEED-1360) is read from the database on every call; gate 7's
product access classifies the call by its catalogue tool and reads the governing
contract and the product's approved Data Space publications on every call
(``mcp.gates``). Both run before the admission: it counts against the person's burst and daily allowance and a
release does not refund it, so a call that Core refuses is never admitted.
The call must also name an active tool of the catalogue
version Core runs (``declaration_refusal``, SPEED-1990): no tool header, an unknown
or retired tool, a tool that does not own the endpoint called and an unknown catalogue
version are refused with their own codes and audited, before the grant's scopes and the gates are looked at.
With ``MCP_ENABLED`` off every MCP claim is refused (gate 1). Every refusal is
audited; a failed audit write raises, so the call is refused all the same
(ADR §6). Refusals that carry no verified MCP service credential are limited
per caller address before they are audited (SPEED-1444, ``mcp.refusal_limit``):
over ``MCP_REFUSAL_RATE`` they get a 429 and one summary row per window instead
of a row each. Requests that do not claim to be MCP are untouched.
"""

import gzip
import logging
import re
import time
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
from ai_fabric.services import admit_feature_call, release_feature_call
from core.request_id import REQUEST_ID_HEADER

from . import catalogue, gates, metrics, refusal_limit, request_ids
from .audit import (
    CATALOGUE_VERSION_HEADER,
    TOOL_HEADER,
    audit_refused_call,
    audit_tool_call_attempt,
    audit_tool_call_outcome,
    grant_uuid,
    log_call,
    tool_name,
)
from .facade import Facade
from .store import is_mcp_token

logger = logging.getLogger(__name__)

GRANT_HEADER = "HTTP_X_SPEEDYMESH_MCP_GRANT"
# Retry-After of a request limit that Governance answered without a wait (SPEED-1355).
DEFAULT_RETRY_AFTER_SECONDS = 60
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
    # The AI Fabric cannot admit calls until an operator fixes it (SPEED-1355); retrying does not help.
    "fabric_misconfigured": (
        502,
        "AI_GOVERNANCE_MISCONFIGURED",
        "Agent access cannot be confirmed because the AI Fabric is not set up for it. Please contact your administrator.",
    ),
    # The person's request limits in the AI Fabric (SPEED-1355), with Retry-After.
    "call_rate_limited": (429, "CALL_RATE_LIMITED", "Too many agent calls this minute, please retry shortly."),
    "daily_call_cap_reached": (429, "DAILY_CALL_CAP_REACHED", "Your daily number of agent calls is reached."),
    "call_concurrency_limited": (
        429,
        "CALL_CONCURRENCY_LIMITED",
        "Too many of your agent calls are running at once, please retry.",
    ),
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
    # The id the call carries at the AI Fabric (request id plus a nonce): the audit rows keep it
    # next to the request id, so a Core row joins its Governance call event when ids are reused.
    call_id: str | None = None
    # What the rulebook says about the call (SPEED-1990): later gates read the tier and tool from here,
    # never from the header again.
    tool: str | None = None
    tier: str | None = None
    catalogue_version: str | None = None
    # The id that joins the three records of this tool call (``mcp.request_ids``, SPEED-1991).
    parent_request_id: str | None = None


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
    audit copy. The same name is the call metadata the AI Fabric records (SPEED-1355), never an
    argument.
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


def _cannot_serve_admission(exc: AIGovernanceError) -> bool:
    """Whether Governance's answer to an admit request will not pass by itself (SPEED-1355).

    An image without the admit routes (404, 405), a Core token without
    ``ai-call:admit`` or a refused token request, a feature that is not
    configured there (403, 409): none of these is an outage, and a client that
    retries them gets the same answer. A timeout, a 5xx or a rate limit is.
    """
    return not exc.retryable and exc.status_code not in (408, 429)


class MCPSessionResolverMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        request.mcp = None
        grant_ref = request.META.get(GRANT_HEADER)
        bearer = _bearer(request)
        if not _claims_mcp(request, grant_ref, bearer):
            return self.get_response(request)
        self._identify(request)
        if not settings.MCP_ENABLED:
            return self._refuse(request, "mcp_disabled", grant_ref=grant_ref)
        if grant_ref is None:
            return self._without_grant(request, bearer)
        return self._mcp_call(request, grant_ref, bearer)

    @staticmethod
    def _identify(request) -> None:
        """Give the claimed MCP call its parent request id before anything is audited or logged.

        The id the MCP server sent, when usable; otherwise one made up here and counted
        (``mcp.metrics``), so no call is left without an id that joins its records. Each HTTP
        attempt also gets its own id, which the parent id cannot give when several requests share it.
        """
        parent = request_ids.parent_request_id(request.META.get(REQUEST_ID_HEADER))
        request.mcp_parent = parent
        request.mcp_attempt_id = request_ids.new_attempt_id()
        request.mcp_started = time.monotonic()
        if parent.minted:
            metrics.record_parent_id_minted(parent.reason)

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
            facade = Facade()
            resolved = facade.call_grant(grant_ref)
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
        if denial := self._own_gate_denial(request, grant):
            # Before the admission, which spends one of the person's calls.
            return self._refuse(request, denial, grant_ref=grant_ref, grant=grant, principal=principal)
        tool = request.META[TOOL_HEADER]
        call_id = self._call_id(request)
        denial, admission = self._admission(request, grant, call_id)
        if denial:
            return self._refuse(
                request,
                denial,
                grant_ref=grant_ref,
                grant=grant,
                principal=principal,
                retry_after=(admission or {}).get("retry_after"),
                call_id=call_id,
            )
        # The AI Fabric now holds a lease for this call. Every way out of here
        # frees it: a call that Core cannot record is released as refused at
        # once, the rest with the outcome and latency of the view.
        outcome, latency_ms = "refused", 0
        try:
            self._swap_credentials(request, access_token)
            request.mcp = MCPContext(
                service_principal=principal,
                client_id=grant.client_id,
                subject=grant.user.subject,
                grant=str(grant_uuid(grant.id)),
                scopes=tuple(grant.scopes),
                call_id=call_id,
                tool=tool,
                tier=catalogue.tool_by_name(tool)["tier"],
                catalogue_version=request.META[CATALOGUE_VERSION_HEADER],
                parent_request_id=request.mcp_parent.value,
            )
            try:
                audit_tool_call_attempt(grant=grant, request=request, tool=tool)
            except Exception:
                # ADR §6: a call whose attempt cannot be recorded is refused, not run.
                logger.exception("the MCP attempt could not be audited; refusing the call")
                self._finish(request, tool, 503)
                return self._audit_unavailable(request)
            started = time.monotonic()
            outcome = "failed"
            try:
                response = self.get_response(request)
            except Exception:
                try:
                    audit_tool_call_outcome(grant=grant, request=request, tool=tool, status_code=500)
                except Exception:
                    logger.exception("the MCP outcome could not be audited")
                self._finish(request, tool, 500)
                raise
            finally:
                latency_ms = self._elapsed_ms(started)
            refused = False
            if response.status_code == 200 and gates.lists_products(request):
                response = self._filtered_listing(request, response)
            if gates.derived_unsettled(request, response.status_code):
                # A derived tool (SPEED-1993) must say it settled gate 7 for every product behind its answer; one that
                # did not is refused, never leaked. The audit row names the reason.
                logger.error("the derived MCP tool %s answered without settling gate 7; refusing", tool)
                request.mcp_query = {**getattr(request, "mcp_query", {}), "refused": "DERIVED_UNSETTLED"}
                response = self._response(request, "agent_access_denied")
                refused = True
            # An authorization or gate denial is "refused", like the ones before the view; any other 4xx or 5xx is "failed".
            if refused or response.status_code in (401, 403):
                outcome = "refused"
            else:
                outcome = "succeeded" if response.status_code < 400 else "failed"
            if response.status_code < 400:
                self._note_use(facade, grant)
            try:
                audit_tool_call_outcome(grant=grant, request=request, tool=tool, status_code=response.status_code)
            except Exception:
                # The read already ran; a 503 tells the caller its record is missing.
                logger.exception("the MCP outcome could not be audited; answering 503")
                self._finish(request, tool, 503)
                return self._audit_unavailable(request)
            self._finish(request, tool, response.status_code)
            return response
        finally:
            self._release(admission, call_id, outcome, latency_ms)

    @classmethod
    def _filtered_listing(cls, request, response):
        """Gate 7 on a listing: only the products agents may reach leave Core.

        GZipMiddleware runs inside this middleware, so the answer may already be
        compressed: a gzip body is filtered decompressed and leaves uncompressed.
        An answer the filter cannot read, in any other encoding included, is
        refused with AGENT_ACCESS_DENIED, never passed on unfiltered (ADR §5).
        """
        encoding = response.get("Content-Encoding", "").strip().lower()
        try:
            content = gzip.decompress(response.content) if encoding == "gzip" else response.content
            body = gates.filter_listing(content) if encoding in ("", "gzip") else None
        except Exception:
            logger.exception("an MCP listing could not be filtered; denying it")
            body = None
        if body is None:
            return cls._response(request, "agent_access_denied")
        response.content = body
        if encoding:
            del response["Content-Encoding"]
        if response.has_header("Content-Length"):
            response["Content-Length"] = str(len(body))
        return response

    @staticmethod
    def _note_use(facade, grant) -> None:
        """Remember a call the endpoint accepted as the grant's last use (connected-apps page)."""
        try:
            facade.store.touch_grant(grant.id)
        except Exception:
            # Only feeds the connected-apps page; a call is never refused over it.
            logger.warning("the MCP grant's last use could not be noted", exc_info=True)

    @staticmethod
    def _finish(request, tool, status_code: int) -> None:
        """The metric and the one log line of an accepted call, whatever its outcome."""
        outcome = "succeeded" if status_code < 400 else "failed"
        metrics.record_call(tool, outcome, getattr(request, "mcp_started", None))
        log_call(request, tool=tool, outcome=outcome, status_code=status_code)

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
    def _call_id(request) -> str:
        """The call's id at the AI Fabric (ADR §6): the parent request id plus a suffix.

        Governance keeps one record per id and answers a second admission of
        the same id with 409 CALL_ALREADY_RECORDED. A client may set
        X-Request-ID, and one that retries a 429 with the same value would get
        a permanent error, and two Core requests of one tool call would share a
        lease. ``request_ids.call_id`` keeps the parent id as the prefix and
        adds a suffix unique to the request, so the records still join on it.
        """
        return request_ids.call_id(request.mcp_parent.value)

    @staticmethod
    def _admission(request, grant, call_id) -> tuple[str | None, dict | None]:
        """Admit the call in the AI Fabric (SPEED-1355): gates 1 to 5 and the request limits.

        Asked on every call, never cached. A denial suspends nothing in Core:
        the grant stays, and the next call is admitted again. Returns the
        refusal reason (or None) and the admission.
        """
        try:
            admission = admit_feature_call(
                feature_id=settings.MCP_FABRIC_FEATURE_ID,
                current_user={"id": grant.user.subject},
                # The same check as the audit rows, so both records name the same tool.
                tool=request.META[TOOL_HEADER],
                product_id="",
                request_id=call_id,
                timeout=settings.MCP_GOVERNANCE_TIMEOUT_SECONDS,
            )
        except AIGovernanceError as exc:
            if _cannot_serve_admission(exc):
                logger.error(
                    "AI Fabric cannot admit MCP calls and will not until it is fixed: %s (HTTP %s)",
                    exc.code,
                    exc.status_code,
                )
                return "fabric_misconfigured", None
            logger.warning("AI Fabric admission of an MCP call failed: %s", exc.code)
            return "fabric_unavailable", None
        except Exception:
            logger.exception("AI Fabric admission of an MCP call failed")
            return "fabric_unavailable", None
        return gates.admission_denial(admission), admission

    @staticmethod
    def _release(admission, call_id, outcome, latency_ms) -> None:
        """Free the call's lease and record its outcome. Never fails the call:
        an unreleased lease expires and is recorded as expired."""
        lease_id = (admission or {}).get("lease_id")
        if not lease_id:
            return
        try:
            release_feature_call(
                lease_id=lease_id,
                outcome=outcome,
                latency_ms=latency_ms,
                request_id=call_id,
                # Shorter than the admission's: it runs after the view, so a slow Governance adds it to the answer.
                timeout=settings.MCP_GOVERNANCE_RELEASE_TIMEOUT_SECONDS,
            )
        except Exception:
            logger.warning("could not release an MCP call lease; it will expire", exc_info=True)

    @staticmethod
    def _elapsed_ms(started: float) -> int:
        return max(int((time.monotonic() - started) * 1000), 0)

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
    def _refuse(request, reason, *, grant_ref=None, grant=None, principal=None, retry_after=None, call_id=None):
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
                metrics.record_call(None, "denied", getattr(request, "mcp_started", None))
                metrics.record_refusal(refusal_limit.RATE_LIMITED)
                log_call(request, tool=None, outcome="denied", status_code=429, reason=refusal_limit.RATE_LIMITED)
                response = MCPSessionResolverMiddleware._response(request, refusal_limit.RATE_LIMITED)
                response["Retry-After"] = str(admission.retry_after)
                return response
        # Raises on a failed write (ADR §6): the call is then refused with a 500
        # rather than answered without its audit row.
        audit_refused_call(
            reason=reason, request=request, grant_ref=grant_ref, grant=grant, principal=principal, call_id=call_id
        )
        metrics.record_call(request.META.get(TOOL_HEADER), "denied", getattr(request, "mcp_started", None))
        metrics.record_refusal(reason)
        log_call(request, tool=tool_name(request), outcome="denied", status_code=None, reason=reason)
        return MCPSessionResolverMiddleware._response(request, reason, retry_after)

    @staticmethod
    def _response(request, reason, retry_after=None):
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
        if status == 429:
            # Governance may answer a limit without a wait; a client that gets no header retries at once.
            valid = isinstance(retry_after, int) and not isinstance(retry_after, bool) and retry_after > 0
            response["Retry-After"] = str(retry_after if valid else DEFAULT_RETRY_AFTER_SECONDS)
        return response

import base64
import binascii
import logging
from urllib.parse import unquote, urlencode, urlsplit

from django.conf import settings
from django.db import transaction
from django.http import Http404, HttpResponse, HttpResponseRedirect, JsonResponse
from django.template.loader import render_to_string
from django.utils import timezone
from redis.exceptions import RedisError
from rest_framework.permissions import AllowAny
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from ai_fabric.service_auth import FabricServiceJWTAuthentication, IsFabricServicePrincipal
from utils.flags import is_true
from utils.keycloak_auth import retrieve_verified_token_claims

from . import client_trust, cors
from .audit import audit_opt_in_change
from .client_metadata import is_metadata_client_id, resolve_metadata_client
from .facade import (
    Facade,
    OAuthError,
    _same,
    chosen_scopes,
    evaluate_fabric_gate,
    evaluate_opt_in_gate,
    offered_scopes,
    redirect_with,
)
from .keycloak import KeycloakError
from .models import AgentAccessOptIn, OAuthClient
from .oauth import (
    ClientRegistrationEndpoint,
    authorization_server_metadata,
    issuer_url,
    protected_resource_metadata,
    server,
)
from .store import token_hash

logger = logging.getLogger(__name__)

NO_STORE = {"Cache-Control": "no-store", "Pragma": "no-cache"}
PAGE_HEADERS = {
    **NO_STORE,
    # No form-action directive: browsers apply it to the redirect back to the agent.
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
}
SCOPE_DESCRIPTIONS = {
    "mcp:read": "Read the data products, contracts, pipelines, lineage and dashboards you can already see.",
    "mcp:write": "Make changes on your behalf, such as creating or updating access requests.",
    "mcp:admin": "Use the administrative operations your SpeedyMesh role allows.",
}
CONSENT_COOKIE = "speedymesh_mcp_consent"
COOKIE_PATH = "/api/mcp/oauth/"


def _consent_cookie(pending_id: str) -> str:
    """Per-request cookie name, so parallel authorizations in one browser coexist."""
    return f"{CONSENT_COOKIE}_{token_hash(pending_id)[:16]}"


def _page(template: str, context: dict, status: int = 200) -> HttpResponse:
    response = HttpResponse(render_to_string(f"mcp/{template}", context), status=status)
    for header, value in PAGE_HEADERS.items():
        response[header] = value
    return response


def error_page(message: str, status: int = 400) -> HttpResponse:
    return _page("error.html", {"message": message}, status)


def _redirect(url: str) -> HttpResponseRedirect:
    response = HttpResponseRedirect(url)
    response.status_code = 303
    for header, value in NO_STORE.items():
        response[header] = value
    return response


def _oauth_error(exc: OAuthError) -> JsonResponse:
    return JsonResponse({"error": exc.error, "error_description": exc.description}, status=exc.status, headers=NO_STORE)


def _get_client(client_id) -> OAuthClient | None:
    if not isinstance(client_id, str) or not client_id:
        return None
    if is_metadata_client_id(client_id):
        # A URL is never a registered client: it is verified through its metadata
        # document, and a document that cannot be fetched or validated denies (SPEED-1398).
        return resolve_metadata_client(client_id)
    return OAuthClient.objects.filter(client_id=client_id).first()


class FacadeView(APIView):
    """Reached before any user signs in: no bearer, exempt from the Keycloak
    middleware (core/settings.py). With MCP_ENABLED off the facade refuses new
    connections, so every endpoint answers 404 (ADR 2026-10-09 §2).

    ``cors_policy`` is what a browser page on another origin may do (mcp/cors.py,
    SPEED-1477). None, the default, leaves it to the portal's CORS settings, which
    is what the portal's own bearer views need (grants, the opt-in switch).
    Only an explicit ``DISCOVERY`` or ``CLIENT_ENDPOINT`` opens a view to other
    origins; ``NONE`` closes it to every origin, the portal's included."""

    authentication_classes = []
    permission_classes = [AllowAny]
    cors_policy = None

    def initial(self, request, *args, **kwargs):
        # Before throttling, so a disabled facade never answers anything but 404.
        if not settings.MCP_ENABLED:
            raise Http404
        super().initial(request, *args, **kwargs)


class ProtectedResourceMetadataView(FacadeView):
    cors_policy = cors.DISCOVERY

    def get(self, request):
        return JsonResponse(protected_resource_metadata())


class AuthorizationServerMetadataView(FacadeView):
    cors_policy = cors.DISCOVERY

    def get(self, request):
        return JsonResponse(dict(authorization_server_metadata()))


class ClientRegistrationView(FacadeView):
    cors_policy = cors.CLIENT_ENDPOINT
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "mcp_register"

    def post(self, request):
        return server.create_endpoint_response(ClientRegistrationEndpoint.ENDPOINT_NAME, request._request)


class AuthorizeView(FacadeView):
    cors_policy = cors.NONE

    def get(self, request):
        params = request.query_params
        client = _get_client(params.get("client_id"))
        if client is None:
            if is_metadata_client_id(params.get("client_id")):
                return error_page("The agent's client metadata document could not be verified.")
            return error_page("The agent client is not registered with this SpeedyMesh platform.")
        redirect_uri = params.get("redirect_uri") or client.get_default_redirect_uri()
        if not redirect_uri or not client.check_redirect_uri(redirect_uri):
            # Never redirect to an unverified URI (RFC 6749 §4.1.2.1).
            return error_page("The redirect URI does not match the agent's registration.")
        if not params.get("state"):
            return error_page(
                "This sign-in link is incomplete. It was probably cut off when it was copied. "
                "Start the sign-in again and open the whole link."
            )
        try:
            login_url = Facade().start_authorization(client, {**params.dict(), "redirect_uri": redirect_uri})
        except OAuthError as exc:
            return _redirect(
                redirect_with(
                    redirect_uri,
                    error=exc.error,
                    error_description=exc.description,
                    state=params.get("state"),
                    iss=issuer_url(),
                )
            )
        return _redirect(login_url)


class CallbackView(FacadeView):
    """Keycloak returns the signed-in user here; the Keycloak code never reaches the agent."""

    cors_policy = cors.NONE

    def get(self, request):
        facade = Facade()
        state = request.query_params.get("state")
        pending = facade.store.get_pending(state) if state else None
        if pending is None or pending.user is not None:
            return error_page("This sign-in request has expired or was already used.")
        code = request.query_params.get("code")
        if request.query_params.get("error") or not code:
            facade.store.pop_pending(pending.id)
            return _redirect(_client_error_url(pending, "access_denied", "SpeedyMesh sign-in did not complete"))
        try:
            pending = facade.complete_login(pending, code)
        except KeycloakError:
            logger.exception("Keycloak sign-in for an MCP authorization failed")
            facade.store.pop_pending(pending.id)
            return _redirect(_client_error_url(pending, "server_error", "SpeedyMesh sign-in failed"))
        # The policy gates run before the consent screen (ADR §3) and again on approval,
        # because a switch may change while the screen is open.
        decision = _consent_gates(pending.user)
        if not decision.allowed:
            facade.store.pop_pending(pending.id)
            facade.deny(pending, reason=decision.gate or "fabric_switch")
            return _redirect(_client_error_url(pending, "access_denied", decision.reason))
        response = _redirect(f"{issuer_url()}/consent/?{urlencode({'request': pending.id})}")
        response.set_cookie(
            _consent_cookie(pending.id),
            pending.consent_csrf,
            max_age=settings.MCP_PENDING_TTL,
            path=COOKIE_PATH,
            secure=settings.MCP_PUBLIC_URL.startswith("https://"),
            httponly=True,
            samesite="Lax",
        )
        return response


def _consent_gates(user):
    """Gates 1 to 5 at consent: the AI Fabric switches, then the user's own opt-in (SPEED-1360)."""
    decision = evaluate_fabric_gate(user)
    return evaluate_opt_in_gate(user) if decision.allowed else decision


def _client_error_url(pending, error: str, description: str) -> str:
    return redirect_with(
        pending.redirect_uri, error=error, error_description=description, state=pending.state, iss=issuer_url()
    )


class ConsentView(FacadeView):
    """SpeedyMesh's own consent screen, bound to the browser that completed the Keycloak login."""

    cors_policy = cors.NONE

    @staticmethod
    def _load(request, facade, pending_id, csrf):
        pending = facade.store.get_pending(pending_id) if isinstance(pending_id, str) and pending_id else None
        if pending is None or pending.user is None or pending.consent_csrf is None:
            return None
        if not _same(request.COOKIES.get(_consent_cookie(pending.id)), pending.consent_csrf):
            return None
        if csrf is not None and not _same(csrf, pending.consent_csrf):
            return None
        return pending

    def get(self, request):
        facade = Facade()
        pending = self._load(request, facade, request.query_params.get("request"), None)
        if pending is None:
            return error_page("This consent request has expired or belongs to another browser.")
        client = _get_client(pending.client_id)
        if client is None:
            return error_page("The agent client is no longer registered.")
        user = pending.user
        signed_in_as = user.name or user.username or user.subject
        if user.email:
            signed_in_as = f"{signed_in_as} ({user.email})"
        return _page(
            "consent.html",
            {
                "agent": client.client_metadata.get("client_name") or client.client_id,
                "client_id": client.client_id,
                "client_host": urlsplit(client.client_id).netloc if is_metadata_client_id(client.client_id) else None,
                "redirect_host": urlsplit(pending.redirect_uri).netloc or pending.redirect_uri,
                "signed_in_as": signed_in_as,
                "organization": user.organization,
                # One checkbox per permission: read is fixed, the rest start unticked (SPEED-1990).
                "scopes": [
                    {
                        "name": scope,
                        "description": SCOPE_DESCRIPTIONS.get(scope, ""),
                        "fixed": scope == client_trust.READ_SCOPE,
                    }
                    for scope in offered_scopes(pending, client)
                ],
                "capped": client.is_read_only_client,
                "cap_reason": client_trust.CAP_REASON,
                "action_url": f"{issuer_url()}/consent/",
                "request_id": pending.id,
                "csrf": pending.consent_csrf,
            },
        )

    def post(self, request):
        facade = Facade()
        checked = self._load(request, facade, request.POST.get("request"), request.POST.get("csrf") or "")
        # Taking the pending authorization out of the store makes the decision one-time.
        pending = facade.store.pop_pending(checked.id) if checked else None
        if pending is None or pending.user is None:
            return error_page("This consent request has expired or belongs to another browser.")
        client = _get_client(pending.client_id)
        if request.POST.get("decision") != "approve" or client is None:
            facade.deny(pending, reason="user")
            response = _redirect(_client_error_url(pending, "access_denied", "The user denied access"))
        elif not client.check_redirect_uri(pending.redirect_uri):
            # A metadata document can change while the screen is open; never redirect
            # to a URI it no longer lists (RFC 6749 §4.1.2.1).
            facade.deny(pending, reason="redirect_uri_changed")
            response = error_page("The redirect URI no longer matches the agent's registration.")
        elif not (granted := chosen_scopes(offered_scopes(pending, client), request.POST.getlist("scope"))):
            facade.deny(pending, reason="no_permission_selected")
            response = _redirect(_client_error_url(pending, "access_denied", "No permission was selected"))
        else:
            decision = _consent_gates(pending.user)
            if not decision.allowed:
                facade.deny(pending, reason=decision.gate or "fabric_switch")
                response = _redirect(_client_error_url(pending, "access_denied", decision.reason))
            else:
                # Only what was offered and ticked, recomputed now: the client entry may have changed
                # while the screen was open.
                pending.scopes = granted
                response = _redirect(facade.approve(pending, client))
        response.delete_cookie(_consent_cookie(pending.id), path=COOKIE_PATH)
        return response


def _authenticate_client(request) -> OAuthClient:
    """Token and revocation endpoint client authentication (none, client_secret_basic/post)."""
    header = request.META.get("HTTP_AUTHORIZATION", "")
    # Accept "basic" in any case.
    if header[:6].lower() == "basic ":
        try:
            decoded = base64.b64decode(header[6:], validate=True).decode()
        except (binascii.Error, UnicodeDecodeError):
            raise OAuthError("invalid_client", "Malformed client credentials", 401) from None
        client_id, _, secret = (unquote(part) for part in decoded.partition(":"))
        method = "client_secret_basic"
    elif request.POST.get("client_secret"):
        client_id, secret, method = (
            request.POST.get("client_id"),
            request.POST.get("client_secret"),
            "client_secret_post",
        )
    else:
        client_id, secret, method = request.POST.get("client_id"), None, "none"
    client = _get_client(client_id)
    if client is None or not client.check_endpoint_auth_method(method, "token"):
        raise OAuthError("invalid_client", "Client authentication failed", 401)
    if method != "none" and not client.check_client_secret(secret):
        raise OAuthError("invalid_client", "Client authentication failed", 401)
    return client


class TokenView(FacadeView):
    cors_policy = cors.CLIENT_ENDPOINT

    def post(self, request):
        facade = Facade()
        try:
            client = _authenticate_client(request)
            grant_type = request.POST.get("grant_type")
            if not client.check_grant_type(grant_type):
                raise OAuthError("unauthorized_client", "The client may not use this grant type")
            if grant_type == "authorization_code":
                body = facade.exchange_code(client, request.POST)
            elif grant_type == "refresh_token":
                body = facade.exchange_refresh_token(client, request.POST)
            else:
                raise OAuthError("unsupported_grant_type", "Only authorization_code and refresh_token")
        except OAuthError as exc:
            return _oauth_error(exc)
        return JsonResponse(body, headers=NO_STORE)


class RevokeView(FacadeView):
    cors_policy = cors.NONE

    def post(self, request):
        try:
            client = _authenticate_client(request)
        except OAuthError as exc:
            return _oauth_error(exc)
        token = request.POST.get("token")
        if not token:
            return _oauth_error(OAuthError("invalid_request", "token is required"))
        # Unknown tokens and other clients' tokens are ignored (RFC 7009 §2.2).
        Facade().revoke_token(client, token)
        return HttpResponse(status=200, headers=NO_STORE)


class IntrospectView(FacadeView):
    """RFC 7662 for the MCP server only: its Keycloak service JWT (``svc-speedymesh-mcp``,
    verified by FabricServiceJWTAuthentication) with the scope ``mcp:introspect`` (ADR §4)."""

    cors_policy = cors.NONE
    authentication_classes = [FabricServiceJWTAuthentication]
    permission_classes = [IsFabricServicePrincipal]

    def post(self, request):
        principal = request.user
        if (
            principal.principal_id != settings.MCP_SERVICE_PRINCIPAL
            or settings.MCP_SERVICE_SCOPE not in principal.scopes
        ):
            return JsonResponse({"error": "forbidden"}, status=403, headers=NO_STORE)
        return JsonResponse(Facade().introspect(request.POST.get("token") or ""), headers=NO_STORE)


class GrantsView(FacadeView):
    """A portal user's MCP grants; ``super_admin`` may list and revoke anyone's.

    Authenticated with the portal's Keycloak bearer, verified with signature,
    expiry and ``azp`` (the app client only). Not exempt from the Keycloak
    middleware, which checks the scopes below like for the notification API.

    A portal API: the portal origin calls it with that bearer, so the portal's
    CORS settings apply (the default ``cors_policy`` None), not the facade's."""

    keycloak_scopes = {"GET": "user:read", "DELETE": "user:update"}

    def _caller(self, request):
        claims = retrieve_verified_token_claims(request)
        if not claims or not claims.get("sub"):
            return None
        roles = (claims.get("realm_access") or {}).get("roles") or []
        return claims["sub"], settings.MCP_ADMIN_ROLE in roles

    def get(self, request):
        caller = self._caller(request)
        if caller is None:
            return JsonResponse({"error": "invalid_token"}, status=401, headers=NO_STORE)
        subject, is_admin = caller
        everyone = is_admin and is_true(request.query_params.get("all"))
        store = Facade().store
        grants = store.list_grants(None if everyone else subject)
        return JsonResponse({"grants": [_grant_view(g, *store.grant_usage(g.id)) for g in grants]}, headers=NO_STORE)

    def delete(self, request, grant_ref=None):
        caller = self._caller(request)
        if caller is None:
            return JsonResponse({"error": "invalid_token"}, status=401, headers=NO_STORE)
        subject, is_admin = caller
        facade = Facade()
        reason = "admin_revocation" if is_admin else "user_revocation"
        if grant_ref is None:
            return JsonResponse({"revoked": facade.revoke_user_grants(subject, reason=reason, actor=subject)})
        grant = next((g for g in facade.store.list_grants(None) if token_hash(g.id)[:32] == grant_ref), None)
        if grant is None or (grant.user.subject != subject and not is_admin):
            return JsonResponse({"error": "not_found"}, status=404, headers=NO_STORE)
        facade.revoke_grant(grant.id, reason=reason, actor=subject)
        return HttpResponse(status=204, headers=NO_STORE)


class AgentAccessView(FacadeView):
    """The user's own switch "my account and data are reachable by agents" (SPEED-1360).

    Off by default. Only the signed-in user reads and changes their own switch,
    with the portal's Keycloak bearer like ``GrantsView``; there is no
    administrator override. Under ``/api/mcp/``, which the session resolver
    never lets an MCP call reach (ADR §5: an agent can never switch its own
    access on). Answers 404 while MCP_ENABLED is off, like the whole facade.

    Every change is audited in the same transaction, so a change whose audit
    row cannot be written is rolled back. Switching off suspends the user's
    open grants (the next call is denied with USER_OPT_OUT). Switching on
    again revokes those grants, which can never act again (``mcp.gates``), so
    the agent signs in and asks for consent anew.
    """

    keycloak_scopes = {"GET": "user:read", "PUT": "user:update"}

    def _subject(self, request) -> str | None:
        if getattr(request, "mcp", None) is not None:
            return None  # never through an agent, even if the resolver let it pass
        claims = retrieve_verified_token_claims(request)
        return claims.get("sub") if claims else None

    def get(self, request):
        subject = self._subject(request)
        if subject is None:
            return JsonResponse({"error": "invalid_token"}, status=401, headers=NO_STORE)
        return JsonResponse(_opt_in_view(AgentAccessOptIn.objects.filter(subject=subject).first()), headers=NO_STORE)

    def put(self, request):
        subject = self._subject(request)
        if subject is None:
            return JsonResponse({"error": "invalid_token"}, status=401, headers=NO_STORE)
        enabled = request.data.get("enabled") if isinstance(request.data, dict) else None
        if not isinstance(enabled, bool) or set(request.data) != {"enabled"}:
            return JsonResponse(
                {
                    "error": "invalid_request",
                    "error_description": 'Send exactly {"enabled": true} or {"enabled": false}.',
                },
                status=400,
                headers=NO_STORE,
            )
        facade = Facade()
        with transaction.atomic():
            opt_in, _ = AgentAccessOptIn.objects.select_for_update().get_or_create(subject=subject)
            changed = opt_in.enabled != enabled
            if changed:
                opt_in.enabled = enabled
                if enabled:
                    opt_in.enabled_at = timezone.now()
                opt_in.save()
                audit_opt_in_change(subject=subject, enabled=enabled, open_grants=_open_grants(facade, subject))
        revoked = 0
        if changed and enabled:
            # Grants from before this switch-on are suspended for good (mcp.gates);
            # revoking them drops their Keycloak tokens and makes the agent re-consent.
            try:
                revoked = facade.revoke_user_grants(subject, reason="agent_access_switched_on_again", actor=subject)
            except RedisError:
                logger.exception("could not revoke the suspended MCP grants; the opt-in gate still denies them")
        return JsonResponse({**_opt_in_view(opt_in), "changed": changed, "revoked_grants": revoked}, headers=NO_STORE)


def _open_grants(facade, subject) -> int | None:
    """How many grants the change suspends or ends, for the audit row; None when unknown."""
    try:
        return len(facade.store.list_grants(subject))
    except RedisError:
        return None


def _opt_in_view(opt_in: AgentAccessOptIn | None) -> dict:
    return {
        "enabled": bool(opt_in and opt_in.enabled),
        "enabled_at": opt_in.enabled_at.isoformat() if opt_in and opt_in.enabled and opt_in.enabled_at else None,
        "changed_at": opt_in.changed_at.isoformat() if opt_in else None,
    }


def _grant_view(grant, last_used_at: float | None = None, expires_at: float | None = None) -> dict:
    """Public view of a grant: no tokens, and a handle instead of the grant reference.

    ``last_used_at`` and ``expires_at`` are epoch seconds (``created_at`` is too), None when unknown:
    a grant never used says so, and one whose lifetime cannot be read has no expiry shown.
    ``client_name_self_declared`` is true for every grant today: the name is what the app told
    SpeedyMesh when it registered, nothing has vetted it (the client class registry of RFC 0010 will).
    """
    return {
        "id": token_hash(grant.id)[:32],
        "client_id": grant.client_id,
        "client_name": grant.client_name,
        "scopes": grant.scopes,
        "client_name_self_declared": True,
        "created_at": grant.created_at,
        "last_used_at": last_used_at,
        "expires_at": expires_at,
        "subject": grant.user.subject,
        "username": grant.user.username,
        "organization": grant.user.organization,
    }

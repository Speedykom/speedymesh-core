"""Cross-origin access of the MCP OAuth facade for browser based clients (SPEED-1477, ADR 2026-10-09 §3).

Desktop and CLI agents never meet CORS. A client that runs in a browser tab
(MCP Inspector, a web based assistant) reads the discovery documents, registers
and exchanges its code with ``fetch``, and the browser refuses to hand it the
answers unless the facade says so. A facade view declares its answer as
``cors_policy``; the middleware below applies it.

For the views that declare one, the facade, not the portal's CORS settings,
decides. ``corsheaders`` is global (``CORS_ALLOW_CREDENTIALS`` is on for the
portal, and it sets ``Access-Control-Allow-Credentials`` on any request that
carries an ``Origin``), so this middleware sits in front of it and, on such a
route, answers the preflight itself and replaces whatever ``Access-Control-*``
headers came back. A routing or settings change cannot widen it.

A view that declares no policy (``cors_policy`` None, the default) is not
touched: the portal's CORS settings answer for it, exactly as for any other
portal API. That is what the portal's own bearer views under ``api/mcp/`` need,
such as the grants API and a user's opt-in switch, which the portal origin
calls with a Keycloak bearer. Nothing becomes public by omission, because only
an explicit ``DISCOVERY`` or ``CLIENT_ENDPOINT`` opens anything to other origins.

- ``DISCOVERY``: the two metadata documents. Public by design, any origin.
- ``CLIENT_ENDPOINT``: dynamic client registration and the token endpoint, which
  serve public clients with PKCE. Neither reads a cookie or a bearer, so the
  caller's origin carries no authority. A page cannot keep a secret, so only
  public clients are for it: a request that carries client credentials gets no
  allow header (``carries_client_credentials``), and a registration that arrives
  from another origin must ask for ``token_endpoint_auth_method`` ``none``
  (``is_cross_origin``, checked in mcp/oauth.py). Otherwise any site could
  register a confidential client and use it, since a form body with
  ``client_secret`` is a simple request that needs no preflight.
- ``NONE``: authorization, callback, consent, revocation, introspection. The
  first three are top level navigations and the last two are not for browsers.
  Declared on each of them: any ``Access-Control-*`` header is removed and a
  preflight is refused, even from an origin the portal trusts.

Both allowing policies answer ``Access-Control-Allow-Origin: *`` and never
``Access-Control-Allow-Credentials``. A browser refuses to expose a response
that carries ``*`` to a request made with credentials, so the portal session
stays unreadable whatever the page does. The origin is not reflected, which
also keeps the answer the same for every caller and cache. Only the methods
and request headers each endpoint needs are allowed. A 5xx answer carries no
CORS headers at all: with ``DEBUG`` on it is a traceback.

With ``MCP_ENABLED`` off the middleware does nothing: the facade answers 404
and gets no cross-origin answer of its own.
"""

from dataclasses import dataclass
from urllib.parse import urlsplit

from django.conf import settings
from django.http import HttpResponse
from django.urls import Resolver404, resolve
from django.utils.cache import patch_vary_headers

#: Routes of the facade: ``api/mcp/`` (api/urls.py) and ``.well-known/`` (core/urls.py).
MCP_PATH_PREFIXES = ("/api/mcp/", "/.well-known/")
#: How long a browser may reuse a preflight answer, in seconds.
PREFLIGHT_MAX_AGE = 600
#: Form fields that authenticate a client at the token endpoint (RFC 6749 §2.3.1, RFC 7523 §2.2).
CLIENT_CREDENTIAL_FIELDS = ("client_secret", "client_assertion")


@dataclass(frozen=True)
class CORSPolicy:
    """What a route allows a browser page on another origin to do.

    ``methods`` is what the page may request; ``headers`` the non-simple request
    headers it may send, lower case. No methods means no cross-origin use.
    ``public_clients_only`` withholds the allow header from a request that carries
    client credentials, so the page cannot read what a secret unlocked.
    """

    methods: tuple[str, ...] = ()
    headers: tuple[str, ...] = ()
    public_clients_only: bool = False


DISCOVERY = CORSPolicy(methods=("GET", "HEAD"), headers=("accept", "mcp-protocol-version"))
CLIENT_ENDPOINT = CORSPolicy(methods=("POST",), headers=("accept", "content-type"), public_clients_only=True)
NONE = CORSPolicy()


def _is_preflight(request) -> bool:
    return (
        request.method == "OPTIONS"
        and "Origin" in request.headers
        and "Access-Control-Request-Method" in request.headers
    )


def carries_client_credentials(request) -> bool:
    """Whether the request authenticates its client, or tries to.

    The token endpoint takes a secret from an ``Authorization: Basic`` header or from the form
    field ``client_secret`` (``_authenticate_client`` in mcp/views.py). This is wider on purpose:
    an ``Authorization`` header of any scheme and any form field that names a secret or an
    assertion, even an empty one, so a new way to authenticate cannot be added there and stay
    readable here. A form body that cannot be parsed counts as one that carries a secret.
    """
    if "Authorization" in request.headers:
        return True
    try:
        form = request.POST
    except Exception:
        return True
    return any(field in form for field in CLIENT_CREDENTIAL_FIELDS)


def is_cross_origin(request) -> bool:
    """Whether the request names an origin other than the facade's own.

    That is what a page on another site sends, ``null`` included. A desktop or CLI agent sends
    no ``Origin`` header at all, and a page of the facade's own origin is not cross-origin.
    """
    origin = request.headers.get("Origin")
    own = urlsplit(settings.MCP_PUBLIC_URL)
    return origin is not None and origin != f"{own.scheme}://{own.netloc}"


def _withheld(request, policy: CORSPolicy) -> bool:
    return policy.public_clients_only and carries_client_credentials(request)


def _requested_headers(request) -> set[str]:
    raw = request.headers.get("Access-Control-Request-Headers", "")
    return {name.strip().lower() for name in raw.split(",") if name.strip()}


class MCPBrowserClientCORSMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        policy = self._policy(request)
        if policy is None:
            return self.get_response(request)
        if _is_preflight(request):
            return self._preflight(request, policy)
        response = self.get_response(request)
        self._apply(request, response, policy)
        return response

    @staticmethod
    def _policy(request) -> CORSPolicy | None:
        """The policy the routed view declares. None when it declares none, or when the
        route is not a facade view: the request then goes to the portal's CORS
        middleware untouched, and nothing is added to or removed from its answer."""
        if not settings.MCP_ENABLED or not request.path_info.startswith(MCP_PATH_PREFIXES):
            return None
        try:
            match = resolve(request.path_info)
        except Resolver404:
            return None
        return getattr(getattr(match.func, "view_class", None), "cors_policy", None)

    @staticmethod
    def _preflight(request, policy: CORSPolicy) -> HttpResponse:
        method = request.headers["Access-Control-Request-Method"].upper()
        allowed = (
            method in policy.methods
            and _requested_headers(request) <= set(policy.headers)
            and not _withheld(request, policy)
        )
        if not allowed:
            # No allow headers: the browser fails the preflight and sends nothing.
            response = HttpResponse(status=403)
        else:
            response = HttpResponse(status=200)
            response["Access-Control-Allow-Origin"] = "*"
            response["Access-Control-Allow-Methods"] = ", ".join((*policy.methods, "OPTIONS"))
            response["Access-Control-Allow-Headers"] = ", ".join(policy.headers)
            response["Access-Control-Max-Age"] = str(PREFLIGHT_MAX_AGE)
        response["Content-Length"] = "0"
        patch_vary_headers(response, ("Access-Control-Request-Method", "Access-Control-Request-Headers"))
        return response

    @staticmethod
    def _apply(request, response, policy: CORSPolicy) -> None:
        """Replace what the portal's CORS middleware added with the facade's own answer."""
        for name in [name for name in response.headers if name.lower().startswith("access-control-")]:
            del response[name]
        # No allow header on a server error (a traceback with DEBUG on) or on the answer to
        # a request with a client secret: the browser then refuses to expose it to the page.
        if not policy.methods or response.status_code >= 500 or _withheld(request, policy):
            return
        # Other errors included: a client has to read ``invalid_grant`` to recover.
        response["Access-Control-Allow-Origin"] = "*"

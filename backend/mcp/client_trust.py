"""How far an agent client is trusted (SPEED-1990, RFC 0010 step 3).

One ceiling holds for every client: only ``GRANTABLE_SCOPES`` (``mcp:read``) may be granted,
whoever the client is and whatever its document or registration lists, until the tools that
need more exist. Raising the ceiling is one reviewed change to that constant. Beyond it,
the address rule below applies.

Only a client identified by a Client ID Metadata Document, whose redirects are all
HTTPS on the host that publishes the document, may be granted more than read-only:
that is the one client that demonstrably controls where the authorization code goes.
Every other client is capped at ``mcp:read`` even once the ceiling is raised:

* a self-registered client (its ``client_id`` is not an HTTPS document URL), whatever
  its redirects, because nothing proves who registered it;
* a client with any redirect that is not HTTPS (a loopback address or an app scheme such
  as ``cursor://``), which any program on the user's machine can listen on or register;
* a client with no redirect, or one on a host other than the one that publishes its document.

Where the cap applies:

* at registration and when a metadata document is read: the scope is reduced to the cap
  (a client that asks for everything the server advertises still connects);
* at consent: the permissions offered are the intersection of what was asked,
  what the client's entry allows and this cap (``mcp.views.ConsentView``);
* when the registry entry is edited: ``OAuthClient.save`` refuses a scope above the cap,
  and ``OAuthClient.get_allowed_scope`` applies it to rows edited some other way;
* when a refresh token is redeemed: the scopes are cut to what the client may be granted now,
  so a grant issued before the cap does not keep its old scopes.

The client class registry of a later story decides what a self-registered client may
be granted beyond this.

No Django models: ``mcp.models`` imports this module.
"""

from collections.abc import Iterable
from urllib.parse import urlsplit

READ_SCOPE = "mcp:read"
READ_ONLY_SCOPES = (READ_SCOPE,)
# The ceiling for every client. Raise it in a reviewed change when tools that need more exist.
GRANTABLE_SCOPES = (READ_SCOPE,)
CAP_REASON = "SpeedyMesh cannot yet tie this app to the address it returns to, so it can only be given read access."


def is_https(uri: object) -> bool:
    if not isinstance(uri, str):
        return False
    try:
        parsed = urlsplit(uri)
    except ValueError:
        return False
    return parsed.scheme.lower() == "https" and bool(parsed.hostname)


def is_read_only_client(client_id: str, redirect_uris: Iterable[object]) -> bool:
    """Whether this client may be granted no more than ``mcp:read``.

    True unless ``client_id`` is an HTTPS metadata document URL and every redirect URI
    is HTTPS on the host of that document. A client with no redirect URI is capped too:
    nothing says where it returns to.
    """
    if not is_https(client_id):
        return True
    uris = list(redirect_uris)
    if not uris:
        return True
    host = urlsplit(client_id).hostname
    return not all(is_https(uri) and urlsplit(uri).hostname == host for uri in uris)


def cap_scopes(scopes: Iterable[str], client_id: str, redirect_uris: Iterable[object]) -> list[str]:
    """``scopes`` reduced to the ceiling and to what the client's redirect addresses allow, in the order given."""
    allowed = GRANTABLE_SCOPES
    if is_read_only_client(client_id, redirect_uris):
        allowed = [scope for scope in allowed if scope in READ_ONLY_SCOPES]
    return [scope for scope in scopes if scope in allowed]


def cap_scope_string(scope: str, client_id: str, redirect_uris: Iterable[object]) -> str:
    """``cap_scopes`` over a space-separated scope string; an empty result falls back to ``mcp:read``."""
    capped = cap_scopes(scope.split(), client_id, redirect_uris)
    return " ".join(capped) or READ_SCOPE

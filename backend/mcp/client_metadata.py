"""Client ID Metadata Documents of the MCP OAuth facade (SPEED-1398, ADR 2026-10-09 §3 and §10).

An agent client may use an https URL as its ``client_id``. The URL names a JSON
document stating who the client is (name, redirect URIs), so the client does not
have to register dynamically on every platform. Core fetches the document when
the URL first shows up at /authorize or /token.

Both endpoints are reached before any user signs in and the URL is chosen by the
caller, so this fetch is the facade's SSRF surface. It follows the guard of the
Data Space transfers (``dataspace.transfer_target_guard`` and ``transfer_sender``)
and is stricter where an agent, not a tenant admin, picks the target:

- https only, on port 443, no credentials, fragment, dot segments or non-ASCII characters in the URL;
- the host is resolved once and every address must be public; the connection goes
  to that address, so there is no second lookup a rebinding record could answer
  with an internal one, while the certificate is still checked against the host name;
- redirects are never followed, the response must be a ``200`` of ``application/json``
  without a content encoding, is capped in size, and the whole fetch has one deadline,
  so a server that drips bytes cannot hold a worker;
- the document is validated like a registration and only the fields the facade
  understands are kept; nothing else in it is trusted, and no URL in it is fetched;
- a failed fetch denies: the client is unknown, it never falls back to a registration.
"""

import http.client
import ipaddress
import json
import logging
import re
import socket
import threading
import time
import unicodedata
from urllib.parse import SplitResult, unquote, urlsplit

import urllib3
from django.conf import settings
from urllib3.connection import HTTPSConnection
from urllib3.exceptions import HTTPError

from . import client_trust
from .models import OAuthClient
from .oauth import DEFAULT_SCOPE, MCP_SCOPES, is_allowed_redirect_uri
from .store import GrantStore

logger = logging.getLogger(__name__)

MAX_URL_LENGTH = 2048
ALLOWED_PORTS = {443}
# Whitespace, control characters, backslashes and anything outside ASCII never belong in a client_id
# URL: the request line is ASCII, the cache key is hashed from the text, and urlsplit lower-cases a
# host by Unicode rules (the Kelvin sign becomes ``k``), so the host that is fetched would differ.
_UNSAFE_URL_CHARACTERS = re.compile(r"[\x00-\x20\x7f-\U0010ffff\\]")
# A registered domain name: dot-separated LDH labels whose last label starts with a letter.
# Refuses IP literals and the odd spellings of loopback that glibc resolves (``2130706433``,
# ``0x7f.1``), single-label names such as ``localhost``, and trailing dots.
_DOMAIN_NAME = re.compile(
    r"^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$", re.IGNORECASE
)

CONNECT_TIMEOUT_SECONDS = 3.0
READ_TIMEOUT_SECONDS = 3.0
READ_CHUNK_BYTES = 1024
# Fetches in flight per process. Each one holds a worker for at most the deadline;
# a flood of unknown client ids cannot take more than this many of them.
MAX_CONCURRENT_FETCHES = 4

SUPPORTED_GRANT_TYPES = {"authorization_code", "refresh_token"}
MAX_REDIRECT_URIS = 10
MAX_REDIRECT_URI_LENGTH = 2048
MAX_NAME_LENGTH = 100

# Ranges that are not public hosts whatever the running Python's ``is_global`` says
# (its tables differ between versions). IPv6 transition mechanisms are refused, except
# NAT64 ``64:ff9b::/96``, which is judged by the IPv4 address it embeds. The documentation
# prefix ``3fff::/20`` (RFC 9637) is newer than Python 3.10's tables; site-local ``fec0::/10``
# is deprecated but reported as global, and is refused through ``is_site_local``.
_NAT64 = ipaddress.ip_network("64:ff9b::/96")
_BLOCKED_IPV4 = [
    ipaddress.ip_network(n)
    for n in ("0.0.0.0/8", "100.64.0.0/10", "192.0.0.0/24", "192.88.99.0/24", "198.18.0.0/15", "240.0.0.0/4")
]
_BLOCKED_IPV6 = [
    ipaddress.ip_network(n) for n in ("64:ff9b:1::/48", "2002::/16", "2001::/32", "100::/64", "::/96", "3fff::/20")
]

_in_flight = threading.BoundedSemaphore(MAX_CONCURRENT_FETCHES)


class MetadataFetchError(Exception):
    """The metadata document cannot be used, so the client is unknown.

    ``reason`` is for the log only, never for the client. A failure that says
    nothing about the document (too many fetches in flight) is not cached.
    """

    def __init__(self, reason: str, *, cache_failure: bool = True):
        super().__init__(reason)
        self.reason = reason
        self.cache_failure = cache_failure


def is_metadata_client_id(client_id) -> bool:
    """Whether ``client_id`` is a URL rather than an id issued by dynamic registration.

    Issued ids are plain alphanumeric strings, so anything with a scheme goes to
    the metadata path and is never looked up in the database.
    """
    return isinstance(client_id, str) and ":" in client_id


def validate_client_id_url(client_id) -> SplitResult:
    """The parsed ``client_id`` URL, or MetadataFetchError when it is not an acceptable one."""
    if not isinstance(client_id, str) or len(client_id) > MAX_URL_LENGTH or _UNSAFE_URL_CHARACTERS.search(client_id):
        raise MetadataFetchError("client_id is not a usable URL")
    # Compared literally with the document's client_id, so no scheme case folding.
    if not client_id.startswith("https://"):
        raise MetadataFetchError("client_id must be an https URL")
    try:
        parts = urlsplit(client_id)
        port = parts.port
    except ValueError:
        raise MetadataFetchError("client_id is not a valid URL") from None
    if not parts.hostname or not _DOMAIN_NAME.match(parts.hostname):
        raise MetadataFetchError("client_id needs a domain name as its host")
    if "@" in parts.netloc:
        raise MetadataFetchError("client_id must not carry credentials")
    if "#" in client_id:
        raise MetadataFetchError("client_id must not carry a fragment")
    if port is not None and port not in ALLOWED_PORTS:
        raise MetadataFetchError("client_id must use port 443")
    if not parts.path:
        raise MetadataFetchError("client_id needs a path")
    if any(unquote(segment) in (".", "..") for segment in parts.path.split("/")):
        raise MetadataFetchError("client_id must not contain dot segments")
    return parts


def is_public_address(address: str) -> bool:
    """Whether ``address`` is one a client metadata document may be fetched from."""
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address):
        if ip.ipv4_mapped is not None:
            ip = ip.ipv4_mapped
        elif ip in _NAT64:
            ip = ipaddress.IPv4Address(int(ip) & 0xFFFFFFFF)
        elif ip.is_site_local or any(ip in network for network in _BLOCKED_IPV6):
            return False
    if isinstance(ip, ipaddress.IPv4Address) and any(ip in network for network in _BLOCKED_IPV4):
        return False
    if ip.is_unspecified or ip.is_loopback or ip.is_link_local or ip.is_multicast:
        return False
    if ip.is_private or ip.is_reserved:
        return False
    return ip.is_global


def resolve_public_address(host: str, port: int) -> str:
    """Resolve ``host`` once and return the address to connect to.

    Every address the host resolves to must be public, so a host that mixes a
    public and an internal address is refused.
    """
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except (OSError, UnicodeError):
        # A gaierror, or the plain OSError of EAI_SYSTEM (no descriptors left, no resolver).
        raise MetadataFetchError("the host does not resolve") from None
    addresses = []
    for info in infos:
        address = info[4][0].split("%", 1)[0]
        if address not in addresses:
            addresses.append(address)
    if not addresses:
        raise MetadataFetchError("the host does not resolve")
    if not all(is_public_address(address) for address in addresses):
        raise MetadataFetchError("the host resolves to a non-public address")
    return addresses[0]


def _shutdown(sock) -> None:
    try:
        sock.shutdown(socket.SHUT_RDWR)
    except OSError:
        pass


class _Watchdog:
    """Cuts the connection at the deadline, wherever the fetch is blocked.

    urllib3 times each read on its own, so a server that sends one byte before every
    timeout keeps the TLS handshake, the status line and the headers coming for as long
    as it likes. The watchdog holds a duplicate of the socket (wrapping it in TLS
    detaches the original) and shuts it down when the time is up, which wakes whatever
    is reading and makes that read fail. ``expired`` tells the caller why.
    """

    def __init__(self, seconds: float):
        self.expired = False
        self._lock = threading.Lock()
        self._duplicates = []
        self._timer = threading.Timer(seconds, self._expire)
        self._timer.daemon = True
        self._timer.start()

    def watch(self, sock) -> None:
        duplicate = sock.dup()
        with self._lock:
            self._duplicates.append(duplicate)
            if self.expired:
                _shutdown(duplicate)

    def _expire(self) -> None:
        # Under the lock that stop() takes to close the duplicates, so a closed
        # descriptor number that has been handed out again is never shut down.
        with self._lock:
            self.expired = True
            for duplicate in self._duplicates:
                _shutdown(duplicate)

    def stop(self) -> None:
        self._timer.cancel()
        with self._lock:
            for duplicate in self._duplicates:
                duplicate.close()
            self._duplicates.clear()


class _Connection(HTTPSConnection):
    """Keeps a handle on the socket: ``http.client`` drops ``sock`` once it owns a
    ``Connection: close`` response, and every read has to be bounded by the deadline.
    Every socket it opens is also handed to the watchdog of the fetch."""

    read_socket = None

    def __init__(self, *args, watchdog=None, **kwargs):
        super().__init__(*args, **kwargs)
        self.watchdog = watchdog

    def _new_conn(self):
        sock = super()._new_conn()
        if self.watchdog is not None:
            try:
                self.watchdog.watch(sock)
            except OSError:  # no descriptor left for the duplicate
                sock.close()
                raise
        return sock

    def connect(self):
        super().connect()
        self.read_socket = self.sock


class _Pool(urllib3.HTTPSConnectionPool):
    ConnectionCls = _Connection


def _limit_read_time(response, remaining: float) -> None:
    """Never let one read outlast the deadline (urllib3's read timeout is per read)."""
    sock = getattr(getattr(response, "connection", None), "read_socket", None)
    if sock is not None:
        try:
            sock.settimeout(max(min(remaining, READ_TIMEOUT_SECONDS), 0.001))
        except OSError:
            pass


def _failure(what: str, exc: Exception, watchdog) -> MetadataFetchError:
    """The refusal for an I/O error: the deadline when the watchdog cut the connection, else the error's type.

    Only the exception type is kept, its text can carry the pinned address."""
    if watchdog is not None and watchdog.expired:
        return MetadataFetchError("the response is too slow")
    return MetadataFetchError(f"{what} ({exc.__class__.__name__})")


def _read_body(response, deadline: float, max_bytes: int, watchdog=None) -> bytes:
    chunks, size = [], 0
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise MetadataFetchError("the response is too slow")
        _limit_read_time(response, remaining)
        try:
            # read1 makes at most one socket read: read(n) waits for all n bytes, so a
            # server dripping one byte at a time would never come back to the deadline.
            chunk = response.read1(READ_CHUNK_BYTES, decode_content=False)
        except (HTTPError, OSError, ValueError, http.client.HTTPException) as exc:
            raise _failure("reading the response failed", exc, watchdog) from None
        if watchdog is not None and watchdog.expired:
            # The end of the stream may be the watchdog's doing, not the server's.
            raise MetadataFetchError("the response is too slow")
        if not chunk:
            return b"".join(chunks)
        size += len(chunk)
        if size > max_bytes:
            raise MetadataFetchError("the response is too large")
        chunks.append(chunk)


def _exchange(address: str, host: str, port: int, target: str, *, remaining, deadline, max_bytes, ca_certs, watchdog):
    pool = _Pool(
        address,
        port=port,
        timeout=urllib3.Timeout(connect=CONNECT_TIMEOUT_SECONDS, read=READ_TIMEOUT_SECONDS, total=remaining),
        retries=False,
        cert_reqs="CERT_REQUIRED",
        ca_certs=ca_certs,
        server_hostname=host,
        assert_hostname=host,
        watchdog=watchdog,
    )
    headers = {
        "Host": host if port == 443 else f"{host}:{port}",
        "Accept": "application/json",
        "Accept-Encoding": "identity",
        "User-Agent": "SpeedyMesh-MCP-Facade (client metadata fetch)",
    }
    try:
        response = pool.urlopen(
            "GET", target, headers=headers, redirect=False, retries=False, preload_content=False, decode_content=False
        )
    # ValueError: http.client raises a UnicodeEncodeError for a request line it cannot encode.
    except (HTTPError, OSError, ValueError, http.client.HTTPException) as exc:
        pool.close()
        raise _failure("the request failed", exc, watchdog) from None
    try:
        if watchdog.expired:
            # A connection cut mid-header still parses: http.client takes the end of
            # the stream for the end of the headers.
            raise MetadataFetchError("the response is too slow")
        if response.status != 200:
            raise MetadataFetchError(f"the server answered {response.status}, redirects are not followed")
        content_type = response.headers.get("Content-Type", "").split(";")[0].strip().lower()
        if content_type != "application/json":
            raise MetadataFetchError("the response is not application/json")
        if response.headers.get("Content-Encoding", "identity").strip().lower() not in ("", "identity"):
            raise MetadataFetchError("the response has a content encoding")
        declared = response.headers.get("Content-Length")
        # str.isdigit() is true for "²" and int() accepts "１２": only ASCII digits are a length.
        if declared is not None and (not (declared.isascii() and declared.isdigit()) or int(declared) > max_bytes):
            raise MetadataFetchError("the response is too large")
        return _read_body(response, deadline, max_bytes, watchdog)
    finally:
        response.close()
        pool.close()


def _download(address: str, host: str, port: int, target: str, *, deadline: float, max_bytes: int, ca_certs=None):
    """GET ``target`` from ``address``, with the certificate checked for ``host``.

    Redirects, retries and content decoding are off: a 3xx is a refusal, and the
    size limit counts the bytes as sent, not as unpacked.
    """
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise MetadataFetchError("the response is too slow")
    # One wall-clock deadline for connect, TLS, status line, headers and body: urllib3's
    # own timeouts are per operation, so the watchdog cuts the connection when it is up.
    watchdog = _Watchdog(remaining)
    try:
        return _exchange(
            address,
            host,
            port,
            target,
            remaining=remaining,
            deadline=deadline,
            max_bytes=max_bytes,
            ca_certs=ca_certs,
            watchdog=watchdog,
        )
    finally:
        watchdog.stop()


def fetch_metadata_document(client_id: str) -> bytes:
    """The raw metadata document at ``client_id``, fetched under the limits of this module."""
    parts = validate_client_id_url(client_id)
    if not _in_flight.acquire(blocking=False):
        raise MetadataFetchError("too many metadata fetches are in flight", cache_failure=False)
    try:
        deadline = time.monotonic() + settings.MCP_CLIENT_METADATA_TIMEOUT_SECONDS
        port = parts.port or 443
        address = resolve_public_address(parts.hostname, port)
        target = parts.path + (f"?{parts.query}" if parts.query else "")
        return _download(
            address,
            parts.hostname,
            port,
            target,
            deadline=deadline,
            max_bytes=settings.MCP_CLIENT_METADATA_MAX_BYTES,
        )
    finally:
        _in_flight.release()


def _reject_duplicate_members(pairs):
    keys = [key for key, _ in pairs]
    if len(set(keys)) != len(keys):
        raise MetadataFetchError("the document repeats a member")
    return dict(pairs)


def _clean_name(value) -> str:
    """A display name without control, format and bidirectional override characters."""
    text = "".join(ch for ch in value if unicodedata.category(ch) not in {"Cc", "Cf", "Cs", "Co", "Cn", "Zl", "Zp"})
    return " ".join(text.split())[:MAX_NAME_LENGTH]


def _string_list(document: dict, member: str, default: list[str]) -> list[str]:
    value = document.get(member, default)
    if not isinstance(value, list) or not value or not all(isinstance(item, str) for item in value):
        raise MetadataFetchError(f"{member} must be a list of strings")
    return value


def parse_metadata_document(client_id: str, body: bytes) -> dict:
    """The validated client metadata of the document at ``client_id``, or MetadataFetchError.

    Held to the rules of a dynamic registration (``oauth.ClientMetadataRules``):
    exact redirect URIs with the allowed schemes, the authorization code
    flow (other declared grants are ignored), only ``mcp:*`` scopes, and a public client. Only the members the facade
    uses are returned; ``logo_uri``, ``jwks_uri`` and the like are dropped, not fetched.
    """
    try:
        document = json.loads(body.decode("utf-8"), object_pairs_hook=_reject_duplicate_members)
    except (UnicodeDecodeError, ValueError, RecursionError):
        raise MetadataFetchError("the document is not valid JSON") from None
    if not isinstance(document, dict):
        raise MetadataFetchError("the document is not a JSON object")
    if document.get("client_id") != client_id:
        raise MetadataFetchError("client_id does not equal the URL of the document")
    if "client_secret" in document or "client_secret_expires_at" in document:
        raise MetadataFetchError("the document must not carry a client secret")
    if document.get("token_endpoint_auth_method", "none") != "none":
        raise MetadataFetchError("only public clients (token_endpoint_auth_method none) may use a metadata document")

    redirect_uris = _string_list(document, "redirect_uris", [])
    if len(redirect_uris) > MAX_REDIRECT_URIS:
        raise MetadataFetchError("too many redirect_uris")
    for uri in redirect_uris:
        try:
            uri.encode("utf-8")  # JSON allows a lone surrogate, which can be neither stored nor redirected to
            allowed = len(uri) <= MAX_REDIRECT_URI_LENGTH and is_allowed_redirect_uri(uri)
        except ValueError:  # urlparse refuses "https://[broken/cb" and the like
            allowed = False
        if not allowed:
            raise MetadataFetchError("a redirect_uri is not allowed")
    declared = _string_list(document, "grant_types", ["authorization_code"])
    if "authorization_code" not in declared:
        raise MetadataFetchError("grant_types must include authorization_code")
    # A document may name grants this facade does not offer (Claude's names the
    # JWT bearer grant): they are ignored, never honoured. Only the supported
    # ones are kept, so the token endpoint refuses the rest for this client.
    grant_types = [grant for grant in dict.fromkeys(declared) if grant in SUPPORTED_GRANT_TYPES]
    if _string_list(document, "response_types", ["code"]) != ["code"]:
        raise MetadataFetchError("response_types must be code")
    scope = document.get("scope") or DEFAULT_SCOPE
    if not isinstance(scope, str) or not scope.split() or not set(scope.split()) <= set(MCP_SCOPES):
        raise MetadataFetchError("scope may only name mcp:read, mcp:write and mcp:admin")

    metadata = {
        "client_id": client_id,
        "redirect_uris": redirect_uris,
        "token_endpoint_auth_method": "none",
        "grant_types": grant_types,
        "response_types": ["code"],
        # Read-only unless every redirect is HTTPS on the host that publishes the document (SPEED-1990).
        "scope": client_trust.cap_scope_string(scope, client_id, redirect_uris),
    }
    if "client_name" in document:
        if not isinstance(document["client_name"], str):
            raise MetadataFetchError("client_name must be a string")
        if name := _clean_name(document["client_name"]):
            metadata["client_name"] = name
    return metadata


def _client(client_id: str, metadata: dict) -> OAuthClient:
    """An unsaved client for ``client_id``: it lives in the cache, never in the database."""
    return OAuthClient(
        client_id=client_id, client_secret_hash="", client_id_issued_at=int(time.time()), client_metadata=metadata
    )


def resolve_metadata_client(client_id: str, store: GrantStore | None = None) -> OAuthClient | None:
    """The client a metadata URL identifies, or None when it cannot be verified.

    A valid document is cached for ``MCP_CLIENT_METADATA_CACHE_TTL`` seconds and a
    failed one is remembered for ``MCP_CLIENT_METADATA_FAILURE_TTL``, so a URL is
    fetched at most about once per window.
    """
    try:
        validate_client_id_url(client_id)
    except MetadataFetchError as exc:
        logger.warning("MCP client metadata refused for %r: %s", client_id[:200], exc.reason)
        return None
    store = store or GrantStore()
    if (cached := store.get_client_metadata(client_id)) is not None:
        return _client(client_id, cached)
    if store.client_metadata_failed(client_id):
        return None
    try:
        metadata = parse_metadata_document(client_id, fetch_metadata_document(client_id))
    except MetadataFetchError as exc:
        logger.warning("MCP client metadata refused for %r: %s", client_id[:200], exc.reason)
        if exc.cache_failure:
            store.mark_client_metadata_failed(client_id, ttl=settings.MCP_CLIENT_METADATA_FAILURE_TTL)
        return None
    store.save_client_metadata(client_id, metadata, ttl=settings.MCP_CLIENT_METADATA_CACHE_TTL)
    return _client(client_id, metadata)

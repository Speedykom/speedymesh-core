from __future__ import annotations

import logging
import os
import threading
from typing import Any, Optional, Tuple
from urllib.parse import quote

import requests

logger = logging.getLogger(__name__)

DEFAULT_TIMEOUT = float(os.environ.get("DATAHUB_HTTP_TIMEOUT", "10"))

_MINT_TOKEN_MUTATION = (
    "mutation {{ createAccessToken(input: {{ type: PERSONAL, "
    'actorUrn: "urn:li:corpuser:{actor}", duration: {duration}, name: "{name}" }}) '
    "{{ accessToken }} }}"
)

DEFAULT_TOKEN_ACTOR = "datahub"
DEFAULT_TOKEN_NAME = "speedymesh-backend-lineage"
# ONE_HOUR | ONE_DAY | ONE_MONTH | THREE_MONTHS | SIX_MONTHS | ONE_YEAR | NO_EXPIRY
DEFAULT_TOKEN_DURATION = "ONE_MONTH"


class DataHubError(Exception):
    pass


class DataHubNotConfigured(DataHubError):
    pass


class DataHubUnavailable(DataHubError):
    pass


class DataHubAuthError(DataHubUnavailable):
    pass


class DataHubTooMany(DataHubError):
    """More relationships than a caller is bounded to read; a partial list must not pass for the whole."""


class _TokenCache:
    """Process-wide cache for a minted PAT.

    Minting costs a GraphQL round trip and creates a token entity in DataHub, so
    a fresh one per request would litter the instance. The cache is cleared
    whenever GMS rejects the value it holds, which is what makes a DataHub
    rebuild self-healing: the stale token fails once, is dropped, and the next
    call mints against the new instance.
    """

    def __init__(self):
        self._lock = threading.Lock()
        self._token: Optional[str] = None

    def get(self) -> Optional[str]:
        with self._lock:
            return self._token

    def set(self, token: str) -> None:
        with self._lock:
            self._token = token

    def discard(self, token: Optional[str]) -> None:
        """Drop the cached value, but only if it is still the one that failed."""
        with self._lock:
            if token is None or self._token == token:
                self._token = None


_MINTED_TOKEN = _TokenCache()


def reset_token_cache() -> None:
    """Forget any minted token before a credential check."""
    _MINTED_TOKEN.discard(None)


class DataHubClient:
    def __init__(
        self,
        base_url: Optional[str] = None,
        token: Optional[str] = None,
        timeout: float = DEFAULT_TIMEOUT,
        system_client_id: Optional[str] = None,
        system_client_secret: Optional[str] = None,
    ):
        self.base_url = (base_url or os.environ.get("DATAHUB_BASE_URL_GMS") or "").rstrip("/")
        self.static_token = token if token is not None else (os.environ.get("DATAHUB_TOKEN_GMS") or "")
        self.timeout = timeout
        self.system_client_id = (
            system_client_id
            if system_client_id is not None
            else (os.environ.get("DATAHUB_SYSTEM_CLIENT_ID") or "__datahub_system")
        )
        self.system_client_secret = (
            system_client_secret
            if system_client_secret is not None
            else (os.environ.get("DATAHUB_SYSTEM_CLIENT_SECRET") or "")
        )
        self._session = requests.Session()

    # -- configuration -----------------------------------------------------

    @property
    def can_mint(self) -> bool:
        """True when the backend can obtain its own credential.

        This is the path the ingestion container already uses; with it
        available the backend never depends on a token pasted into an env file
        that a DataHub rebuild invalidates.
        """
        return bool(self.system_client_id and self.system_client_secret)

    @property
    def is_configured(self) -> bool:
        return bool(self.base_url) and bool(self.static_token or self.can_mint)

    # Kept for callers that only ever read it; the token in use may be minted.
    @property
    def token(self) -> str:
        return _MINTED_TOKEN.get() or self.static_token

    def _require_config(self) -> None:
        if not self.base_url:
            raise DataHubNotConfigured("DATAHUB_BASE_URL_GMS is not set")
        if not (self.static_token or self.can_mint):
            raise DataHubNotConfigured(
                "No DataHub credential: set DATAHUB_TOKEN_GMS, or "
                "DATAHUB_SYSTEM_CLIENT_ID / DATAHUB_SYSTEM_CLIENT_SECRET so the "
                "backend can mint its own token the way the ingestion container does"
            )

    @property
    def gms_root(self) -> str:
        marker = "/openapi"
        if marker in self.base_url:
            return self.base_url.split(marker, 1)[0]
        return self.base_url

    @property
    def graphql_url(self) -> str:
        return f"{self.gms_root}/api/graphql"

    # -- credentials -------------------------------------------------------

    def _current_token(self) -> str:
        """Return the token to authenticate with, minting one if needed."""
        cached = _MINTED_TOKEN.get()
        if cached:
            return cached
        if self.static_token:
            return self.static_token
        return self._mint_token()

    def _mint_token(self) -> str:
        """Mint a personal access token through GMS, as bootstrap_token.sh does.

        Raises DataHubAuthError rather than returning an empty credential: a
        caller must never end up issuing an unauthenticated request that GMS
        could answer differently depending on how it is configured.
        """
        if not self.can_mint:
            raise DataHubAuthError(
                "DataHub rejected the configured DATAHUB_TOKEN_GMS and no "
                "DATAHUB_SYSTEM_CLIENT_SECRET is set to mint a replacement"
            )

        actor = os.environ.get("DATAHUB_TOKEN_ACTOR") or DEFAULT_TOKEN_ACTOR
        name = os.environ.get("DATAHUB_BACKEND_TOKEN_NAME") or DEFAULT_TOKEN_NAME
        duration = os.environ.get("DATAHUB_BACKEND_TOKEN_DURATION") or DEFAULT_TOKEN_DURATION
        query = _MINT_TOKEN_MUTATION.format(actor=actor, duration=duration, name=name)

        try:
            resp = self._session.post(
                self.graphql_url,
                headers={
                    "Authorization": f"Basic {self.system_client_id}:{self.system_client_secret}",
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                },
                json={"query": query},
                timeout=self.timeout,
            )
        except requests.RequestException as exc:
            raise DataHubUnavailable(f"Could not reach GMS to mint a token: {exc}") from exc

        if resp.status_code in (401, 403):
            raise DataHubAuthError(
                f"GMS rejected the system client credentials ({resp.status_code}); "
                "DATAHUB_SYSTEM_CLIENT_ID / DATAHUB_SYSTEM_CLIENT_SECRET do not match this instance"
            )
        if resp.status_code != 200:
            raise DataHubUnavailable(f"GMS {resp.status_code} while minting a token")

        try:
            body = resp.json()
        except ValueError as exc:
            raise DataHubUnavailable("Invalid JSON from GMS while minting a token") from exc

        token = (((body.get("data") or {}).get("createAccessToken") or {}).get("accessToken")) or ""
        if not token:
            raise DataHubAuthError(f"GMS returned no access token: {body.get('errors') or body}")

        _MINTED_TOKEN.set(token)
        logger.info("Minted a DataHub access token for %s via the system client", actor)
        return token

    def _headers(self, token: str) -> dict:
        return {
            "Accept": "application/json",
            "Authorization": f"Bearer {token}",
        }

    def _send(self, method: str, url: str, **kwargs) -> requests.Response:
        """Issue a request, replacing a rejected credential once and retrying.

        A rebuilt DataHub invalidates every token issued by the previous
        instance. Rather than surface that as a permanent auth failure that
        somebody has to fix by hand, the rejected value is dropped and a fresh
        one is minted -- the "without a manual step" half of SPEED-1045.
        """
        token = self._current_token()
        try:
            resp = self._session.request(method, url, headers=self._headers(token), timeout=self.timeout, **kwargs)
        except requests.RequestException as exc:
            raise DataHubUnavailable(f"GMS request failed: {exc}") from exc

        if resp.status_code not in (401, 403) or not self.can_mint:
            return resp

        _MINTED_TOKEN.discard(token)
        logger.info("GMS rejected the current DataHub credential (%s); minting a replacement", resp.status_code)
        fresh = self._mint_token()
        if fresh == token:
            return resp
        try:
            return self._session.request(method, url, headers=self._headers(fresh), timeout=self.timeout, **kwargs)
        except requests.RequestException as exc:
            raise DataHubUnavailable(f"GMS request failed: {exc}") from exc

    def _get(self, url: str, params: Optional[dict] = None) -> requests.Response:
        return self._send("GET", url, params=params)

    # -- entities ----------------------------------------------------------

    def get_entity(self, entity_type: str, urn: str, aspects: Optional[list] = None) -> Optional[dict]:
        self._require_config()
        encoded = quote(urn, safe="")
        url = f"{self.base_url}/entity/{entity_type.lower()}/{encoded}"
        params = {"aspects": aspects} if aspects else None
        resp = self._get(url, params=params)

        if resp.status_code == 404:
            return None
        if resp.status_code in (401, 403):
            raise DataHubAuthError(f"GMS rejected credentials ({resp.status_code}) for {urn}")
        if resp.status_code != 200:
            # Only a 404 means "no such entity"; any other answer is a failed read,
            # never an absence a caller may act on (an existence check, say).
            raise DataHubUnavailable(f"GMS {resp.status_code} for {urn}")

        try:
            payload = resp.json()
        except ValueError as exc:
            raise DataHubUnavailable(f"Invalid JSON from GMS for {urn}") from exc

        return self._unwrap_aspects(payload)

    @staticmethod
    def _unwrap_aspects(payload: dict) -> dict:
        result: dict[str, Any] = {}
        for key, val in (payload or {}).items():
            if key == "urn":
                result["urn"] = val
            elif isinstance(val, dict) and "value" in val:
                result[key] = val["value"]
            else:
                result[key] = val
        return result

    def entity_exists(self, entity_type: str, urn: str) -> bool:
        return self.get_entity(entity_type, urn, aspects=["status"]) is not None

    def whoami(self) -> str:
        """Return the corpuser GMS resolves the current credential to.

        Used by the credential check so that a bad token is reported as a
        deployment problem rather than as five unresolved lineage nodes.
        """
        self._require_config()
        data = self.graphql("{ me { corpUser { username } } }")
        return (((data.get("me") or {}).get("corpUser") or {}).get("username")) or ""

    def graphql(self, query: str, variables: Optional[dict] = None) -> dict:
        self._require_config()
        resp = self._send(
            "POST",
            self.graphql_url,
            json={"query": query, "variables": variables or {}},
        )

        if resp.status_code in (401, 403):
            raise DataHubAuthError(f"GMS rejected credentials ({resp.status_code}) for GraphQL")
        if resp.status_code != 200:
            # A throttle, a bad request or a server error is a failed read, never an empty answer.
            raise DataHubUnavailable(f"GraphQL {resp.status_code}")
        try:
            body = resp.json()
        except ValueError as exc:
            raise DataHubUnavailable("Invalid JSON from GraphQL") from exc
        if not isinstance(body, dict):
            raise DataHubUnavailable("GraphQL answered something other than an object")
        if body.get("errors"):
            # Partial data next to errors would pass for the whole answer.
            raise DataHubUnavailable(f"GraphQL errors: {body['errors']}")
        return body.get("data") or {}

    def get_relationships(
        self, urn: str, types: list, direction: str = "INCOMING", count: int = 100, start: int = 0
    ) -> list:
        return self._relationship_page(urn, types, direction, count, start)[0]

    def get_all_relationships(
        self, urn: str, types: list, direction: str = "INCOMING", page: int = 100, bound: int = 500
    ) -> list:
        """Every relationship of these types, page by page; DataHubTooMany past ``bound``."""
        found: list = []
        start = 0
        while True:
            rows, total = self._relationship_page(urn, types, direction, page, start)
            if (total or 0) > bound or len(found) + len(rows) > bound:
                raise DataHubTooMany(f"{urn} has more than {bound} {'/'.join(types)} relationships")
            found.extend(rows)
            start += page
            if len(rows) < page or (total is not None and start >= total):
                return found

    def _relationship_page(
        self, urn: str, types: list, direction: str, count: int, start: int
    ) -> Tuple[list, Optional[int]]:
        query = (
            "query rel($urn: String!, $types: [String!]!, $direction: RelationshipDirection!, "
            "$start: Int!, $count: Int!) {\n"
            "  entity(urn: $urn) {\n"
            "    urn\n"
            "    relationships(input: {types: $types, direction: $direction, start: $start, count: $count}) {\n"
            "      total\n"
            "      relationships { type direction entity { urn type } }\n"
            "    }\n"
            "  }\n"
            "}"
        )
        data = self.graphql(
            query,
            {
                "urn": urn,
                "types": types,
                "direction": direction,
                "start": start,
                "count": count,
            },
        )
        entity = data.get("entity") or {}
        rel = entity.get("relationships") or {}
        total = rel.get("total")
        return rel.get("relationships") or [], total if isinstance(total, int) else None

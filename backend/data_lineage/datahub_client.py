from __future__ import annotations

import logging
import os
from typing import Any, Optional
from urllib.parse import quote

import requests

logger = logging.getLogger(__name__)

DEFAULT_TIMEOUT = float(os.environ.get("DATAHUB_HTTP_TIMEOUT", "10"))


class DataHubError(Exception):
    pass


class DataHubNotConfigured(DataHubError):
    pass


class DataHubUnavailable(DataHubError):
    pass


class DataHubAuthError(DataHubUnavailable):
    pass


class DataHubClient:
    def __init__(self, base_url: Optional[str] = None, token: Optional[str] = None,
                 timeout: float = DEFAULT_TIMEOUT):
        self.base_url = (base_url or os.environ.get("DATAHUB_BASE_URL_GMS") or "").rstrip("/")
        self.token = token or os.environ.get("DATAHUB_TOKEN_GMS") or ""
        self.timeout = timeout
        self._session = requests.Session()

    @property
    def is_configured(self) -> bool:
        return bool(self.base_url and self.token)

    def _require_config(self) -> None:
        if not self.is_configured:
            raise DataHubNotConfigured("DATAHUB_BASE_URL_GMS or DATAHUB_TOKEN_GMS is not set")

    @property
    def gms_root(self) -> str:
        marker = "/openapi"
        if marker in self.base_url:
            return self.base_url.split(marker, 1)[0]
        return self.base_url

    @property
    def graphql_url(self) -> str:
        return f"{self.gms_root}/api/graphql"

    @property
    def _headers(self) -> dict:
        return {
            "Accept": "application/json",
            "Authorization": f"Bearer {self.token}",
        }

    def _get(self, url: str, params: Optional[dict] = None) -> requests.Response:
        try:
            return self._session.get(url, headers=self._headers, params=params,
                                     timeout=self.timeout)
        except requests.RequestException as exc:
            raise DataHubUnavailable(f"GMS request failed: {exc}") from exc

    def get_entity(self, entity_type: str, urn: str,
                   aspects: Optional[list] = None) -> Optional[dict]:
        self._require_config()
        encoded = quote(urn, safe="")
        url = f"{self.base_url}/entity/{entity_type.lower()}/{encoded}"
        params = {"aspects": aspects} if aspects else None
        resp = self._get(url, params=params)

        if resp.status_code == 404:
            return None
        if resp.status_code in (401, 403):
            raise DataHubAuthError(f"GMS rejected credentials ({resp.status_code}) for {urn}")
        if resp.status_code >= 500:
            raise DataHubUnavailable(f"GMS {resp.status_code} for {urn}")
        if resp.status_code != 200:
            logger.warning("Unexpected GMS status %s for %s", resp.status_code, urn)
            return None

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

    def graphql(self, query: str, variables: Optional[dict] = None) -> dict:
        self._require_config()
        try:
            resp = self._session.post(
                self.graphql_url,
                headers={**self._headers, "Content-Type": "application/json"},
                json={"query": query, "variables": variables or {}},
                timeout=self.timeout,
            )
        except requests.RequestException as exc:
            raise DataHubUnavailable(f"GraphQL request failed: {exc}") from exc

        if resp.status_code in (401, 403):
            raise DataHubAuthError(f"GMS rejected credentials ({resp.status_code}) for GraphQL")
        if resp.status_code >= 500:
            raise DataHubUnavailable(f"GraphQL {resp.status_code}")
        try:
            body = resp.json()
        except ValueError as exc:
            raise DataHubUnavailable("Invalid JSON from GraphQL") from exc

        if body.get("errors"):
            logger.warning("GraphQL returned errors: %s", body["errors"])
        return body.get("data") or {}

    def get_relationships(self, urn: str, types: list, direction: str = "INCOMING",
                          count: int = 100) -> list:
        query = (
            "query rel($urn: String!, $types: [String!]!, $direction: RelationshipDirection!, "
            "$count: Int!) {\n"
            "  entity(urn: $urn) {\n"
            "    urn\n"
            "    relationships(input: {types: $types, direction: $direction, start: 0, count: $count}) {\n"
            "      total\n"
            "      relationships { type direction entity { urn type } }\n"
            "    }\n"
            "  }\n"
            "}"
        )
        data = self.graphql(query, {
            "urn": urn, "types": types, "direction": direction, "count": count,
        })
        entity = data.get("entity") or {}
        rel = entity.get("relationships") or {}
        return rel.get("relationships") or []

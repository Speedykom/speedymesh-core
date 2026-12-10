import re
import threading
import time
from typing import Any
from urllib.parse import urljoin
from uuid import UUID

import requests
from django.conf import settings

_TICKET = re.compile(r"^[A-Za-z0-9_-]{40,128}$")


class GISServiceUnavailable(Exception):
    pass


class GISClient:
    _tokens: dict[tuple[str, str], tuple[str, float]] = {}
    _token_lock = threading.Lock()

    def __init__(self, session: requests.Session | None = None) -> None:
        self.session = session or requests.Session()
        self.base_url = settings.GIS_STUDIO_INTERNAL_URL.rstrip("/") + "/"
        self.token_url = settings.GIS_STUDIO_TOKEN_URL

    @classmethod
    def clear_cached_tokens(cls) -> None:
        with cls._token_lock:
            cls._tokens.clear()

    def _service_token(self, client_id: str, client_secret: str, scope: str) -> str:
        key = (self.token_url, client_id)
        now = time.monotonic()
        cached = self.__class__._tokens.get(key)
        if cached is not None and cached[1] > now + 30:
            return cached[0]
        with self.__class__._token_lock:
            now = time.monotonic()
            cached = self.__class__._tokens.get(key)
            if cached is not None and cached[1] > now + 30:
                return cached[0]
            try:
                response = self.session.post(
                    self.token_url,
                    data={
                        "grant_type": "client_credentials",
                        "client_id": client_id,
                        "client_secret": client_secret,
                        "scope": scope,
                    },
                    timeout=3,
                    verify=settings.KEYCLOAK_SSL_VERIFY,
                )
                if response.status_code != 200:
                    raise GISServiceUnavailable
                payload = response.json()
                token = payload.get("access_token") if isinstance(payload, dict) else None
                expires_in = payload.get("expires_in") if isinstance(payload, dict) else None
                if (
                    not isinstance(token, str)
                    or not token
                    or not isinstance(expires_in, (int, float))
                    or isinstance(expires_in, bool)
                    or expires_in <= 0
                ):
                    raise GISServiceUnavailable
            except (requests.RequestException, ValueError, TypeError) as exc:
                raise GISServiceUnavailable from exc
            self.__class__._tokens[key] = (token, now + float(expires_in))
            return token

    def _post(self, path: str, body: dict[str, Any], client_id: str, client_secret: str, scope: str) -> Any:
        for attempt in range(2):
            token = self._service_token(client_id, client_secret, scope)
            try:
                response = self.session.post(
                    urljoin(self.base_url, path.lstrip("/")),
                    headers={"Authorization": f"Bearer {token}"},
                    json=body,
                    timeout=3,
                )
            except requests.RequestException as exc:
                raise GISServiceUnavailable from exc
            if response.status_code == 401 and attempt == 0:
                with self.__class__._token_lock:
                    self.__class__._tokens.pop((self.token_url, client_id), None)
                continue
            if response.status_code != 200:
                raise GISServiceUnavailable
            try:
                return response.json()
            except ValueError as exc:
                raise GISServiceUnavailable from exc
        raise GISServiceUnavailable

    def mint_ticket(self, body: dict[str, Any]) -> dict[str, Any]:
        payload = self._post(
            "/api/v1/internal/embed/tickets",
            body,
            settings.GIS_EMBED_ISSUER_CLIENT_ID,
            settings.GIS_EMBED_ISSUER_CLIENT_SECRET,
            "gis:embed-ticket:mint",
        )
        if not isinstance(payload, dict) or set(payload) != {"ticket", "expires_in"}:
            raise GISServiceUnavailable
        ticket = payload.get("ticket")
        expires_in = payload.get("expires_in")
        if (
            not isinstance(ticket, str)
            or not _TICKET.fullmatch(ticket)
            or not isinstance(expires_in, int)
            or isinstance(expires_in, bool)
            or not 1 <= expires_in <= 300
        ):
            raise GISServiceUnavailable
        return {"ticket": ticket, "expires_in": expires_in}

    def product_maps(self, product_id: UUID, subject: str) -> list[dict[str, Any]]:
        payload = self._post(
            f"/api/v1/internal/products/{product_id}/maps",
            {"sub": subject},
            settings.GIS_PRODUCT_MAP_READER_CLIENT_ID,
            settings.GIS_PRODUCT_MAP_READER_CLIENT_SECRET,
            "gis:product-maps:list",
        )
        # The GIS listing route answers {"items": [...]}; only the three ADR 0009 item fields are kept.
        maps = payload.get("items") if isinstance(payload, dict) and set(payload) == {"items"} else None
        if not isinstance(maps, list):
            raise GISServiceUnavailable
        result = []
        for item in maps[:50]:
            if not isinstance(item, dict):
                raise GISServiceUnavailable
            try:
                map_id = str(UUID(str(item.get("map_id"))))
            except (TypeError, ValueError, AttributeError) as exc:
                raise GISServiceUnavailable from exc
            title = item.get("title")
            viewer_is_owner = item.get("viewer_is_owner")
            if not isinstance(title, str) or not title or type(viewer_is_owner) is not bool:
                raise GISServiceUnavailable
            result.append(
                {
                    "map_id": map_id,
                    "title": title[:200],
                    "viewer_is_owner": viewer_is_owner,
                }
            )
        return result

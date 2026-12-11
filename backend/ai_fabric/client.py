"""Server-side client for the standalone SpeedyMesh AI Governance service."""

from __future__ import annotations

import threading
import time
from dataclasses import dataclass
from typing import Any
from urllib.parse import quote

import requests
from django.conf import settings


def _segment(value: object) -> str:
    """Percent-encode one id so it can only ever be a single URL path segment.

    ``quote`` leaves dots alone, so ``.`` and ``..`` would survive as dot-segments
    that a URL normaliser collapses; refuse them outright.
    """
    segment = str(value)
    if segment in {".", ".."}:
        raise AIGovernanceError(
            code="AI_GOVERNANCE_INVALID_REQUEST",
            message="The identifier is not valid for an AI Governance request.",
            status_code=500,
            retryable=False,
        )
    return quote(segment, safe="")


_ADMIN_READ_PATHS = {
    "overview": "/api/ai/admin/overview",
    "entitlements": "/api/ai/admin/entitlements",
    "budgets": "/api/ai/admin/budgets",
    "sessions": "/api/ai/admin/sessions",
    "reservations": "/api/ai/admin/reservations",
    "usage": "/api/ai/admin/usage",
    "usage_series": "/api/ai/admin/usage/series",
    "usage_models": "/api/ai/admin/usage/models",
    "usage_hourly": "/api/ai/admin/usage/hourly",
    "audit": "/api/ai/admin/audit",
    "changes": "/api/ai/admin/changes",
    "model_policy": "/api/ai/admin/model-policy",
    "model_profiles": "/api/ai/admin/model-profiles",
    "model_policies": "/api/ai/admin/model-policies",
    # Access-only features (SPEED-1355): their request limits and call metadata.
    "request_limits": "/api/ai/admin/request-limits",
    "calls": "/api/ai/admin/calls",
}


@dataclass(frozen=True)
class AIGovernanceError(RuntimeError):
    code: str
    message: str
    status_code: int = 503
    retryable: bool = True
    request_id: str = ""
    errors: Any = None

    def __str__(self) -> str:
        return self.message

    @classmethod
    def from_response(cls, response: requests.Response) -> "AIGovernanceError":
        try:
            payload = response.json()
        except ValueError:
            payload = {}
        if not isinstance(payload, dict):
            payload = {}
        return cls(
            code=str(payload.get("code") or "AI_GOVERNANCE_REQUEST_FAILED"),
            message=str(payload.get("message") or "AI Governance request failed."),
            status_code=response.status_code,
            retryable=bool(payload.get("retryable", response.status_code >= 500)),
            request_id=str(payload.get("request_id") or response.headers.get("X-Request-ID") or ""),
            errors=payload.get("errors"),
        )


class AIGovernanceClient:
    """Calls Governance with a cached Keycloak client-credentials token.

    Human bearer tokens are never forwarded. SpeedyMesh authenticates the user,
    derives trusted context, and authenticates itself to Governance as Core.
    """

    # Scope the admit and release calls ask for on top of the configured ones (SPEED-1355).
    # It is requested only there: a realm that does not hold it yet answers invalid_scope
    # for the whole token request, which must not take the other calls down.
    ADMISSION_SCOPE = "ai-call:admit"

    _token_lock = threading.Lock()
    # One cached token per requested scope string: (token, expires_at).
    _tokens: dict[str, tuple[str, float]] = {}

    def __init__(self, session: requests.Session | None = None, *, timeout: float | None = None):
        self.session = session or requests.Session()
        self.base_url = settings.AI_GOVERNANCE["BASE_URL"].rstrip("/")
        self.token_url = settings.AI_GOVERNANCE["TOKEN_URL"]
        self.client_id = settings.AI_GOVERNANCE["CLIENT_ID"]
        self.client_secret = settings.AI_GOVERNANCE["CLIENT_SECRET"]
        self.scope = settings.AI_GOVERNANCE["SCOPE"]
        # A caller on a latency budget (the per-call MCP gate) may ask for a shorter one.
        self.timeout = settings.AI_GOVERNANCE["TIMEOUT_SECONDS"] if timeout is None else timeout
        self.verify_tls = settings.AI_GOVERNANCE["VERIFY_TLS"]

    @classmethod
    def clear_cached_token(cls) -> None:
        with cls._token_lock:
            cls._tokens = {}

    def _validate_configuration(self) -> None:
        missing = [
            name
            for name, value in (
                ("BASE_URL", self.base_url),
                ("TOKEN_URL", self.token_url),
                ("CLIENT_ID", self.client_id),
                ("CLIENT_SECRET", self.client_secret),
            )
            if not value
        ]
        if missing:
            raise AIGovernanceError(
                code="AI_GOVERNANCE_NOT_CONFIGURED",
                message="AI Governance service authentication is not configured.",
                status_code=503,
                retryable=False,
                errors={"missing": missing},
            )

    def _scope_with(self, extra: str) -> str:
        scopes = self.scope.split()
        return " ".join(scopes if extra in scopes else [*scopes, extra]) if extra else self.scope

    def _cached_token(self, scope: str) -> str | None:
        token, expires_at = self.__class__._tokens.get(scope, ("", 0.0))
        return token if token and expires_at > time.monotonic() + 30 else None

    def _service_token(self, force_refresh: bool = False, extra_scope: str = "") -> str:
        self._validate_configuration()
        scope = self._scope_with(extra_scope)
        if not force_refresh and (cached := self._cached_token(scope)):
            return cached

        with self.__class__._token_lock:
            if not force_refresh and (cached := self._cached_token(scope)):
                return cached
            try:
                response = self.session.post(
                    self.token_url,
                    data={
                        "grant_type": "client_credentials",
                        "client_id": self.client_id,
                        "client_secret": self.client_secret,
                        "scope": scope,
                    },
                    timeout=self.timeout,
                    verify=self.verify_tls,
                )
            except requests.RequestException as exc:
                raise AIGovernanceError(
                    code="IDENTITY_PROVIDER_UNAVAILABLE",
                    message="AI Governance service authentication is unavailable.",
                ) from exc
            if response.status_code != 200:
                raise AIGovernanceError(
                    code="AI_GOVERNANCE_AUTH_FAILED",
                    message="SpeedyMesh Core could not authenticate to AI Governance.",
                    status_code=503,
                    retryable=response.status_code >= 500,
                )
            try:
                payload = response.json()
                token = payload["access_token"]
                expires_in = int(payload.get("expires_in", 60))
            except (KeyError, TypeError, ValueError) as exc:
                raise AIGovernanceError(
                    code="AI_GOVERNANCE_AUTH_INVALID",
                    message="The identity provider returned an invalid service token response.",
                ) from exc
            if not isinstance(token, str) or not token:
                raise AIGovernanceError(
                    code="AI_GOVERNANCE_AUTH_INVALID",
                    message="The identity provider returned an invalid service token response.",
                )
            self.__class__._tokens = {
                **self.__class__._tokens,
                scope: (token, time.monotonic() + max(expires_in, 1)),
            }
            return token

    def health(self, request_id: str = "") -> dict:
        if not self.base_url:
            self._validate_configuration()
        try:
            response = self.session.get(
                f"{self.base_url}/health/ready",
                headers={"X-Request-ID": request_id} if request_id else {},
                timeout=self.timeout,
                verify=self.verify_tls,
            )
        except requests.RequestException as exc:
            raise AIGovernanceError(
                code="AI_GOVERNANCE_UNAVAILABLE",
                message="AI Governance is unavailable.",
            ) from exc
        if response.status_code != 200:
            raise AIGovernanceError.from_response(response)
        try:
            payload = response.json()
        except ValueError as exc:
            raise AIGovernanceError(
                code="AI_GOVERNANCE_INVALID_RESPONSE",
                message="AI Governance returned an invalid health response.",
            ) from exc
        if not isinstance(payload, dict) or payload.get("status") != "ready":
            raise AIGovernanceError(
                code="AI_GOVERNANCE_NOT_READY",
                message="AI Governance is not ready.",
            )
        return payload

    def mint_execution_ticket(
        self,
        *,
        ai_session_id: str,
        reservation_id: str,
        request_id: str,
        trace_id: str,
    ) -> dict:
        """Mint one provider-execution ticket with this client's service identity."""
        return self._authorized_post(
            "/api/ai/execution-ticket",
            {
                "ai_session_id": ai_session_id,
                "reservation_id": reservation_id,
                "request_id": request_id,
            },
            trace_id,
        )

    def consume_execution_ticket(self, *, ticket: str, trace_id: str) -> dict:
        """Exchange a single-use ticket for its provider assignment."""
        return self._authorized_post(
            "/internal/ai/execution-tickets/consume",
            {"execution_ticket": ticket},
            trace_id,
        )

    def _authorized_post(self, path: str, payload: dict, request_id: str, *, extra_scope: str = "") -> dict:
        return self._authorized_write("post", path, payload, request_id, extra_scope=extra_scope)

    def _authorized_put(self, path: str, payload: dict, request_id: str) -> dict:
        return self._authorized_write("put", path, payload, request_id)

    def _authorized_write(
        self, method: str, path: str, payload: dict, request_id: str, *, extra_scope: str = ""
    ) -> dict:
        for attempt in range(2):
            token = self._service_token(force_refresh=attempt == 1, extra_scope=extra_scope)
            try:
                response = getattr(self.session, method)(
                    f"{self.base_url}{path}",
                    json=payload,
                    headers={
                        "Authorization": f"Bearer {token}",
                        "X-Request-ID": request_id,
                    },
                    timeout=self.timeout,
                    verify=self.verify_tls,
                )
            except requests.RequestException as exc:
                raise AIGovernanceError(
                    code="AI_GOVERNANCE_UNAVAILABLE",
                    message="AI Governance is unavailable.",
                ) from exc
            if response.status_code == 401 and attempt == 0:
                self.clear_cached_token()
                continue
            if not 200 <= response.status_code < 300:
                raise AIGovernanceError.from_response(response)
            try:
                result = response.json()
            except ValueError as exc:
                raise AIGovernanceError(
                    code="AI_GOVERNANCE_INVALID_RESPONSE",
                    message="AI Governance returned an invalid response.",
                ) from exc
            if not isinstance(result, dict):
                raise AIGovernanceError(
                    code="AI_GOVERNANCE_INVALID_RESPONSE",
                    message="AI Governance returned an invalid response.",
                )
            return result
        raise AIGovernanceError(
            code="AI_GOVERNANCE_AUTH_FAILED",
            message="SpeedyMesh Core could not authenticate to AI Governance.",
            status_code=503,
        )

    def _authorized_get(self, path: str, request_id: str, params: dict | None = None) -> dict:
        for attempt in range(2):
            token = self._service_token(force_refresh=attempt == 1)
            request_kwargs = {
                "headers": {
                    "Authorization": f"Bearer {token}",
                    "X-Request-ID": request_id,
                },
                "timeout": self.timeout,
                "verify": self.verify_tls,
            }
            if params is not None:
                request_kwargs["params"] = params
            try:
                response = self.session.get(
                    f"{self.base_url}{path}",
                    **request_kwargs,
                )
            except requests.RequestException as exc:
                raise AIGovernanceError(
                    code="AI_GOVERNANCE_UNAVAILABLE",
                    message="AI Governance is unavailable.",
                ) from exc
            if response.status_code == 401 and attempt == 0:
                self.clear_cached_token()
                continue
            if not 200 <= response.status_code < 300:
                raise AIGovernanceError.from_response(response)
            try:
                result = response.json()
            except ValueError as exc:
                raise AIGovernanceError(
                    code="AI_GOVERNANCE_INVALID_RESPONSE",
                    message="AI Governance returned an invalid response.",
                ) from exc
            if not isinstance(result, dict):
                raise AIGovernanceError(
                    code="AI_GOVERNANCE_INVALID_RESPONSE",
                    message="AI Governance returned an invalid response.",
                )
            return result
        raise AIGovernanceError(
            code="AI_GOVERNANCE_AUTH_FAILED",
            message="SpeedyMesh Core could not authenticate to AI Governance.",
            status_code=503,
        )

    def create_session(
        self,
        *,
        subject: str,
        feature_id: str,
        deployment_id: str,
        organization_id: str,
        team_id: str,
        context: dict,
        request_id: str,
    ) -> dict:
        return self._authorized_post(
            "/internal/ai/sessions",
            {
                "contract_version": "1.0",
                "subject": subject,
                "feature_id": feature_id,
                "deployment_id": deployment_id,
                "organization_id": organization_id,
                "team_id": team_id,
                "context": context,
            },
            request_id,
        )

    def get_session(self, session_id: str, request_id: str) -> dict:
        return self._authorized_get(f"/api/ai/sessions/{_segment(session_id)}", request_id)

    def renew_session(self, session_id: str, request_id: str) -> dict:
        return self._authorized_post(f"/internal/ai/sessions/{_segment(session_id)}/renew", {}, request_id)

    def expire_session(self, session_id: str, request_id: str) -> dict:
        return self._authorized_post(f"/internal/ai/sessions/{_segment(session_id)}/expire", {}, request_id)

    def evaluate_access(
        self,
        *,
        subject: str,
        feature_id: str,
        deployment_id: str,
        organization_id: str,
        team_id: str,
        request_id: str,
    ) -> dict:
        return self._authorized_post(
            "/internal/ai/access/evaluate",
            {
                "contract_version": "1.0",
                "subject": subject,
                "feature_id": feature_id,
                "deployment_id": deployment_id,
                "organization_id": organization_id,
                "team_id": team_id,
            },
            request_id,
        )

    def admit_call(
        self,
        *,
        subject: str,
        feature_id: str,
        deployment_id: str,
        organization_id: str,
        team_id: str,
        tool: str,
        product_id: str,
        request_id: str,
    ) -> dict:
        """Ask Governance to admit one call of an access-only feature (contract 1.0, SPEED-1355).

        Metadata only: the tool's name and the product's id, never arguments.
        The request id is the call's own at the AI Fabric and becomes its idempotency key.
        """
        return self._authorized_post(
            "/internal/ai/calls/admit",
            {
                "contract_version": "1.0",
                "request_id": request_id,
                "subject": subject,
                "feature_id": feature_id,
                "deployment_id": deployment_id,
                "organization_id": organization_id,
                "team_id": team_id,
                "tool": tool,
                "product_id": product_id,
            },
            request_id,
            extra_scope=self.ADMISSION_SCOPE,
        )

    def release_call(self, *, lease_id: str, outcome: str, latency_ms: int, request_id: str) -> dict:
        """Report how an admitted call ended (contract 1.0, SPEED-1355)."""
        return self._authorized_post(
            "/internal/ai/calls/release",
            {
                "contract_version": "1.0",
                "lease_id": lease_id,
                "request_id": request_id,
                "outcome": outcome,
                "latency_ms": latency_ms,
            },
            request_id,
            extra_scope=self.ADMISSION_SCOPE,
        )

    def set_request_limit(self, *, payload: dict, request_id: str) -> dict:
        return self._authorized_put("/api/ai/admin/request-limits", payload, request_id)

    def get_personal_activity(self, *, params: dict, request_id: str) -> dict:
        """One person's own governed calls. The subject is the containment."""
        return self._authorized_get("/internal/ai/activity", request_id, params=params)

    def get_admin_read(self, operation: str, *, params: dict, request_id: str) -> dict:
        """Call one fixed Governance admin read; arbitrary paths are impossible."""
        try:
            path = _ADMIN_READ_PATHS[operation]
        except KeyError as exc:
            raise ValueError("Unsupported AI Governance admin operation.") from exc
        return self._authorized_get(path, request_id, params=params)

    def set_child_budget(self, *, payload: dict, request_id: str) -> dict:
        return self._authorized_put("/api/ai/admin/budgets", payload, request_id)

    def set_child_entitlement(self, *, payload: dict, request_id: str) -> dict:
        return self._authorized_post("/api/ai/admin/entitlements", payload, request_id)

    def revoke_admin_session(self, session_id: str, *, payload: dict, request_id: str) -> dict:
        return self._authorized_post(
            f"/api/ai/admin/sessions/{_segment(session_id)}/revoke",
            payload,
            request_id,
        )

    def set_feature(self, feature_id: str, *, payload: dict, request_id: str) -> dict:
        return self._authorized_put(
            f"/api/ai/admin/features/{_segment(feature_id)}",
            payload,
            request_id,
        )

    def create_model_profile(self, *, payload: dict, request_id: str) -> dict:
        return self._authorized_post("/api/ai/admin/model-profiles", payload, request_id)

    def create_model_policy(self, *, payload: dict, request_id: str) -> dict:
        return self._authorized_post("/api/ai/admin/model-policies", payload, request_id)

    def activate_model_policy(
        self,
        policy_id: str,
        *,
        payload: dict,
        request_id: str,
    ) -> dict:
        return self._authorized_post(
            f"/api/ai/admin/model-policies/{_segment(policy_id)}/activate",
            payload,
            request_id,
        )

"""Browser-facing Core facade for Pipeline Copilot.

Conversation CRUD is a plain relay under the caller's own token (the Copilot
scopes conversations to the token's subject); generation is reserved,
model-pinned, metered and settled by :mod:`ai_fabric.copilot`.
"""

from __future__ import annotations

import json
import logging

import requests
from django.conf import settings
from django.http import StreamingHttpResponse
from rest_framework import status
from rest_framework.renderers import BaseRenderer, JSONRenderer
from rest_framework.response import Response
from rest_framework.views import APIView

from utils.keycloak_auth import get_current_user

from .client import AIGovernanceError
from .copilot import FEATURE_ID, copilot_is_governed, copilot_url, metered_relay, reserve_generation
from .services import evaluate_feature_access
from .views import _error_response

logger = logging.getLogger(__name__)

_READ_SCOPE = "pipeline:read"
_WRITE_SCOPE = "pipeline:add"
_SSE_HEADERS = {"Cache-Control": "no-cache", "X-Accel-Buffering": "no"}
_MAX_TITLE_LENGTH = 200


def _local_error(request, code: str, message: str, http_status: int, retryable: bool = False) -> Response:
    return Response(
        {
            "code": code,
            "message": message,
            "request_id": getattr(request, "request_id", ""),
            "retryable": retryable,
        },
        status=http_status,
    )


def _upstream_json(response: requests.Response) -> dict:
    try:
        body = response.json()
    except ValueError:
        return {}
    return body if isinstance(body, (dict, list)) else {}


class _GovernedCopilotView(APIView):
    keycloak_scopes = {"GET": _READ_SCOPE, "POST": _WRITE_SCOPE, "DELETE": _WRITE_SCOPE, "DEFAULT": _WRITE_SCOPE}

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        self.trace_id = getattr(request, "request_id", "")

    def _precheck(self, request):
        """Return ``(subject, bearer, error_response)``; error_response wins when set."""
        if not copilot_is_governed():
            return (
                None,
                None,
                _local_error(
                    request,
                    "AI_FEATURE_DISABLED",
                    "Governed Pipeline Copilot is not enabled for this deployment.",
                    status.HTTP_503_SERVICE_UNAVAILABLE,
                ),
            )
        current_user = get_current_user(request)
        subject = str((current_user or {}).get("id") or "").strip()
        authorization = request.META.get("HTTP_AUTHORIZATION", "")
        if not subject or not authorization.lower().startswith("bearer "):
            return (
                None,
                None,
                _local_error(
                    request, "AI_UNAUTHENTICATED", "Sign in to use Pipeline Copilot.", status.HTTP_401_UNAUTHORIZED
                ),
            )
        return subject, authorization, None

    def _relay(self, request, *, method: str, path: str, authorization: str, body: dict | None = None):
        try:
            response = requests.request(
                method,
                copilot_url(path),
                headers={
                    "Authorization": authorization,
                    "Accept": "application/json",
                    "X-Request-ID": self.trace_id,
                },
                json=body,
                timeout=settings.AI_FABRIC_PIPELINE_COPILOT["RELAY_TIMEOUT_SECONDS"],
            )
        except requests.RequestException:
            logger.warning("Pipeline Copilot is unreachable for %s %s", method, path)
            return None
        return response

    def _relay_response(self, request, response):
        if response is None:
            return _local_error(
                request,
                "COPILOT_UNAVAILABLE",
                "Pipeline Copilot is unavailable. Try again shortly.",
                status.HTTP_502_BAD_GATEWAY,
                retryable=True,
            )
        if response.status_code == status.HTTP_204_NO_CONTENT or not response.content:
            return Response(status=response.status_code)
        return Response(_upstream_json(response), status=response.status_code)


class GovernedCopilotAccessView(_GovernedCopilotView):
    """The caller's own Copilot access decision and allowance, metadata only."""

    keycloak_scopes = {"GET": _READ_SCOPE, "DEFAULT": _READ_SCOPE}

    def get(self, request):
        current_user = get_current_user(request)
        try:
            result = evaluate_feature_access(feature_id=FEATURE_ID, current_user=current_user, request_id=self.trace_id)
        except AIGovernanceError as governance_error:
            return _error_response(governance_error, self.trace_id)
        return Response({"feature_id": FEATURE_ID, **result})


class GovernedCopilotSessionListView(_GovernedCopilotView):
    def get(self, request):
        _, authorization, error = self._precheck(request)
        if error:
            return error
        return self._relay_response(
            request, self._relay(request, method="GET", path="/api/sessions", authorization=authorization)
        )

    def post(self, request):
        _, authorization, error = self._precheck(request)
        if error:
            return error
        title = request.data.get("title") if isinstance(request.data, dict) else None
        body = {"title": str(title)[:_MAX_TITLE_LENGTH]} if title else {}
        return self._relay_response(
            request,
            self._relay(request, method="POST", path="/api/sessions", authorization=authorization, body=body),
        )


class GovernedCopilotSessionDetailView(_GovernedCopilotView):
    def get(self, request, session_id):
        _, authorization, error = self._precheck(request)
        if error:
            return error
        return self._relay_response(
            request,
            self._relay(request, method="GET", path=f"/api/sessions/{session_id}", authorization=authorization),
        )

    def delete(self, request, session_id):
        _, authorization, error = self._precheck(request)
        if error:
            return error
        return self._relay_response(
            request,
            self._relay(request, method="DELETE", path=f"/api/sessions/{session_id}", authorization=authorization),
        )


class _EventStreamRenderer(BaseRenderer):
    """Lets an ``Accept: text/event-stream`` client through content negotiation.

    The stream itself is a StreamingHttpResponse and never rendered; only the
    JSON error bodies returned before streaming starts pass through here.
    """

    media_type = "text/event-stream"
    format = "event-stream"
    charset = "utf-8"

    def render(self, data, accepted_media_type=None, renderer_context=None):
        return b"" if data is None else json.dumps(data).encode(self.charset)


class GovernedCopilotGenerateView(_GovernedCopilotView):
    renderer_classes = [JSONRenderer, _EventStreamRenderer]
    # Per-user rate of the removed broker (30/min); see DEFAULT_THROTTLE_RATES.
    throttle_scope = "copilot_generate"

    def post(self, request, session_id):
        subject, authorization, error = self._precheck(request)
        if error:
            return error

        conversation_id = str(session_id)
        # Ownership first: a conversation that is not the caller's must not get
        # a governed session or a reservation bound to it, regardless of what
        # the request body contains.
        owned = self._relay(request, method="GET", path=f"/api/sessions/{conversation_id}", authorization=authorization)
        if owned is None or owned.status_code != status.HTTP_200_OK:
            return self._relay_response(request, owned)

        data = request.data if isinstance(request.data, dict) else {}
        prompt = data.get("prompt")
        if not isinstance(prompt, str) or not prompt.strip():
            return _local_error(request, "COPILOT_PROMPT_REQUIRED", "Describe the pipeline to generate.", 400)
        # Only the Copilot's own inputs are forwarded; the model is never the
        # browser's to choose -- Governance assigns it below.
        payload = {"prompt": prompt}
        for name in ("xml", "pipeline_name"):
            value = data.get(name)
            if isinstance(value, str) and value:
                payload[name] = value

        try:
            generation = reserve_generation(
                subject=subject,
                conversation_id=conversation_id,
                payload=payload,
                trace_id=self.trace_id,
            )
        except AIGovernanceError as governance_error:
            return _error_response(governance_error, self.trace_id)

        payload["model"] = generation.upstream_model
        try:
            upstream = requests.post(
                copilot_url(f"/api/sessions/{conversation_id}/generate"),
                json=payload,
                headers={
                    "Authorization": authorization,
                    "Accept": "text/event-stream",
                    "X-Request-ID": self.trace_id,
                },
                stream=True,
                timeout=(10, settings.AI_FABRIC_PIPELINE_COPILOT["STREAM_TIMEOUT_SECONDS"]),
            )
        except requests.RequestException:
            generation.release("upstream unavailable", "upstream_unavailable")
            return _local_error(
                request,
                "COPILOT_UNAVAILABLE",
                "Pipeline Copilot is unavailable. Try again shortly.",
                status.HTTP_502_BAD_GATEWAY,
                retryable=True,
            )

        if upstream.status_code >= 400:
            generation.release("upstream rejected", "upstream_rejected")
            upstream_status = upstream.status_code
            upstream.close()
            return _local_error(
                request,
                "PROVIDER_ERROR",
                "Pipeline Copilot rejected the request.",
                upstream_status if upstream_status < 500 else status.HTTP_502_BAD_GATEWAY,
                retryable=upstream_status >= 500,
            )

        response = StreamingHttpResponse(
            metered_relay(upstream, generation),
            content_type="text/event-stream",
        )
        for header, value in _SSE_HEADERS.items():
            response[header] = value
        return response

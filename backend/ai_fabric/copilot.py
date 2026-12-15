"""Core as the governed gateway for Pipeline Copilot.

The published Copilot image has no AI Governance client of its own, so Core
does the feature-side half of the contract around every relayed generation:

1. Authenticate the user and resolve their own organization/team.
2. Evaluate ``pipeline_copilot`` access on every generation and create (or
   reuse) a governed session bound to the Copilot conversation, as
   ``speedymesh-core``. A missing or disabled entitlement switch denies here,
   whatever Governance's global enforcement rollout flag says.
3. Reserve budget as ``speedymesh-pipeline-copilot`` -- the feature's own
   principal, never Core's -- before the Copilot is contacted at all.
4. Pin the generation to the model Governance assigned, overriding anything
   the browser sent.
5. Relay the Copilot stream, then commit the estimated usage (or release the
   hold when nothing ran) and write a metadata-only audit event.

Prompts, generated XML and bearer tokens never reach Governance.
"""

from __future__ import annotations

import json
import logging
import threading
import time
import uuid
from dataclasses import dataclass, field, replace
from datetime import datetime
from datetime import timezone as dt_timezone

import requests
from django.conf import settings
from django.core.cache import cache
from django.utils.dateparse import parse_datetime

from .client import AIGovernanceClient, AIGovernanceError
from .membership import resolve_session_membership
from .services import feature_configuration, feature_is_enabled, require_feature_launch_access

logger = logging.getLogger(__name__)

FEATURE_ID = "pipeline_copilot"
RESOURCE_TYPE = "pipeline-copilot"
ARTIFACT_TYPE = "hop-pipeline"
_SESSION_CACHE_PREFIX = "ai-fabric:copilot-session"
_SESSION_EXPIRY_MARGIN_SECONDS = 60
_TEXT_FIELDS = ("content", "xml", "message")
# Keep-alives prove nothing ran. ``start`` does count as model work -- the image
# emits it only after its prompt-guard model call has passed -- but its status
# text is not model output, so it adds no tokens.
_KEEPALIVE_EVENT_TYPES = frozenset({"heartbeat"})
_NON_OUTPUT_EVENT_TYPES = frozenset({"heartbeat", "start"})
# A commit that fails for a transient reason is retried with the same
# request_id and reservation_id (SPEED-2325): Governance's commit is idempotent
# and accepts a late commit, so a retry can only settle the usage once. Only the
# first attempt runs on the response path: under ASGI the response body is sent
# once the stream generator returns, so the waits between retries run on a
# background thread and never delay the browser.
_COMMIT_ATTEMPTS = 3
_COMMIT_RETRY_BACKOFF_SECONDS = 0.5


def copilot_is_governed() -> bool:
    try:
        return feature_is_enabled(FEATURE_ID)
    except AIGovernanceError:
        return False


def _config() -> dict:
    return settings.AI_FABRIC_PIPELINE_COPILOT


def _commit_is_transient(error: AIGovernanceError) -> bool:
    """Governance never got the commit, or failed before finishing it: try again.

    The network, a timeout, an unreachable identity provider and 5xx answers
    are transient. A 4xx is Governance's definitive answer (an unknown
    reservation, one already released, a commit that differs from the first),
    and so is an error the client marks not retryable (missing configuration).
    """
    return error.retryable and error.status_code >= 500


def estimate_tokens(text: str) -> int:
    """~4 characters per token; the image reports no usage, so this is the meter."""
    return (len(text) + 3) // 4 if text else 0


class CopilotGovernanceClient(AIGovernanceClient):
    """Governance client authenticated as the Copilot feature principal.

    Its own class-level token cache: sharing the parent's would hand Core's
    token to feature calls, or the Copilot's to Core's admin calls.
    """

    _token_lock = threading.Lock()
    _access_token = ""
    _access_token_expires_at = 0.0

    def __init__(self, session: requests.Session | None = None):
        super().__init__(session)
        configuration = _config()
        self.client_id = configuration["CLIENT_ID"]
        self.client_secret = configuration["CLIENT_SECRET"]
        self.scope = configuration["SCOPE"]

    def reserve(
        self,
        *,
        ai_session_id: str,
        operation_id: str,
        request_id: str,
        model_alias: str,
        estimated_input_tokens: int,
        max_output_tokens: int,
        trace_id: str,
    ) -> dict:
        return self._authorized_post(
            "/api/ai/usage/reserve",
            {
                "contract_version": "1.0",
                "ai_session_id": ai_session_id,
                "operation_id": operation_id,
                "request_id": request_id,
                "model_alias": model_alias,
                "estimated_input_tokens": estimated_input_tokens,
                "max_output_tokens": max_output_tokens,
            },
            trace_id,
        )

    def commit(
        self,
        *,
        reservation_id: str,
        request_id: str,
        input_tokens: int,
        output_tokens: int,
        provider: str,
        model: str,
        outcome: str,
        trace_id: str,
    ) -> dict:
        return self._authorized_post(
            "/api/ai/usage/commit",
            {
                "contract_version": "1.0",
                "reservation_id": reservation_id,
                "request_id": request_id,
                "usage": {
                    "input_tokens": input_tokens,
                    "output_tokens": output_tokens,
                    "total_tokens": input_tokens + output_tokens,
                },
                "provider": provider,
                "model": model,
                "outcome": outcome,
                "usage_source": "estimate",
                "streamed": True,
            },
            trace_id,
        )

    def release(self, *, reservation_id: str, request_id: str, reason: str, trace_id: str) -> dict:
        return self._authorized_post(
            "/api/ai/usage/release",
            {
                "contract_version": "1.0",
                "reservation_id": reservation_id,
                "request_id": request_id,
                "reason": reason,
            },
            trace_id,
        )

    def audit(
        self,
        *,
        event_type: str,
        ai_session_id: str,
        operation_id: str,
        request_id: str,
        outcome: str,
        metadata: dict,
        trace_id: str,
    ) -> dict:
        return self._authorized_post(
            "/api/ai/audit/events",
            {
                "contract_version": "1.0",
                "event_id": str(uuid.uuid4()),
                "event_type": event_type,
                "timestamp": datetime.now(dt_timezone.utc).isoformat(),
                "ai_session_id": ai_session_id,
                "operation_id": operation_id,
                "request_id": request_id,
                "outcome": outcome,
                "metadata": metadata,
            },
            trace_id,
        )


def _session_cache_key(subject: str, conversation_id: str) -> str:
    return f"{_SESSION_CACHE_PREFIX}:{subject}:{conversation_id}"


def _cache_ttl(expires_at: str) -> int:
    parsed = parse_datetime(expires_at or "")
    if parsed is None:
        return 0
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=dt_timezone.utc)
    return int((parsed - datetime.now(dt_timezone.utc)).total_seconds()) - _SESSION_EXPIRY_MARGIN_SECONDS


def _require_copilot_access(*, subject: str, trace_id: str) -> tuple[dict, str]:
    """Ask Governance, as Core, whether this user may use Copilot right now.

    Runs before every generation, cached session or not: a switch turned off
    after a session was created must stop the next generation, and only this
    answer can (with Governance's rollout flag off, a reservation is not an
    access check). A missing or disabled platform, organization, team or user
    switch denies here, before any session, reservation or Copilot call
    (services.ENTITLEMENT_ENFORCED_FEATURES). Returns the caller's own
    membership and the deployment id for the session it may then create.
    """
    membership = resolve_session_membership(subject)
    deployment_id = feature_configuration(FEATURE_ID).get("deployment_id", settings.AI_GOVERNANCE["DEPLOYMENT_ID"])
    access = AIGovernanceClient().evaluate_access(
        subject=subject,
        feature_id=FEATURE_ID,
        deployment_id=deployment_id,
        organization_id=membership["organization_id"],
        team_id=membership["team_id"],
        request_id=trace_id,
    )
    try:
        require_feature_launch_access(FEATURE_ID, access)
    except AIGovernanceError as denial:
        # Governance has no session to hang an audit event on yet, so the
        # refusal is recorded here, metadata only: no prompt, no token.
        logger.warning(
            "Pipeline Copilot access denied before any reservation: subject=%s code=%s status=%s request=%s",
            subject,
            denial.code,
            denial.status_code,
            trace_id,
            extra={
                "request_id": trace_id,
                "ai_feature_id": FEATURE_ID,
                "ai_denial_code": denial.code,
                "ai_subject": subject,
            },
        )
        raise
    return membership, deployment_id


def governed_session_id(*, subject: str, conversation_id: str, trace_id: str, force_new: bool = False) -> str:
    """The Governance session for one user's Copilot conversation.

    Access is evaluated first on every call (see _require_copilot_access);
    only then is a cached session reused. A new one is created as Core with
    the user's own organization/team -- never a browser-supplied one -- and
    reused for the conversation until shortly before it expires.
    """
    membership, deployment_id = _require_copilot_access(subject=subject, trace_id=trace_id)
    key = _session_cache_key(subject, conversation_id)
    if not force_new:
        cached = cache.get(key)
        if cached:
            return cached

    core = AIGovernanceClient()
    created = core.create_session(
        subject=subject,
        feature_id=FEATURE_ID,
        deployment_id=deployment_id,
        organization_id=membership["organization_id"],
        team_id=membership["team_id"],
        context={
            "schema": feature_configuration(FEATURE_ID)["context_schema"],
            "resource": {"type": RESOURCE_TYPE, "id": conversation_id},
        },
        request_id=trace_id,
    )
    session_id = created.get("ai_session_id")
    if not isinstance(session_id, str) or not session_id:
        raise AIGovernanceError(
            code="AI_GOVERNANCE_INVALID_RESPONSE",
            message="AI Governance returned an invalid session.",
        )
    ttl = _cache_ttl(created.get("ai_session_expires_at") or created.get("expires_at") or "")
    if ttl > 0:
        cache.set(key, session_id, ttl)
    return session_id


@dataclass
class GovernedGeneration:
    """One governed Copilot generation: reservation held, stream not yet run."""

    subject: str
    conversation_id: str
    trace_id: str
    ai_session_id: str
    operation_id: str
    request_id: str
    reservation_id: str
    provider: str
    model: str
    policy_id: str
    estimated_input_tokens: int
    started: float = field(default_factory=time.monotonic)
    settled: bool = False
    # The background thread that retries a failed commit, if one was started.
    retry_thread: threading.Thread | None = field(default=None, repr=False)

    @property
    def upstream_model(self) -> str:
        # litellm/CrewAI routing string, e.g. "groq/openai/gpt-oss-120b".
        return f"{self.provider}/{self.model}"

    def _metadata(self, **extra) -> dict:
        metadata = {
            "latency_ms": int((time.monotonic() - self.started) * 1000),
            "usage_source": "estimate",
            "streamed": True,
        }
        if self.policy_id:
            metadata["policy_id"] = self.policy_id
        metadata.update({key: value for key, value in extra.items() if value not in (None, "")})
        return metadata

    def _audit(self, client: CopilotGovernanceClient, event_type: str, outcome: str, **extra) -> None:
        try:
            client.audit(
                event_type=event_type,
                ai_session_id=self.ai_session_id,
                operation_id=self.operation_id,
                request_id=self.request_id,
                outcome=outcome,
                metadata=self._metadata(**extra),
                trace_id=self.trace_id,
            )
        except AIGovernanceError:
            logger.exception("Copilot audit event %s was not recorded (request %s)", event_type, self.request_id)

    def release(self, reason: str, reason_code: str) -> None:
        """Nothing ran upstream: return the hold and record why."""
        if self.settled:
            return
        self.settled = True
        client = CopilotGovernanceClient()
        try:
            client.release(
                reservation_id=self.reservation_id,
                request_id=self.request_id,
                reason=reason,
                trace_id=self.trace_id,
            )
        except AIGovernanceError:
            # The hold expires on its own; never turn a settlement miss into a
            # second, unmetered attempt.
            logger.exception("Copilot reservation %s was not released", self.reservation_id)
        self._audit(client, "model_call_failed", "released", reason_code=reason_code)

    def commit(self, *, outcome: str, output_tokens: int, reason_code: str = "", artifact: bool = False) -> None:
        """Commit the usage; a transient failure is retried off the caller's thread.

        The first attempt runs here. When it fails for a transient reason, the
        waits and the remaining attempts (and the audit events that follow the
        commit) move to a background thread, so the stream the browser reads is
        not held back by Governance being down.
        """
        if self.settled:
            return
        self.settled = True
        client = CopilotGovernanceClient()
        attempts = max(1, int(_config().get("COMMIT_ATTEMPTS", _COMMIT_ATTEMPTS)))
        if self._try_commit(client, outcome, output_tokens, attempt=1, attempts=attempts) is None:
            self.retry_thread = threading.Thread(
                target=self._retry_commit,
                args=(client, outcome, output_tokens, reason_code, artifact, attempts),
                name=f"copilot-commit-retry-{self.request_id}",
                daemon=True,
            )
            self.retry_thread.start()
            return
        self._audit_commit(client, outcome, reason_code, artifact)

    def _audit_commit(self, client: CopilotGovernanceClient, outcome: str, reason_code: str, artifact: bool) -> None:
        event_type = "model_call_completed" if outcome == "success" else "model_call_failed"
        self._audit(client, event_type, outcome, reason_code=reason_code)
        if artifact:
            self._audit(client, "artifact_generated", "generated", artifact_type=ARTIFACT_TYPE)

    def _retry_commit(
        self,
        client: CopilotGovernanceClient,
        outcome: str,
        output_tokens: int,
        reason_code: str,
        artifact: bool,
        attempts: int,
    ) -> None:
        backoff = float(_config().get("COMMIT_RETRY_BACKOFF_SECONDS", _COMMIT_RETRY_BACKOFF_SECONDS))
        try:
            for attempt in range(2, attempts + 1):
                time.sleep(backoff * 2 ** (attempt - 2))
                if self._try_commit(client, outcome, output_tokens, attempt=attempt, attempts=attempts) is not None:
                    break
            self._audit_commit(client, outcome, reason_code, artifact)
        except Exception:
            logger.exception("Copilot commit retry crashed (request %s)", self.request_id)

    def _try_commit(
        self, client: CopilotGovernanceClient, outcome: str, output_tokens: int, *, attempt: int, attempts: int
    ) -> bool | None:
        """One commit attempt, with the same request_id and reservation_id every time.

        True: committed. None: failed transiently and attempts remain, try
        again. False: failed for good; the alert is logged here.
        """
        try:
            client.commit(
                reservation_id=self.reservation_id,
                request_id=self.request_id,
                input_tokens=self.estimated_input_tokens,
                output_tokens=output_tokens,
                provider=self.provider,
                model=self.model,
                outcome=outcome,
                trace_id=self.trace_id,
            )
            return True
        except AIGovernanceError as error:
            logger.warning(
                "Copilot commit attempt %s of %s failed (request %s): %s, status %s",
                attempt,
                attempts,
                self.request_id,
                error.code,
                error.status_code,
            )
            if attempt < attempts and _commit_is_transient(error):
                return None
        # The alert: the reservation expires on its own, and this usage is then
        # missing from the budget. Same shape as audit_write_failed (SPEED-2193).
        logger.error(
            "usage_commit_failed request_id=%s reservation_id=%s",
            self.request_id,
            self.reservation_id,
            extra={"request_id": self.request_id, "reservation_id": self.reservation_id},
        )
        return False


def reserve_generation(*, subject: str, conversation_id: str, payload: dict, trace_id: str) -> GovernedGeneration:
    """Reserve before the Copilot is contacted; no reservation, no provider call."""
    configuration = _config()
    estimated_input = configuration["PROMPT_OVERHEAD_TOKENS"] + estimate_tokens(
        "".join(str(payload.get(name) or "") for name in ("prompt", "xml", "pipeline_name"))
    )
    client = CopilotGovernanceClient()
    session_id = governed_session_id(subject=subject, conversation_id=conversation_id, trace_id=trace_id)
    operation_id = str(uuid.uuid4())
    request_id = str(uuid.uuid4())

    def _reserve(ai_session_id: str) -> dict:
        try:
            return client.reserve(
                ai_session_id=ai_session_id,
                operation_id=operation_id,
                request_id=request_id,
                model_alias=configuration["MODEL_ALIAS"],
                estimated_input_tokens=estimated_input,
                max_output_tokens=configuration["MAX_OUTPUT_TOKENS"],
                trace_id=trace_id,
            )
        except AIGovernanceError as error:
            if error.code == "AI_BUDGET_EXCEEDED" and error.errors is None:
                # Say what one call needs, so the browser can tell a user whose
                # allowance is merely below one generation from one who spent it.
                raise replace(
                    error,
                    errors={"required_tokens": estimated_input + configuration["MAX_OUTPUT_TOKENS"]},
                ) from error
            raise

    try:
        reservation = _reserve(session_id)
    except AIGovernanceError as error:
        if error.code != "SESSION_NOT_FOUND":
            raise
        # Expired or revoked since it was cached: one fresh session, re-checked
        # for access, then give up.
        session_id = governed_session_id(
            subject=subject, conversation_id=conversation_id, trace_id=trace_id, force_new=True
        )
        reservation = _reserve(session_id)

    # The id is read before the assignment is touched, and a non-dict
    # assignment counts as malformed, so no assignment shape can raise ahead
    # of the release below.
    reservation_id = reservation.get("reservation_id")
    assignment = reservation.get("model_assignment")
    if not isinstance(assignment, dict):
        assignment = {}
    provider = assignment.get("provider")
    model = assignment.get("model")
    reservation_ok = isinstance(reservation_id, str) and bool(reservation_id)
    assignment_ok = all(isinstance(value, str) and bool(value) for value in (provider, model))
    if not (reservation_ok and assignment_ok):
        if reservation_ok:
            # The hold is real even when the assignment is unusable; return it
            # so a malformed response never strands a reservation.
            try:
                client.release(
                    reservation_id=reservation_id,
                    request_id=request_id,
                    reason="invalid model assignment",
                    trace_id=trace_id,
                )
            except AIGovernanceError:
                logger.exception("Copilot reservation %s was not released", reservation_id)
        raise AIGovernanceError(
            code="AI_GOVERNANCE_INVALID_RESPONSE",
            message="AI Governance returned an invalid reservation.",
        )
    return GovernedGeneration(
        subject=subject,
        conversation_id=conversation_id,
        trace_id=trace_id,
        ai_session_id=session_id,
        operation_id=operation_id,
        request_id=request_id,
        reservation_id=reservation_id,
        provider=provider,
        model=model,
        policy_id=str(assignment.get("policy_id") or ""),
        estimated_input_tokens=estimated_input,
    )


class StreamMeter:
    """Watches the Copilot SSE stream for emitted text and the terminal event."""

    def __init__(self):
        self.emitted_chars = 0
        self.data_events = 0
        # Events other than the terminal error: the model work that ran before it.
        self.work_events = 0
        self.terminal_type = ""
        self.produced_xml = False
        self._buffer = ""

    def feed(self, chunk: bytes) -> None:
        self._buffer += chunk.decode("utf-8", errors="replace")
        while "\n" in self._buffer:
            line, self._buffer = self._buffer.split("\n", 1)
            self._observe(line.strip())

    def finish(self) -> None:
        if self._buffer.strip():
            self._observe(self._buffer.strip())
        self._buffer = ""

    def _observe(self, line: str) -> None:
        if not line.startswith("data:"):
            return
        try:
            event = json.loads(line[len("data:") :].strip())
        except (TypeError, ValueError):
            return
        if not isinstance(event, dict):
            return
        event_type = event.get("type")
        if not isinstance(event_type, str):
            # An unhashable type (a list, say) would raise in the membership
            # checks below, and from `finish()` that is inside `finally`, ahead
            # of the commit or release that settles the reservation.
            event_type = ""
        if event_type in _KEEPALIVE_EVENT_TYPES:
            return
        self.data_events += 1
        if event_type in ("done", "error"):
            self.terminal_type = event_type
        if event_type != "error":
            self.work_events += 1
        if event_type == "done" and event.get("xml"):
            self.produced_xml = True
        if event_type in _NON_OUTPUT_EVENT_TYPES:
            return
        for name in _TEXT_FIELDS:
            value = event.get(name)
            if isinstance(value, str):
                self.emitted_chars += len(value)

    @property
    def output_tokens(self) -> int:
        return (self.emitted_chars + 3) // 4


def metered_relay(
    upstream: requests.Response,
    generation: GovernedGeneration,
    chunk_size: int = 8192,
    deadline_seconds: float | None = None,
):
    """Yield the Copilot stream verbatim, then settle the reservation exactly once.

    Settlement runs in ``finally`` so a browser disconnect (GeneratorExit), an
    upstream break, a clean finish and the wall-clock deadline all end in
    commit or release. The read timeout only bounds the gap between bytes, so
    the deadline is what stops an upstream that keeps sending heartbeats.
    """
    if deadline_seconds is None:
        deadline_seconds = _config()["STREAM_DEADLINE_SECONDS"]
    deadline = time.monotonic() + deadline_seconds
    meter = StreamMeter()
    failure = ""
    try:
        for chunk in upstream.iter_content(chunk_size=chunk_size):
            if time.monotonic() >= deadline:
                failure = "deadline_exceeded"
                logger.warning("Copilot stream passed its deadline (request %s)", generation.request_id)
                yield _DEADLINE_EVENT
                break
            if not chunk:
                continue
            meter.feed(chunk)
            yield chunk
    except GeneratorExit:
        failure = failure or "client_disconnected"
        raise
    except requests.RequestException:
        failure = "upstream_stream_broken"
        logger.warning("Copilot stream broke mid-generation (request %s)", generation.request_id)
    finally:
        meter.finish()
        upstream.close()
        if meter.terminal_type == "done":
            generation.commit(outcome="success", output_tokens=meter.output_tokens, artifact=meter.produced_xml)
        elif meter.terminal_type == "error" and meter.work_events:
            generation.commit(outcome="failed", output_tokens=meter.output_tokens, reason_code="copilot_error")
        elif meter.terminal_type == "error":
            # Refused before any model work (the prompt guard failed, say):
            # nothing ran, so nothing is charged.
            generation.release("copilot error before any model work", "copilot_error")
        elif meter.data_events:
            # Model calls ran but the generation never finished: charge what
            # was observed rather than pretend nothing was spent.
            generation.commit(
                outcome="partial",
                output_tokens=meter.output_tokens,
                reason_code=failure or "stream_incomplete",
            )
        else:
            generation.release(failure.replace("_", " ") or "no output", failure or "no_output")


# The browser's own stream ends here instead of hanging; this event is not fed
# to the meter, so it never counts as the Copilot's terminal event. The leading
# blank line closes whatever event the last chunk left half-written.
_DEADLINE_EVENT = b'\n\ndata: {"type": "error", "message": "Pipeline Copilot took too long. Try again."}\n\n'


def copilot_url(path: str) -> str:
    return _config()["BASE_URL"].rstrip("/") + path

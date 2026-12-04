"""Process endpoints shaped for the assistant (SPEED-1996, RFC 0016).

Core is the only place the rules live: ownership of the process (Airflow's owner list
must contain the caller), the data owner gate for a process that builds a data product,
the retry key, the active-run guard, the cooldown and daily cap, explicit pause, guarded
cancel, the Core-generated process id, and an audit row per action. The MCP tools call
these (and the tightened portal reads) and nothing else.

Every refusal is Core's common envelope (``code``, ``message``, ``request_id``,
``retryable``). Nothing a caller sends is forwarded to Airflow before it matched the
patterns of ``process.validation``; no request takes a URL, SQL, pipeline XML, a
credential, an ``id`` or a ``table_name``.
"""

import hashlib
import logging
from datetime import datetime, timezone

from django.conf import settings
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from audit_log.models import AuditLog
from core.permissions import IsKeycloakAuthenticated, IsNotOrganizationAdmin
from data_product.agent_access_policy import agent_access_allowed
from data_product.models import DataProduct
from mcp import catalogue
from pipeline.models import Pipeline
from utils.airflow import DAG_RUN_ORDER_NEWEST_FIRST, AirflowError, get_airflow_client, task_log_text
from utils.keycloak_auth import DataProductScope, get_current_user, get_keycloak_admin, user_has_dp_permission

from . import agent_ids, agent_ledger, audit, log_safety, validation
from .models import ProcessIdReservation
from .views import may_access_dag

logger = logging.getLogger(__name__)

ACTIVE_STATES = ("queued", "running")
FAILED_TASK_STATES = ("failed", "upstream_failed")
MAX_TASKS = 50
MAX_DIAGNOSED_TASKS = 5
# The factory's 409 detail when it already stores this id (airflow/plugins/factory.py).
FACTORY_ALREADY_EXISTS = "dag_id: already exists"
CREATE_FIELDS = {"name", "pipeline", "description", "schedule_interval", "date", "retry_key"}


def _factory_says_exists(response) -> bool:
    """True when the factory answered 409 because it already stores the id, not for another reason."""
    if response.status_code != status.HTTP_409_CONFLICT:
        return False
    try:
        return response.json().get("detail") == FACTORY_ALREADY_EXISTS
    except (ValueError, AttributeError):
        return False


class Refused(Exception):
    def __init__(self, http_status, code, message, retryable=False):
        self.http_status, self.code, self.message, self.retryable = http_status, code, message, retryable


def refusal(request, http_status, code, message, retryable=False) -> Response:
    response = Response(
        {"code": code, "message": message, "request_id": getattr(request, "request_id", None), "retryable": retryable},
        status=http_status,
    )
    response["Cache-Control"] = "no-store"
    return response


def _run_summary(run: dict) -> dict:
    return {
        "dag_run_id": run.get("dag_run_id"),
        "state": run.get("state"),
        "run_type": run.get("run_type"),
        "start_date": run.get("start_date"),
        "end_date": run.get("end_date"),
    }


class AgentProcessView(APIView):
    """Shared checks. A subclass sets ``keycloak_scopes`` and implements its methods."""

    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]

    def handle_exception(self, exc):
        if isinstance(exc, Refused):
            return refusal(self.request, exc.http_status, exc.code, exc.message, exc.retryable)
        if isinstance(exc, AirflowError):
            logger.warning("Airflow unreachable for an assistant process call: %s", exc)
            return refusal(
                self.request, 502, "CORE_UNAVAILABLE", "The scheduler could not be reached, please retry.", True
            )
        return super().handle_exception(exc)

    # -- identity and access ------------------------------------------------

    @staticmethod
    def subject(request) -> str:
        user = get_current_user(request)
        if not user or not user.get("id"):
            raise Refused(401, "NOT_AUTHENTICATED", "Not authenticated.")
        return str(user["id"])

    @staticmethod
    def check_dag_id(dag_id):
        if not validation.is_safe_dag_id(dag_id):
            raise Refused(400, "INVALID_REQUEST", "The process id is not valid.")

    @staticmethod
    def check_run_id(run_id):
        if not validation.is_safe_run_id(run_id):
            raise Refused(400, "INVALID_REQUEST", "The run id is not valid.")

    @staticmethod
    def product_for(dag_id):
        return DataProduct.objects.filter(name=dag_id).first()

    def product_allows_agents(self, request, dag_id) -> bool:
        """Gate 7 for a process that builds a data product: the contract must allow agents."""
        if getattr(request, "mcp", None) is None:
            return True
        product = self.product_for(dag_id)
        if product is None:
            return True
        try:
            return agent_access_allowed(product.id) is True
        except Exception:
            logger.exception("agent access check failed for the product of %s; denying", dag_id)
            return False

    def refuse_unconfirmed_destructive(self, request, subject, dag_id):
        """An assistant may not run a tool that needs the portal's confirmation until that confirmation exists.

        The catalogue says ``confirmation: portal`` for a destructive tool, and nothing stages that
        confirmation yet, so Core refuses the call instead of trusting the tool's switch alone.
        """
        context = getattr(request, "mcp", None)
        if context is None:
            return
        tool = catalogue.tool_by_name(context.tool)
        if tool is None or tool["tier"] == "destructive" or tool["confirmation"] == "portal":
            self.deny(
                request,
                subject,
                dag_id,
                "confirmation_required",
                403,
                "CONFIRMATION_REQUIRED",
                "This action needs a confirmation in the portal; an assistant cannot do it yet.",
            )

    def deny(self, request, subject, dag_id, reason, http_status, code, message):
        audit.record(request, audit.DENIED, dag_id, subject, reason=reason)
        raise Refused(http_status, code, message)

    def require_owner(self, request, subject, dag_id):
        """The caller owns the process and, for a product's process, the product allows agents."""
        self.check_dag_id(dag_id)
        if may_access_dag(request, dag_id) is not True:
            self.deny(
                request, subject, dag_id, "not_owner", 403, "FORBIDDEN", "Only the owner of this process may do this."
            )
        if not self.product_allows_agents(request, dag_id):
            self.deny(
                request,
                subject,
                dag_id,
                "agent_access_denied",
                403,
                "AGENT_ACCESS_DENIED",
                "The owner of this data has not allowed agent access.",
            )

    def get_dag(self, dag_id) -> dict:
        response = get_airflow_client().get(f"/dags/{dag_id}")
        if response.status_code == 404:
            raise Refused(404, "NOT_FOUND", "There is no such process.")
        if not response.ok:
            raise Refused(502, "CORE_UNAVAILABLE", "The scheduler could not answer, please retry.", True)
        return response.json()

    def active_runs(self, dag_id) -> list[dict]:
        response = get_airflow_client().get(
            f"/dags/{dag_id}/dagRuns", params={"state": list(ACTIVE_STATES), "limit": 5}
        )
        if not response.ok:
            raise Refused(502, "CORE_UNAVAILABLE", "The scheduler could not answer, please retry.", True)
        return [r for r in response.json().get("dag_runs", []) if r.get("state") in ACTIVE_STATES]

    # -- the retry key ------------------------------------------------------

    def begin_write(self, request, subject, action, dag_id, payload):
        """Returns ``(row, replay_response)``; a replay response is the recorded answer to send."""
        data = request.data if isinstance(request.data, dict) else {}
        extra = set(data) - {"retry_key", *payload.keys()}
        if extra:
            raise Refused(400, "INVALID_REQUEST", f"Unknown field: {sorted(extra)[0]}.")
        key = data.get("retry_key")
        if not isinstance(key, str) or not agent_ledger.RETRY_KEY_PATTERN.fullmatch(key):
            raise Refused(400, "INVALID_REQUEST", "retry_key is required: 8 to 64 letters, digits, . _ -")
        state, row = agent_ledger.begin(subject, key, action, dag_id, agent_ledger.fingerprint(action, dag_id, payload))
        if state == agent_ledger.CONFLICT:
            raise Refused(409, "RETRY_KEY_REUSED", "This retry key was used for a different request.")
        if state == agent_ledger.IN_PROGRESS:
            raise Refused(409, "REQUEST_IN_PROGRESS", "The first request with this retry key is still running.", True)
        if state == agent_ledger.REPLAY:
            return row, Response({**row.response, "replayed": True}, status=row.status_code or 200)
        return row, None  # NEW, or RESUME: a create whose first attempt left its reserved id in ``row.dag_id``

    @staticmethod
    def ensure_created_audit(request, subject, dag_id, pipeline_file):
        """Write ``PROCESS_CREATED`` for a replayed create when the first attempt died before its audit row."""
        if not AuditLog.objects.filter(event_type=audit.CREATED, resource_id=audit.process_uuid(dag_id)).exists():
            audit.record(request, audit.CREATED, dag_id, subject, paused=True, pipeline=pipeline_file)

    @staticmethod
    def finish(row, http_status, body) -> Response:
        agent_ledger.complete(row, http_status, body)
        return Response({**body, "replayed": False}, status=http_status)


# ---------------------------------------------------------------- reads


class AgentDiagnosisView(AgentProcessView):
    keycloak_scopes = {"GET": "process:read"}

    def get(self, request, dag_id):
        subject = self.subject(request)
        self.check_dag_id(dag_id)
        owner = may_access_dag(request, dag_id) is True
        consumer = False
        if not owner:
            product = self.product_for(dag_id)
            consumer = (
                product is not None
                and user_has_dp_permission(request, str(product.id), DataProductScope.CONSUME) is True
            )
        if not (owner or consumer):
            self.deny(request, subject, dag_id, "not_owner", 403, "FORBIDDEN", "You may not see this process.")
        # Consumers, and owners whose product does not allow agents, see states only.
        detail = "full" if owner and self.product_allows_agents(request, dag_id) else "state_only"

        run_id = request.query_params.get("run_id")
        client = get_airflow_client()
        if run_id:
            self.check_run_id(run_id)
            response = client.get(f"/dags/{dag_id}/dagRuns/{run_id}")
            if response.status_code == 404:
                raise Refused(404, "NOT_FOUND", "There is no such run.")
            if not response.ok:
                raise Refused(502, "CORE_UNAVAILABLE", "The scheduler could not answer, please retry.", True)
            run = response.json()
        else:
            response = client.get(
                f"/dags/{dag_id}/dagRuns", params={"order_by": DAG_RUN_ORDER_NEWEST_FIRST, "limit": 1}
            )
            if not response.ok:
                raise Refused(502, "CORE_UNAVAILABLE", "The scheduler could not answer, please retry.", True)
            runs = response.json().get("dag_runs", [])
            if not runs:
                return Response({"dag_id": dag_id, "run": None, "tasks": [], "failed_tasks": [], "detail": detail})
            run = runs[0]
        body = {"dag_id": dag_id, "run": _run_summary(run), "tasks": [], "failed_tasks": [], "detail": detail}
        if detail != "full":
            return Response(body)

        tasks_response = client.get(f"/dags/{dag_id}/dagRuns/{run.get('dag_run_id')}/taskInstances")
        if not tasks_response.ok:
            raise Refused(502, "CORE_UNAVAILABLE", "The scheduler could not answer, please retry.", True)
        instances = [t for t in tasks_response.json().get("task_instances", []) if isinstance(t, dict)]
        body["tasks"] = [
            {
                "task_id": t.get("task_id"),
                "state": t.get("state"),
                "try_number": t.get("try_number"),
                "start_date": t.get("start_date"),
                "end_date": t.get("end_date"),
            }
            for t in instances[:MAX_TASKS]
        ]
        for task in [t for t in instances if t.get("state") in FAILED_TASK_STATES][:MAX_DIAGNOSED_TASKS]:
            excerpt, truncated = None, False
            # The log switch covers the excerpt too: with it off, no log text leaves Core.
            if settings.PROCESS_AGENT_LOGS_ENABLED and validation.is_safe_task_id(task.get("task_id")):
                try:
                    log = client.get_task_log(
                        dag_id, run.get("dag_run_id"), task["task_id"], int(task.get("try_number") or 1)
                    )
                    if log.ok:
                        excerpt, truncated = log_safety.error_excerpt(task_log_text(log))
                except (AirflowError, ValueError):
                    excerpt = None
            body["failed_tasks"].append(
                {
                    "task_id": task.get("task_id"),
                    "state": task.get("state"),
                    "try_number": task.get("try_number"),
                    "excerpt": excerpt,
                    "excerpt_truncated": truncated,
                }
            )
        return Response(body)


class AgentLogsView(AgentProcessView):
    keycloak_scopes = {"GET": "process:read"}

    def get(self, request, dag_id):
        subject = self.subject(request)
        if not settings.PROCESS_AGENT_LOGS_ENABLED:
            raise Refused(
                403, "TOOL_DISABLED", "Reading logs through the assistant is switched off on this deployment."
            )
        run_id, task_id = request.query_params.get("run_id"), request.query_params.get("task_id")
        self.check_run_id(run_id)
        if not validation.is_safe_task_id(task_id):
            raise Refused(400, "INVALID_REQUEST", "The task id is not valid.")
        try:
            lines = int(request.query_params.get("lines", log_safety.LOGS_DEFAULT_LINES))
        except ValueError:
            raise Refused(400, "INVALID_REQUEST", "lines must be a number.") from None
        lines = max(1, min(lines, log_safety.LOGS_MAX_LINES))
        # Ownership only: consumers never read logs (RFC 0016).
        self.require_owner(request, subject, dag_id)
        response = get_airflow_client().get_task_log(dag_id, run_id, task_id)
        if response.status_code == 404:
            raise Refused(404, "NOT_FOUND", "There is no such task log.")
        if not response.ok:
            raise Refused(502, "CORE_UNAVAILABLE", "The scheduler could not answer, please retry.", True)
        text, truncated = log_safety.safe_tail(task_log_text(response), lines, log_safety.LOGS_MAX_BYTES)
        return Response(
            {
                "dag_id": dag_id,
                "run_id": run_id,
                "task_id": task_id,
                "log": text,
                "truncated": truncated,
                "lines": lines,
            }
        )


# ---------------------------------------------------------------- writes


class AgentTriggerRunView(AgentProcessView):
    keycloak_scopes = {"POST": "process:run"}

    def post(self, request, dag_id):
        subject = self.subject(request)
        self.require_owner(request, subject, dag_id)
        row, replay = self.begin_write(request, subject, "trigger_run", dag_id, {})
        if replay is not None:
            return replay
        try:
            return self._trigger(request, subject, dag_id, row)
        except BaseException:
            agent_ledger.abandon(row)
            raise

    def _trigger(self, request, subject, dag_id, row):
        from .views import _dag_not_yet_started

        limit = agent_ledger.trigger_limit(subject, dag_id, row)
        if limit is not None:
            kind, wait = limit
            raise Refused(
                429,
                "RATE_LIMITED",
                f"Too many runs of this process ({kind.replace('_', ' ')}); retry in {wait} seconds.",
                True,
            )
        not_yet, message = _dag_not_yet_started(dag_id)
        if not_yet is None:
            raise Refused(502, "CORE_UNAVAILABLE", "The scheduler could not answer, please retry.", True)
        if not_yet:
            raise Refused(400, "INVALID_REQUEST", message)
        active = self.active_runs(dag_id)
        if active:
            raise Refused(
                409, "RUN_ALREADY_ACTIVE", f"A run is already {active[0].get('state')}: {active[0].get('dag_run_id')}."
            )
        # Core derives the run id from the retry key, so a repeat can never start a second run.
        digest = hashlib.sha256(f"{subject}|{dag_id}|{row.key}".encode()).hexdigest()[:32]
        run_id = f"mcp__{digest}"
        client = get_airflow_client()
        existing = client.get(f"/dags/{dag_id}/dagRuns/{run_id}")
        if existing.ok:
            run = existing.json()
        else:
            created = client.post(f"/dags/{dag_id}/dagRuns", json={"dag_run_id": run_id, "logical_date": None})
            if created.status_code == 409:
                existing = client.get(f"/dags/{dag_id}/dagRuns/{run_id}")
                if not existing.ok:
                    raise Refused(409, "RUN_ALREADY_ACTIVE", "A run could not be started because one is being created.")
                run = existing.json()
            elif not created.ok:
                raise Refused(502, "UPSTREAM_ERROR", "The scheduler refused to start the run.")
            else:
                run = created.json()
        body = {"dag_id": dag_id, "dag_run_id": run.get("dag_run_id", run_id), "state": run.get("state", "queued")}
        audit.record(request, audit.RUN_TRIGGERED, dag_id, subject, dag_run_id=body["dag_run_id"], state=body["state"])
        return self.finish(row, status.HTTP_201_CREATED, body)


class _PauseBase(AgentProcessView):
    keycloak_scopes = {"POST": "process:run"}
    pause = True

    def post(self, request, dag_id):
        subject = self.subject(request)
        self.require_owner(request, subject, dag_id)
        action = "pause" if self.pause else "unpause"
        row, replay = self.begin_write(request, subject, action, dag_id, {})
        if replay is not None:
            return replay
        try:
            if not self.pause:
                reservation = ProcessIdReservation.objects.filter(dag_id=dag_id).first()
                # An id of Core's own shape is an agent-created process: its first unpause is human-only.
                if (agent_ids.is_generated_id(dag_id) or reservation is not None) and (
                    reservation is None or reservation.human_activated_at is None
                ):
                    self.deny(
                        request,
                        subject,
                        dag_id,
                        "human_activation_required",
                        403,
                        "HUMAN_ACTIVATION_REQUIRED",
                        "A person must switch this process on first, in the portal.",
                    )
            self.get_dag(dag_id)
            response = get_airflow_client().patch(f"/dags/{dag_id}", json={"is_paused": self.pause})
            if not response.ok:
                raise Refused(502, "UPSTREAM_ERROR", "The scheduler refused the change.")
            body = {"dag_id": dag_id, "paused": self.pause}
            audit.record(request, audit.PAUSED if self.pause else audit.UNPAUSED, dag_id, subject)
            return self.finish(row, 200, body)
        except BaseException:
            agent_ledger.abandon(row)
            raise


class AgentPauseView(_PauseBase):
    pause = True


class AgentUnpauseView(_PauseBase):
    pause = False


class AgentCancelRunView(AgentProcessView):
    keycloak_scopes = {"POST": "process:run"}

    def post(self, request, dag_id, dag_run_id):
        subject = self.subject(request)
        self.check_dag_id(dag_id)
        self.refuse_unconfirmed_destructive(request, subject, dag_id)
        self.require_owner(request, subject, dag_id)
        self.check_run_id(dag_run_id)
        row, replay = self.begin_write(request, subject, "cancel_run", dag_id, {"dag_run_id": dag_run_id})
        if replay is not None:
            return replay
        try:
            client = get_airflow_client()
            current = client.get(f"/dags/{dag_id}/dagRuns/{dag_run_id}")
            if current.status_code == 404:
                raise Refused(404, "NOT_FOUND", "There is no such run.")
            if not current.ok:
                raise Refused(502, "CORE_UNAVAILABLE", "The scheduler could not answer, please retry.", True)
            state = current.json().get("state")
            if state not in ACTIVE_STATES:
                raise Refused(
                    409, "RUN_NOT_CANCELLABLE", f"Only a queued or running run can be cancelled; this one is {state}."
                )
            response = client.patch(f"/dags/{dag_id}/dagRuns/{dag_run_id}", json={"state": "failed"})
            if not response.ok:
                raise Refused(502, "UPSTREAM_ERROR", "The scheduler refused to cancel the run.")
            body = {"dag_id": dag_id, "dag_run_id": dag_run_id, "state": "failed", "was": state}
            audit.record(request, audit.RUN_CANCELLED, dag_id, subject, dag_run_id=dag_run_id, was=state)
            return self.finish(row, 200, body)
        except BaseException:
            agent_ledger.abandon(row)
            raise


class AgentCreateProcessView(AgentProcessView):
    """Create a process chain, paused. The assistant never picks its id or its table name."""

    keycloak_scopes = {"POST": "process:add"}

    def post(self, request):
        subject = self.subject(request)
        data = request.data if isinstance(request.data, dict) else {}
        # An id (or the table it would become) is Core's to choose: a request carrying one is refused, not ignored.
        extra = set(data) - CREATE_FIELDS
        if extra & {"id", "dag_id", "table_name", "tableName"}:
            raise Refused(
                400, "ID_NOT_ALLOWED", "Core chooses the process id and its table; the request must not carry one."
            )
        if extra:
            raise Refused(400, "INVALID_REQUEST", f"Unknown field: {sorted(extra)[0]}.")
        try:
            name = validation.validate_name(data.get("name"))
            pipeline_name = validation.validate_pipeline_name(data.get("pipeline"))
            description = validation.validate_description(data.get("description"))
            schedule = validation.validate_schedule_interval(data.get("schedule_interval"))
            start = validation.validate_start_date(data.get("date") or datetime.now(timezone.utc).date().isoformat())
        except validation.ProcessValidationError as exc:
            raise Refused(400, "INVALID_REQUEST", str(exc)) from None
        stem = pipeline_name[:-4] if pipeline_name.lower().endswith(".hpl") else pipeline_name
        pipeline_file = f"{stem}.hpl"
        # Only a pipeline the caller owns. (The deny-list check of RFC 0016 phase 4 is a separate story.)
        if not Pipeline.objects.filter(owner_id=subject, name__in=[stem, pipeline_file]).exists():
            audit.record(request, audit.DENIED, "none", subject, reason="pipeline_not_owned")
            raise Refused(403, "FORBIDDEN", "You can only schedule a pipeline you own.")

        payload = {
            "name": name,
            "pipeline": stem,
            "description": description,
            "schedule_interval": schedule,
            "date": data.get("date"),
        }
        row, replay = self.begin_write(request, subject, "create_process", "", payload)
        if replay is not None:
            self.ensure_created_audit(request, subject, replay.data["dag_id"], replay.data["pipeline"])
            return replay
        # A retry after an unknown outcome keeps the id of the first attempt, so it can never make a second process.
        dag_id = row.dag_id or None
        resumed = dag_id is not None
        created = False
        unknown = False
        try:
            if not resumed:
                try:
                    dag_id = agent_ids.reserve(subject)
                except agent_ids.IdUnavailable:
                    raise Refused(
                        503, "ID_UNAVAILABLE", "No process id could be reserved right now, please retry.", True
                    ) from None
                agent_ledger.attach_id(row, dag_id)
            owner = get_keycloak_admin().get_user(subject)
            owner_name = owner.get("username")
            if not owner_name:
                raise Refused(404, "NOT_FOUND", "The owner could not be resolved.")
            conf = {
                "owner": owner_name,
                "owner_email": owner.get("email"),
                "description": description,
                "user_id": subject,
                "dag_id": dag_id,
                "display_name": name,
                "start_date": start.date().isoformat(),
                "schedule": schedule,
                "pipeline_file": pipeline_file,
                # Created paused by the scheduler itself, so no run can start before a person switches it on.
                "paused_on_creation": True,
            }
            try:
                response = get_airflow_client().factory_create(conf)
            except BaseException:
                # The scheduler may have created it before the call failed: keep the id with the key.
                unknown = True
                agent_ledger.keep_for_retry(row)
                raise
            # Only "already exists" proves the first attempt landed: the factory also answers 409 when a leftover
            # DAG file shadows the id, and then nothing was stored.
            if not (response.ok or (resumed and _factory_says_exists(response))):
                agent_ids.mark(dag_id, ProcessIdReservation.FAILED)
                logger.error("Airflow factory failed for an assistant process: %s", response.status_code)
                raise Refused(502, "UPSTREAM_ERROR", "The scheduler refused to create the process.")
            agent_ids.mark(dag_id, ProcessIdReservation.CREATED)
            body = {"dag_id": dag_id, "name": name, "paused": True, "pipeline": pipeline_file, "schedule": schedule}
            # The process exists now. Keep the answer under the retry key before anything else can fail
            # (the audit row included), so a retry replays it instead of creating a second process.
            agent_ledger.complete(row, status.HTTP_201_CREATED, body)
            created = True
            try:  # belt and braces: the DAG may not be parsed yet, then paused_on_creation applies.
                get_airflow_client().patch(f"/dags/{dag_id}", json={"is_paused": True})
            except AirflowError:
                pass
            audit.record(request, audit.CREATED, dag_id, subject, paused=True, pipeline=pipeline_file)
            return self.finish(row, status.HTTP_201_CREATED, body)
        except BaseException:
            if not created and not unknown:
                if resumed:  # the first attempt may have created it: the id stays with the key
                    agent_ledger.keep_for_retry(row)
                else:
                    agent_ledger.abandon(row)
            raise

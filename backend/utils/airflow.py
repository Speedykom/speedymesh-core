"""
Shared HTTP client for the platform's Airflow instances.
"""

from __future__ import annotations

import logging
import os
import threading
import time
from typing import Any, Mapping

import requests

log = logging.getLogger(__name__)

DEFAULT_TIMEOUT = 30

# Refresh a little before the token actually expires so an in-flight request
# does not race the boundary.
_TOKEN_EXPIRY_SKEW_SECONDS = 60
# Airflow's default access-token lifetime is 24h; only used if the response
# carries no usable expiry information.
_TOKEN_FALLBACK_TTL_SECONDS = 3600


class AirflowError(RuntimeError):
    """Raised when the client cannot reach Airflow or cannot authenticate."""


class AirflowClient:
    """Minimal REST client for one Airflow instance.

    Args:
        api_base: full API root, e.g. ``http://airflow-api-server:8080/api/v2``.
        username / password: credentials for the local Airflow admin account.
        auth_mode: ``"jwt"`` (Airflow 3) or ``"basic"`` (Airflow 2). Inferred
            from ``api_base`` when omitted.
        factory_token: shared secret for the custom ``/factory`` endpoint, which
            additionally verifies ``username``/``password`` as an Airflow
            Admin/Op login before accepting a write.
    """

    def __init__(
        self,
        api_base: str | None,
        username: str | None,
        password: str | None,
        *,
        auth_mode: str | None = None,
        factory_token: str | None = None,
        timeout: int = DEFAULT_TIMEOUT,
    ) -> None:
        self.api_base = (api_base or "").rstrip("/")
        self.username = username
        self.password = password
        self.factory_token = factory_token
        self.timeout = timeout
        self.auth_mode = auth_mode or self._infer_auth_mode(self.api_base)

        self._token: str | None = None
        self._token_expires_at: float = 0.0
        self._token_lock = threading.Lock()

    # ------------------------------------------------------------------ config

    @staticmethod
    def _infer_auth_mode(api_base: str) -> str:
        """Airflow 2 (`/api/v1`) used Basic Auth; Airflow 3 (`/api/v2`) uses JWT."""
        return "basic" if api_base.endswith("/api/v1") else "jwt"

    @property
    def is_configured(self) -> bool:
        return bool(self.api_base) and self.api_base.startswith(("http://", "https://"))

    @property
    def root_url(self) -> str:
        """The instance root, with any `/api/vN` suffix stripped.

        `/auth/token` and the custom `/factory` plugin both live outside the
        versioned API namespace.
        """
        root = self.api_base
        for suffix in ("/api/v2", "/api/v1"):
            if root.endswith(suffix):
                return root[: -len(suffix)]
        return root

    # -------------------------------------------------------------------- auth

    def _fetch_token(self) -> tuple[str, float]:
        """Exchange username/password for a bearer token at `/auth/token`."""
        url = f"{self.root_url}/auth/token"
        try:
            response = requests.post(
                url,
                json={"username": self.username, "password": self.password},
                timeout=self.timeout,
            )
        except requests.RequestException as exc:
            raise AirflowError(f"could not reach Airflow token endpoint {url}: {exc}") from exc

        if not response.ok:
            raise AirflowError(f"Airflow token request failed ({response.status_code}): {response.text[:200]}")

        try:
            payload = response.json()
        except ValueError as exc:
            raise AirflowError("Airflow token endpoint returned a non-JSON body") from exc

        token = payload.get("access_token")
        if not token:
            raise AirflowError("Airflow token endpoint returned no access_token")

        expires_in = payload.get("expires_in")
        try:
            ttl = float(expires_in) if expires_in else _TOKEN_FALLBACK_TTL_SECONDS
        except (TypeError, ValueError):
            ttl = _TOKEN_FALLBACK_TTL_SECONDS

        return token, time.time() + max(ttl - _TOKEN_EXPIRY_SKEW_SECONDS, 30)

    def _bearer_token(self, force_refresh: bool = False) -> str:
        with self._token_lock:
            if force_refresh or not self._token or time.time() >= self._token_expires_at:
                self._token, self._token_expires_at = self._fetch_token()
            return self._token

    def _auth_kwargs(self, force_refresh: bool = False) -> dict[str, Any]:
        if self.auth_mode == "basic":
            return {"auth": (self.username, self.password)}
        return {"headers": {"Authorization": f"Bearer {self._bearer_token(force_refresh)}"}}

    # ---------------------------------------------------------------- requests

    def request(
        self,
        method: str,
        path: str,
        *,
        params: Mapping[str, Any] | None = None,
        json: Any = None,
        headers: Mapping[str, str] | None = None,
        base: str | None = None,
        auth: tuple[str | None, str | None] | None = None,
        timeout: int | None = None,
    ) -> requests.Response:
        """Perform one authenticated request.

        `path` is relative to the API base (`/dags/...`) unless `base` overrides
        it, which is how the un-versioned `/factory` endpoint is reached.

        `auth` overrides the instance's own auth for this call (the factory
        needs HTTP Basic alongside its token), and `timeout` overrides the
        client default for callers that must fail fast (batch status polls).
        """
        if not self.is_configured:
            raise AirflowError("Airflow API base URL is not configured with a valid http(s) URL")

        url = f"{(base or self.api_base).rstrip('/')}{path}"
        if auth is not None:
            auth_kwargs: dict[str, Any] = {"auth": auth}
        else:
            auth_kwargs = self._auth_kwargs()
        request_headers = {**auth_kwargs.pop("headers", {}), **(headers or {})}
        request_timeout = timeout if timeout is not None else self.timeout

        try:
            response = requests.request(
                method,
                url,
                params=params,
                json=json,
                headers=request_headers or None,
                timeout=request_timeout,
                **auth_kwargs,
            )
        except requests.RequestException as exc:
            raise AirflowError(f"{method} {url} failed: {exc}") from exc

        # A cached JWT can be invalidated server-side (api-server restart rotates
        # nothing by default, but a config change or clock skew can). Refresh
        # once and retry rather than surfacing a spurious 401 to the caller.
        # An explicit `auth` override is not a JWT and must not be retried.
        if response.status_code == 401 and self.auth_mode == "jwt" and auth is None:
            log.info("Airflow returned 401; refreshing bearer token and retrying once")
            retry_kwargs = self._auth_kwargs(force_refresh=True)
            retry_headers = {**retry_kwargs.pop("headers", {}), **(headers or {})}
            try:
                response = requests.request(
                    method,
                    url,
                    params=params,
                    json=json,
                    headers=retry_headers or None,
                    timeout=request_timeout,
                    **retry_kwargs,
                )
            except requests.RequestException as exc:
                raise AirflowError(f"{method} {url} failed on auth retry: {exc}") from exc

        return response

    def get(self, path: str, **kwargs: Any) -> requests.Response:
        return self.request("GET", path, **kwargs)

    def post(self, path: str, **kwargs: Any) -> requests.Response:
        return self.request("POST", path, **kwargs)

    def patch(self, path: str, **kwargs: Any) -> requests.Response:
        return self.request("PATCH", path, **kwargs)

    def delete(self, path: str, **kwargs: Any) -> requests.Response:
        return self.request("DELETE", path, **kwargs)

    # -------------------------------------------------------------- task logs

    def get_task_log(self, dag_id: str, dag_run_id: str, task_id: str, try_number: int = 1) -> requests.Response:
        """Fetch a task's log.

        Deliberately sends no `Accept` header. Airflow 2 served this endpoint as
        plain text, so the obvious port was to ask for `text/plain` — but the
        Airflow 3 endpoint only advertises `application/json`,
        `application/x-ndjson` and `*/*`, and answers `text/plain` with **406 Not
        Acceptable**. Letting the default apply returns JSON on both generations,
        which `task_log_text()` flattens.
        """
        return self.get(f"/dags/{dag_id}/dagRuns/{dag_run_id}/taskInstances/{task_id}/logs/{try_number}")

    # --------------------------------------------------------------- /factory

    def _factory_headers(self) -> dict[str, str]:
        if not self.factory_token:
            raise AirflowError("AIRFLOW_FACTORY_TOKEN is not configured; refusing to call /factory")
        return {"X-Factory-Token": self.factory_token}

    def _factory_basic_auth(self) -> tuple[str, str]:
        """HTTP Basic credentials the factory checks against Airflow's own users.

        The token alone must not be enough to write executable configuration,
        so the backend presents the same Airflow admin login it uses for the
        REST API and the endpoint requires it to belong to an Admin/Op user.
        """
        if not self.username or not self.password:
            raise AirflowError("Airflow credentials are not configured; refusing to call /factory")
        return (self.username, self.password)

    def factory_create(self, dag_conf: Mapping[str, Any]) -> requests.Response:
        """Store a new pipeline config."""
        return self.request(
            "POST",
            "/factory/",
            base=self.root_url,
            json={"dag_conf": dict(dag_conf)},
            headers=self._factory_headers(),
            auth=self._factory_basic_auth(),
        )

    def factory_update_pipeline(self, dag_id: str, pipeline_file: str) -> requests.Response:
        """Point an existing config at a different Hop pipeline."""
        return self.request(
            "PATCH",
            f"/factory/{dag_id}",
            base=self.root_url,
            json={"pipeline_file": pipeline_file},
            headers=self._factory_headers(),
            auth=self._factory_basic_auth(),
        )

    def factory_delete(self, dag_id: str) -> requests.Response:
        """Remove a pipeline config. Succeeds when it is already absent."""
        return self.request(
            "DELETE",
            f"/factory/{dag_id}",
            base=self.root_url,
            headers=self._factory_headers(),
            auth=self._factory_basic_auth(),
        )


# ---------------------------------------------------------------------------
# Module-level singletons.
#
# Read lazily so the modules importing this can be loaded without the
# environment being fully populated (migrations and `manage.py` helpers),
# and so a cached bearer token is shared process-wide instead of being
# re-minted per request.
# ---------------------------------------------------------------------------

_clients: dict[str, AirflowClient] = {}
_clients_lock = threading.Lock()


def get_airflow_client() -> AirflowClient:
    """Client for the main Airflow instance (pipelines, process chains, data products)."""
    return _get_or_create(
        "main",
        api_base=os.getenv("AIRFLOW_API"),
        username=os.getenv("AIRFLOW_USER"),
        password=os.getenv("AIRFLOW_PASSWORD"),
        factory_token=os.getenv("AIRFLOW_FACTORY_TOKEN"),
    )


def get_backup_airflow_client() -> AirflowClient:
    """Client for the separate backup/restore Airflow instance."""
    return _get_or_create(
        "backup",
        api_base=os.getenv("AIRFLOW_BACKUP_API"),
        username=os.getenv("AIRFLOW_BACKUP_USER"),
        password=os.getenv("AIRFLOW_BACKUP_PASSWORD"),
        factory_token=None,
    )


def _get_or_create(key: str, **kwargs: Any) -> AirflowClient:
    with _clients_lock:
        client = _clients.get(key)
        # Rebuild when the environment changed underneath us (test overrides).
        if client is None or client.api_base != (kwargs.get("api_base") or "").rstrip("/"):
            client = AirflowClient(
                kwargs["api_base"],
                kwargs["username"],
                kwargs["password"],
                factory_token=kwargs.get("factory_token"),
            )
            _clients[key] = client
        return client


# ---------------------------------------------------------------------------
# Airflow 3 field-name helpers
#
# `execution_date` is gone from DAG-run payloads. `logical_date` replaces it but
# is nullable — manually triggered runs (which is how every SpeedyMesh run is
# created) have no logical date at all — so `run_after` is the only field that
# is always populated and always orders runs newest-first correctly.
# ---------------------------------------------------------------------------

DAG_RUN_ORDER_NEWEST_FIRST = "-run_after"


def dag_run_sort_key(dag_run: Mapping[str, Any]) -> str:
    """Sort key for ordering DAG runs newest-first, tolerant of null dates.

    Works against both API generations, so the same helper serves the main
    (Airflow 3) and backup (Airflow 2) instances: `run_after` only exists on v2,
    `execution_date` only on v1, and `logical_date` can be null on either.
    """
    return (
        dag_run.get("run_after")
        or dag_run.get("logical_date")
        or dag_run.get("execution_date")
        or dag_run.get("start_date")
        or ""
    )


# Airflow 3 expands schedule presets in `timetable_summary` (only `@once`
# survives), so a DAG created with "@daily" reads back as "0 0 * * *". Map the
# expansions back so the UI can keep showing its translated preset labels.
_CRON_PRESETS = {
    "0 * * * *": "@hourly",
    "0 0 * * *": "@daily",
    "0 0 * * 0": "@weekly",
    "0 0 1 * *": "@monthly",
    "0 0 1 1 *": "@yearly",
}


def dag_schedule_summary(dag: Mapping[str, Any]) -> str | None:
    """Flatten Airflow's schedule representation into a plain string.

    The two API generations disagree on both the field name and its type:

        Airflow 2 (v1):  "schedule_interval": {"__type": "CronExpression",
                                               "value": "@once"}
        Airflow 3 (v2):  "timetable_summary": "@once"

    The frontend used to reach into `.value` itself in four different places,
    each with its own fallback, which is why bumping Airflow broke the process
    and data-product cards. Normalising here means the API contract carries one
    plain string and the UI never sees Airflow's shape at all.
    """
    if "timetable_summary" in dag:
        summary = dag.get("timetable_summary")
        return _CRON_PRESETS.get(summary, summary)

    raw = dag.get("schedule_interval")
    if isinstance(raw, Mapping):
        return raw.get("value")
    return raw


def dag_next_run(dag: Mapping[str, Any]) -> str | None:
    """The next scheduled run time, across both API generations.

    v1 exposed `next_dagrun`; v2 splits it into `next_dagrun_logical_date` and
    `next_dagrun_run_after`. `run_after` is the one that answers "when will this
    actually fire", which is what the UI labels it as.
    """
    return dag.get("next_dagrun_run_after") or dag.get("next_dagrun_logical_date") or dag.get("next_dagrun")


# Airflow reports a task's own class name as `operator_name`, never its bases,
# so a subclass of the Hop operator (the pipeline factory's
# `_LineageRefreshingHopOperator`) cannot be recognised by name. The plugin's
# `HopPipelineOperator` therefore sets this `ui_color`, which every subclass
# inherits and the tasks endpoint reports. Keep the two in step
# (airflow/plugins/airflow_hop/operators.py).
HOP_PIPELINE_OPERATOR_NAME = "HopPipelineOperator"
HOP_PIPELINE_UI_COLOR = "#e6d3f5"


def is_hop_pipeline_task(task: Mapping[str, Any]) -> bool:
    """Whether an Airflow task from `/dags/{dag_id}/tasks` runs a Hop pipeline.

    True for `HopPipelineOperator` and for any subclass of it.
    """
    return task.get("operator_name") == HOP_PIPELINE_OPERATOR_NAME or task.get("ui_color") == HOP_PIPELINE_UI_COLOR


def task_log_text(response: requests.Response) -> str:
    """Flatten a task-log response into the plain text the frontend expects.

    Airflow 2's `/logs/{try_number}` returned a plain-text body, so callers could
    use `response.text` directly. Airflow 3 returns structured JSON by default
    (`{"content": [...]}`) and only honours plain text when the request asked for
    it — and even then a JSON error body can come back. Handle all shapes so the
    UI's log viewer keeps receiving a string either way.
    """
    content_type = (response.headers.get("Content-Type") or "").lower()
    if "application/json" not in content_type:
        return response.text

    try:
        payload = response.json()
    except ValueError:
        return response.text

    if isinstance(payload, str):
        return payload
    if not isinstance(payload, dict):
        return str(payload)

    content = payload.get("content")
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        lines = []
        for entry in content:
            if isinstance(entry, str):
                lines.append(entry)
            elif isinstance(entry, dict):
                # Structured log chunks carry the human-readable line under
                # "event"; fall back to the raw mapping so nothing is lost.
                lines.append(str(entry.get("event", entry)))
                # A failed task logs only "Task failed with exception" as its
                # event; the exception itself sits in error_detail.
                for error in entry.get("error_detail") or ():
                    if isinstance(error, Mapping) and error.get("exc_type"):
                        lines.append(f"{error['exc_type']}: {error.get('exc_value', '')}")
            else:
                lines.append(str(entry))
        return "\n".join(lines)

    return response.text

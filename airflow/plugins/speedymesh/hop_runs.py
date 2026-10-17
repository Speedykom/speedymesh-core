"""Run a pipeline on the shared Hop server, and how runs share it.

Every pipeline DAG runs its Hop step on the one ``hop-server`` JVM. Too many
at once fill its heap and most of them fail, so the Hop task runs in the
``HOP_POOL`` pool (initialized for this service) and
has an execution timeout.

The run loop is the airflow-hop plugin's ``HopPipelineOperator.execute``, kept
here so the operator knows the run's Hop id and can stop it when Airflow
kills the task (timeout or manual fail). It takes the plugin's connection and
has no Airflow import, so it is tested without Airflow installed.
"""

import logging
import os
import time
from datetime import timedelta

logger = logging.getLogger(__name__)

HOP_POOL = "hop_server"
TIMEOUT_ENV = "AIRFLOW_HOP_TASK_TIMEOUT_MINUTES"
DEFAULT_TIMEOUT_MINUTES = 360
POLL_SECONDS = 5

FINISHED_STATUSES = ("Finished",)
ERROR_STATUSES = ("Stopped", "Finished (with errors)", "Stopped (with errors)")
END_STATUSES = FINISHED_STATUSES + ERROR_STATUSES


class HopRunError(RuntimeError):
    pass


def hop_task_timeout(environ=None):
    """The Hop task's execution timeout; a bad value falls back to the default."""
    raw = (os.environ if environ is None else environ).get(TIMEOUT_ENV, "").strip()
    if not raw:
        return timedelta(minutes=DEFAULT_TIMEOUT_MINUTES)
    try:
        minutes = int(raw)
    except ValueError:
        minutes = 0
    if minutes <= 0:
        logger.error("%s=%r is not a positive number of minutes; using %d.", TIMEOUT_ENV, raw, DEFAULT_TIMEOUT_MINUTES)
        minutes = DEFAULT_TIMEOUT_MINUTES
    return timedelta(minutes=minutes)


def run_pipeline(conn, pipeline, pipe_config, params, on_registered, log_output, log=logger, sleep=time.sleep):
    """Register, start and poll one pipeline run until Hop reports an end status."""
    registered = conn.register_pipeline(pipeline, pipe_config, params)["webresult"]
    pipe_id = registered["id"]
    on_registered(pipe_id)
    log.info("%s: %s", pipeline, registered["message"])

    result = conn.prepare_pipeline_exec(pipeline, pipe_id)["webresult"]["result"]
    log.info("%s: Prepared %s", pipeline, result)
    result = conn.start_pipeline_execution(pipeline, pipe_id)["webresult"]["result"]
    log.info("%s: Started %s", pipeline, result)

    while True:
        status = conn.pipeline_status(pipeline, pipe_id)["pipeline-status"]
        status_desc = status["status_desc"]
        log.info("%s: %s, with id %s", status_desc, pipeline, pipe_id)
        log_output(status["logging_string"])
        if status_desc in END_STATUSES:
            break
        sleep(POLL_SECONDS)

    if status.get("error_desc"):
        log.error("%s: %s, with id %s", status["error_desc"], pipeline, pipe_id)
    if status_desc in ERROR_STATUSES:
        raise HopRunError(status_desc)
    return status_desc


def stop_pipeline(conn, pipeline, pipe_id, log=logger):
    """Ask Hop to stop a run whose task Airflow killed; never raises."""
    try:
        conn.stop_pipeline_execution(pipeline, pipe_id)
        log.info("Stopped %s on the Hop server, with id %s", pipeline, pipe_id)
    except Exception:
        log.exception("Could not stop %s on the Hop server, with id %s", pipeline, pipe_id)

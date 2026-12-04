"""Builds one DAG per stored pipeline config.

Configs are read as data from the config store; no DAG source is generated.
This is the only DAG file in the folder and it is reviewed and version
controlled.
"""

import logging
import os
from datetime import datetime, timedelta

from airflow.exceptions import AirflowException
from airflow.providers.standard.operators.python import PythonOperator
from airflow.sdk import DAG
from airflow_hop.hooks import HopHook
from airflow_hop.operators import HopPipelineOperator
from datahub_airflow_plugin.entities import Urn

import dag_paths
from dag_factory import schema, store
from speedymesh import connections, hop_runs
from speedymesh.clickhouse_ingest import ClickHouseIngestOperator
from speedymesh.hop_lineage import hop_task_lineage
from speedymesh.pipeline_download import download_pipeline, pipeline_project_path, pipeline_target_path
from speedymesh.superset_link import SupersetLinkOperator

logger = logging.getLogger(__name__)


def _as_lineage_entities(urns):
    """Wrap dataset URN strings as the entities Airflow's lineage machinery and
    the DataHub Airflow plugin actually understand.

    ``hop_task_lineage`` returns plain URN strings. Airflow's own
    ``prepare_lineage`` (run as part of ``pre_execute``, see
    ``airflow.lineage``) treats any plain ``str`` found in ``inlets`` as an
    upstream task_id to resolve, not a literal lineage entity, and silently
    drops it; separately, the DataHub plugin's own extraction
    (``extract_urns_from_iolets``) only recognizes ``datahub_airflow_plugin.
    entities.Urn``/``Dataset`` instances, not bare strings, and otherwise
    drops them too. Either way, a plain string here never reaches DataHub.
    """
    return [Urn(urn) for urn in urns]


class _LineageRefreshingHopOperator(HopPipelineOperator):
    """A HopPipelineOperator that recomputes its lineage right before it runs.

    ``build_dag`` (below) also computes ``inlets``/``outlets`` once, at
    DAG-construction time, by reading the ``.hpl`` file at
    ``pipeline_target_path(...)``. That file is only fetched onto disk by the
    upstream ``pipeline_minio`` task (``download_pipeline``), which runs
    later, at task-execution time. On the very first parse of a brand-new
    pipeline -- before ``pipeline_minio`` has ever run for it -- the file
    does not exist yet, so the construction-time inlets/outlets are computed
    against nothing and that first run's lineage is silently lost.

    ``pre_execute`` runs in the same process as ``execute``, immediately
    before it, and only after ``pipeline_minio`` has already succeeded (it is
    upstream of this task in the DAG). Recomputing lineage here -- instead of
    only at DAG-construction time -- always sees the real file, even on a
    pipeline's very first run. Airflow's own lineage machinery reads
    ``self.inlets``/``self.outlets`` off this same operator instance when
    ``pre_execute``/``post_execute`` run (see ``airflow.lineage.prepare_lineage``
    and ``apply_lineage``), so refreshing them here is enough to fix what the
    DataHub lineage backend reports for the run -- no XCom or template
    plumbing required.
    """

    def __init__(self, *args, lineage_args, **kwargs):
        super().__init__(*args, **kwargs)
        self._lineage_args = lineage_args
        self._hop_run = None

    def pre_execute(self, context):
        inlets, outlets = hop_task_lineage(*self._lineage_args)
        self.inlets = _as_lineage_entities(inlets)
        self.outlets = _as_lineage_entities(outlets)
        super().pre_execute(context)

    def execute(self, context):
        """Run with the saved connections the pipeline reads through (speedymesh/connections.py).

        Their secrets are added to this run's Hop variables only here, never to
        ``hop_params`` at construction: that field is templated, and Airflow
        keeps rendered templates for anyone who can open the task in the UI.
        """
        pipeline_path, user_id = self._lineage_args[0], self._lineage_args[1]
        bundle = connections.resolve(pipeline_path, user_id)
        if bundle is None:
            return self._run_on_hop_server()
        own_params = self.task_params
        self.task_params = {**(own_params or {}), **bundle["variables"]}
        try:
            return self._run_on_hop_server()
        finally:
            self.task_params = own_params

    def _run_on_hop_server(self):
        conn = HopHook(self.project_name, self.environment, self.hop_conn_id, self.log_level).get_conn()

        def remember(pipe_id):
            self._hop_run = (conn, pipe_id)

        try:
            return hop_runs.run_pipeline(
                conn, self.pipeline, self.pipe_config, self.task_params, remember, self._log_logging_string, log=self.log
            )
        except hop_runs.HopRunError as exc:
            raise AirflowException(str(exc)) from exc

    def on_kill(self):
        """Stop the Hop run too, so a timed-out task does not keep loading Hop."""
        if self._hop_run is not None:
            conn, pipe_id = self._hop_run
            hop_runs.stop_pipeline(conn, self.pipeline, pipe_id, log=self.log)


def build_dag(config: dict) -> DAG:
    """Return the DAG described by a validated config."""
    start_date = datetime.fromisoformat(config["start_date"])

    default_args = {
        "owner": config["owner"],
        "depends_on_past": False,
        "email_on_failure": False,
        "email_on_retry": False,
        "retries": 1,
        "retry_delay": timedelta(minutes=5),
    }

    with DAG(
        dag_id=config["dag_id"],
        dag_display_name=config["display_name"],
        description=config["description"],
        default_args=default_args,
        start_date=start_date,
        schedule=config["schedule"],
        catchup=False,
        # A slow run is not overlapped by the next one of the same pipeline.
        max_active_runs=1,
        # An assistant-created process starts paused (SPEED-1996); every other one starts as before.
        is_paused_upon_creation=config.get("paused_on_creation") is True,
    ) as dag:
        pipeline_minio = PythonOperator(
            task_id="pipeline_minio",
            python_callable=download_pipeline,
            op_kwargs={
                "user_id": config["user_id"],
                "pipeline_file": config["pipeline_file"],
            },
        )

        # What the pipeline reads and writes, taken from the .hpl itself, so the
        # DataHub Airflow plugin publishes real lineage for this task instead of
        # a dataJob with no ends. Computed here for the DAG's static picture; a
        # pipeline's very first run also refreshes it in
        # _LineageRefreshingHopOperator.pre_execute, once pipeline_minio has
        # actually fetched the file (see that class's docstring).
        hop_lineage_args = (
            pipeline_target_path(config["user_id"], config["pipeline_file"]),
            config["user_id"],
            config["display_name"],
            config["dag_id"],
        )
        hop_inlets, hop_outlets = hop_task_lineage(*hop_lineage_args)

        # task_id is the pipeline file name: the backend reads it back to show
        # which pipeline a process chain runs and DataHub names the dataJob
        # after it.
        hop = _LineageRefreshingHopOperator(
            task_id=config["pipeline_file"],
            task_display_name=config["pipeline_file"],
            pipeline=pipeline_project_path(config["user_id"], config["pipeline_file"]),
            pipe_config="remote hop server",
            project_name="default",
            log_level="Basic",
            inlets=_as_lineage_entities(hop_inlets),
            outlets=_as_lineage_entities(hop_outlets),
            lineage_args=hop_lineage_args,
            # Bursts queue for the shared Hop server instead of filling its heap.
            pool=hop_runs.HOP_POOL,
            execution_timeout=hop_runs.hop_task_timeout(),
            hop_params={
                "user_id": config["user_id"],
                "dag_id": config["dag_id"],
                "dag_display_name": config["display_name"],
            },
        )

        clickhouse = ClickHouseIngestOperator(
            table_name=config["table_name"],
            user_id=config["user_id"],
            dag_id=config["dag_id"],
            display_name=config["display_name"],
        )

        # A Superset dataset is named after the physical table it reads, so it
        # follows table_name and not the display name.
        superset = SupersetLinkOperator(
            owner=config["owner"],
            owner_email=config.get("owner_email"),
            dataset_name=config["table_name"],
        )

        pipeline_minio >> hop >> clickhouse >> superset

    return dag


def report_generated_dag_files(dag_root: str = None) -> int:
    """Log the leftover generated DAG files that still define DAGs of their own."""
    leftovers = dag_paths.generated_dag_files(dag_root or dag_paths.DEFAULT_DAG_ROOT)
    if leftovers:
        logger.error(
            "%d generated DAG file(s) still in the DAG folder: %s. They run the "
            "pre-config code and take precedence over a config with the same "
            "dag_id; run migrate_dags_to_configs.py to convert and remove "
            "them.",
            len(leftovers),
            ", ".join(os.path.basename(path) for path in leftovers),
        )
    return len(leftovers)


def register_dags(namespace: dict, root: str = None) -> int:
    """Validate every stored config and add the resulting DAGs to ``namespace``."""
    registered = 0
    for dag_id, document in store.list_raw(root):
        if document is None:
            logger.error("pipeline config %s is unreadable or not valid JSON", dag_id)
            continue
        try:
            config = schema.validate(document)
        except schema.ConfigError as exc:
            logger.error("pipeline config %s rejected: %s", dag_id, exc)
            continue
        if config["dag_id"] != dag_id:
            logger.error(
                "pipeline config %s declares dag_id %s; skipping",
                dag_id,
                config["dag_id"],
            )
            continue
        try:
            namespace[dag_id] = build_dag(config)
        except Exception:
            logger.exception("building DAG %s failed", dag_id)
            continue
        registered += 1
    return registered


report_generated_dag_files()
register_dags(globals())

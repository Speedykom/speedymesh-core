import logging
import os
from airflow.plugins_manager import AirflowPlugin
from flask import Blueprint, request
from flask_appbuilder import expose, BaseView as AppBuilderBaseView
from datetime import datetime
from jinja2 import Environment, FileSystemLoader
from airflow.www.app import csrf
from flask import Response

from dag_paths import resolve_dag_path, is_safe_segment, UnsafeDagPathError

bp = Blueprint("factory_endpoint", __name__)

logger = logging.getLogger(__name__)

# Optional shared-secret guard. When AIRFLOW_FACTORY_TOKEN is set, every factory
# call must present it in the X-Factory-Token header, so the endpoint is not
# usable by an unauthenticated caller who can reach the Airflow web server
# (SPEED-643: only an authorized principal may update a DAG). Left optional so
# existing deployments keep working until the token is wired everywhere; a
# deployment enforces it by setting the env var, and the backend caller sends
# the same value.
_FACTORY_TOKEN = os.getenv("AIRFLOW_FACTORY_TOKEN", "").strip()


def _authorized() -> bool:
    if not _FACTORY_TOKEN:
        logger.warning(
            "factory endpoint called without AIRFLOW_FACTORY_TOKEN configured; "
            "set it to require an authorized principal (SPEED-643)"
        )
        return True
    return request.headers.get("X-Factory-Token", "") == _FACTORY_TOKEN


# Generate a DAG file from config sent via REST API and the jinja template.
def generate_dag(dag_conf):
    dag_id = dag_conf["dag_id"]
    path = resolve_dag_path(dag_id)  # raises on traversal / bad id
    env = Environment(loader=FileSystemLoader("/opt/airflow/include"))
    template = env.get_template("templates/dag_clickhouse_template.jinja2")
    with open(path, "w") as f:
        f.write(template.render(dag_conf))


def update_dag(old_pipeline, new_pipeline, dag):
    # old/new are pipeline-name tokens, not arbitrary text: this keeps the
    # replace from injecting arbitrary Python into the DAG source (SPEED-639).
    if not (is_safe_segment(old_pipeline) and is_safe_segment(new_pipeline)):
        raise UnsafeDagPathError("pipeline names must be simple tokens")
    path = resolve_dag_path(dag)
    with open(path, "r") as f:
        content = f.read()
    content = content.replace(old_pipeline, new_pipeline)
    with open(path, "w") as f:
        f.write(content)


# Delete the DAG file
def delete_dag(dag_id):
    try:
        path = resolve_dag_path(dag_id)
    except UnsafeDagPathError:
        return Response("Invalid DAG id", status=400)
    try:
        os.remove(path)
        return Response(status=200)
    except FileNotFoundError:
        return Response("DAG file not found", status=404)
    except Exception as e:
        return Response(f"Error deleting DAG file: {str(e)}", status=500)


class Factory(AppBuilderBaseView):
    default_view = "factory"

    @expose("/", methods=["GET", "POST", "PUT", "DELETE"])
    @csrf.exempt
    def factory(self):
        if not _authorized():
            return Response("Unauthorized", status=401)

        if request.method == "POST":
            try:
                generate_dag(request.json["dag_conf"])
                return Response(status=201)
            except UnsafeDagPathError as e:
                return Response(f"Invalid DAG id: {e}", status=400)
            except Exception:
                # A bare 502 with no body strands the caller: the backend
                # forwards this status verbatim, so an unlogged failure here
                # surfaces as an unattributable error with nothing to go on.
                logger.exception("factory: generating DAG failed")
                return Response("DAG generation failed", status=502)

        elif request.method == "PUT":
            try:
                update_dag(
                    request.json["old_pipeline"],
                    request.json["new_pipeline"],
                    request.json["dag"],
                )
                return Response(status=201)
            except UnsafeDagPathError as e:
                return Response(f"Invalid request: {e}", status=400)
            except Exception:
                logger.exception("factory: updating DAG failed")
                return Response("DAG update failed", status=502)

        elif request.method == "DELETE":
            dag_id = request.args.get("dag_id")
            if not dag_id:
                return Response("Dag ID is required", status=400)
            try:
                return delete_dag(dag_id)
            except Exception:
                logger.exception("factory: deleting DAG %s failed", dag_id)
                return Response("DAG deletion failed", status=502)

        else:
            return Response(status=405)


v_appbuilder_view = Factory()
v_appbuilder_package = {"view": v_appbuilder_view}


class AirflowFactoryPlugin(AirflowPlugin):
    name = "factory_endpoint"
    flask_blueprints = [bp]
    appbuilder_views = [v_appbuilder_package]

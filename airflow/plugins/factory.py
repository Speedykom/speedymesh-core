import os
from airflow.plugins_manager import AirflowPlugin
from flask import Blueprint, request
from flask_appbuilder import expose, BaseView as AppBuilderBaseView
from datetime import datetime
from jinja2 import Environment, FileSystemLoader
from airflow.www.app import csrf
from flask import Response

bp = Blueprint("factory_endpoint", __name__)


# Generate a DAG file (example.py) from config sent via REST API and jinja template "dag_template.jinja2"
def generate_dag(dag_conf):
    env = Environment(loader=FileSystemLoader("/opt/airflow/include"))
    database = os.getenv("AIRFLOW_VAR_DATABASE", "clickhouse")
    if database == "clickhouse":
        template = env.get_template("templates/dag_clickhouse_template.jinja2")
    elif database == "druid":
        template = env.get_template("templates/dag_druid_template.jinja2")

    with open(f"dags/{dag_conf['dag_id']}.py", "w") as f:
        f.write(template.render(dag_conf))


def update_dag(old_pipeline, new_pipeline, dag):
    with open(f"dags/{dag}.py", "r") as f:
        content = f.read()
    content = content.replace(old_pipeline, new_pipeline)
    with open(f"dags/{dag}.py", "w") as f:
        f.write(content)

# Delete the DAG file (example.py)
def delete_dag(dag_id):
    file_path = f"/opt/airflow/dags/{dag_id}.py"
    try:
        os.remove(file_path)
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
        if request.method == "POST":
            try:
                generate_dag(request.json["dag_conf"])
                return Response(status=201)
            except:
                return Response(status=502)

        elif request.method == "PUT":
            try:
                update_dag(
                    request.json["old_pipeline"],
                    request.json["new_pipeline"],
                    request.json["dag"],
                )
                return Response(status=201)
            except:
                return Response(status=502)

        elif request.method == "DELETE":
            dag_id = request.args.get("dag_id")
            if not dag_id:
                return Response("Dag ID is required", status=400)
            try:
                return delete_dag(dag_id)
            except:
                return Response(status=502)

        else:
            return Response(status=405)


v_appbuilder_view = Factory()
v_appbuilder_package = {"view": v_appbuilder_view}


class AirflowFactoryPlugin(AirflowPlugin):
    name = "factory_endpoint"
    flask_blueprints = [bp]
    appbuilder_views = [v_appbuilder_package]

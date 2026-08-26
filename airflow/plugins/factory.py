"""Airflow plugin exposing the DAG factory endpoint.

The endpoint validates a pipeline config and stores it as JSON. DAGs are built
from that store by dags/speedymesh_pipelines.py; nothing here writes Python.
"""

import hmac
import logging
import os

from airflow.api.auth.backend.basic_auth import auth_current_user
from airflow.plugins_manager import AirflowPlugin
from airflow.www.app import csrf
from flask import Blueprint, Response, jsonify, request
from flask_appbuilder import BaseView as AppBuilderBaseView
from flask_appbuilder import expose

from dag_factory import schema, store
from dag_paths import UnsafeDagPathError, shadowing_dag_file

bp = Blueprint("factory_endpoint", __name__)

logger = logging.getLogger(__name__)

MIN_TOKEN_LENGTH = 32

SHADOWED_BY_DAG_FILE = (
    "a generated DAG file with this id is still in the DAG folder and takes "
    "precedence; run migrate_dags_to_configs.py"
)

_FACTORY_TOKEN = os.getenv("AIRFLOW_FACTORY_TOKEN", "").strip()
_TOKEN_HEADER = "X-Factory-Token"
_FACTORY_ROLES = frozenset({"Admin", "Op"})


def token_is_usable() -> bool:
    """True when a factory token long enough to be a secret is configured."""
    return len(_FACTORY_TOKEN) >= MIN_TOKEN_LENGTH


def _authorized() -> bool:
    """True when the request carries the factory token and a Flask-AppBuilder
    user whose role may call the factory."""
    presented = request.headers.get(_TOKEN_HEADER, "")
    if not hmac.compare_digest(
        presented.encode("utf-8"), _FACTORY_TOKEN.encode("utf-8")
    ):
        return False
    user = auth_current_user()
    return user is not None and any(
        role.name in _FACTORY_ROLES for role in user.roles
    )


def _error(field: str, reason: str, status: int) -> Response:
    response = jsonify({"error": f"{field}: {reason}"})
    response.status_code = status
    return response


class Factory(AppBuilderBaseView):
    default_view = "factory"

    @expose("/", methods=["POST"])
    @csrf.exempt
    def factory(self):
        if not _authorized():
            return _error("auth", "invalid factory credentials", 401)

        payload = request.get_json(silent=True) or {}
        try:
            config = schema.validate(payload.get("dag_conf"))
        except schema.ConfigError as exc:
            return _error(exc.field, exc.reason, 400)

        try:
            if store.get(config["dag_id"]) is not None:
                return _error("dag_id", "already exists", 409)
            if shadowing_dag_file(config["dag_id"]) is not None:
                return _error("dag_id", SHADOWED_BY_DAG_FILE, 409)
            store.put(config)
        except UnsafeDagPathError as exc:
            return _error("dag_id", str(exc), 400)
        except Exception:
            logger.exception("factory: storing config for %s failed", config["dag_id"])
            return _error("store", "could not persist the config", 500)

        return Response(status=201)

    @expose("/<string:dag_id>", methods=["PATCH"])
    @csrf.exempt
    def patch_pipeline(self, dag_id):
        if not _authorized():
            return _error("auth", "invalid factory credentials", 401)

        payload = request.get_json(silent=True) or {}
        if set(payload) - {"pipeline_file"}:
            return _error("body", "only pipeline_file may be patched", 400)

        try:
            document = store.get(dag_id)
            if document is None:
                return _error("dag_id", "no such config", 404)
            if shadowing_dag_file(dag_id) is not None:
                return _error("dag_id", SHADOWED_BY_DAG_FILE, 409)
            document["pipeline_file"] = payload.get("pipeline_file")
            config = schema.validate(document)
            store.put(config)
        except schema.ConfigError as exc:
            return _error(exc.field, exc.reason, 400)
        except UnsafeDagPathError as exc:
            return _error("dag_id", str(exc), 400)
        except Exception:
            logger.exception("factory: updating config for %s failed", dag_id)
            return _error("store", "could not persist the config", 500)

        return Response(status=200)

    @expose("/<string:dag_id>", methods=["DELETE"])
    @csrf.exempt
    def delete_config(self, dag_id):
        if not _authorized():
            return _error("auth", "invalid factory credentials", 401)

        try:
            store.delete(dag_id)
            shadow = shadowing_dag_file(dag_id)
        except UnsafeDagPathError as exc:
            return _error("dag_id", str(exc), 400)
        except Exception:
            logger.exception("factory: deleting config for %s failed", dag_id)
            return _error("store", "could not delete the config", 500)

        if shadow is not None:
            logger.warning(
                "factory: config for %s deleted, but %s still defines the DAG",
                dag_id,
                shadow,
            )
        return Response(status=200)


class AirflowFactoryPlugin(AirflowPlugin):
    name = "factory_endpoint"
    flask_blueprints = [bp]
    # No token, no endpoint: an unauthenticated factory is a remote DAG writer.
    appbuilder_views = [{"view": Factory()}] if token_is_usable() else []


if not token_is_usable():
    logger.error(
        "factory endpoint disabled: set AIRFLOW_FACTORY_TOKEN to at least %d characters",
        MIN_TOKEN_LENGTH,
    )

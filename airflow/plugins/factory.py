"""Airflow plugin exposing the DAG factory endpoint.

The endpoint validates a pipeline config and stores it as JSON. DAGs are built
from that store by dags/speedymesh_pipelines.py; nothing here writes Python.

Every request must carry the shared factory token and an Airflow login that
maps to an Admin or Op user: the token alone must not be able to create, edit
or delete the configuration DAGs are built from.

Mounted as a FastAPI app (rather than a Flask-AppBuilder view) because that is
the plugin surface the Airflow 3 api-server actually serves custom endpoints
through.
"""

from __future__ import annotations

import base64
import hmac
import logging
import os

from fastapi import Body, FastAPI, Header, HTTPException, Response

from dag_factory import schema, store
from dag_paths import UnsafeDagPathError, shadowing_dag_file

log = logging.getLogger(__name__)

# A short/guessable value is as good as no secret at all — refuse to trust it.
MIN_TOKEN_LENGTH = 32

# The shared token alone is not authentication: it lives in an env file and
# travels over the internal network. The caller must additionally present an
# Airflow login, and that user must be allowed to change DAGs (the same rule
# the Airflow 2 factory enforced before this endpoint was rewritten).
_FACTORY_ROLES = frozenset({"Admin", "Op"})

SHADOWED_BY_DAG_FILE = (
    "a generated DAG file with this id is still in the DAG folder and takes "
    "precedence; run migrate_dags_to_configs.py"
)

app = FastAPI(
    title="SpeedyMesh DAG factory",
    description="Stores pipeline configs that dags/speedymesh_pipelines.py builds DAGs from.",
)


def _require_token(supplied: str | None) -> None:
    """Fail closed: no configured secret, or one too short to be one, refuses to serve."""
    expected = os.getenv("AIRFLOW_FACTORY_TOKEN", "").strip()
    if len(expected) < MIN_TOKEN_LENGTH:
        log.error(
            "AIRFLOW_FACTORY_TOKEN is not set to at least %d characters — refusing /factory requests",
            MIN_TOKEN_LENGTH,
        )
        raise HTTPException(status_code=503, detail="factory endpoint is not configured")
    if not supplied or not hmac.compare_digest(supplied, expected):
        raise HTTPException(status_code=401, detail="invalid or missing X-Factory-Token")


def _basic_credentials(authorization: str | None) -> tuple[str, str] | None:
    """Parse an ``Authorization: Basic`` header, or None when it is malformed."""
    if not authorization:
        return None
    scheme, _, encoded = authorization.partition(" ")
    if scheme.lower() != "basic" or not encoded:
        return None
    try:
        decoded = base64.b64decode(encoded, validate=True).decode("utf-8")
    except (ValueError, UnicodeDecodeError):
        return None
    username, separator, password = decoded.partition(":")
    if not separator or not username:
        return None
    return username, password


def _fab_user_lookup(username: str):
    """The FAB user row for a username or email, or None.

    None also when the name matches more than one row, so an ambiguous name
    is refused (401) rather than resolved to one of the accounts.

    Credential lookup is separate from the decision logic and hash check.
    """
    from sqlalchemy import func, or_

    from airflow.providers.fab.auth_manager.models import User
    from airflow.settings import Session

    with Session() as session:
        # The exact name first, so legacy rows like "Bob" and "bob" still let
        # each one sign in with its own name.
        rows = (
            session.query(User)
            .filter(or_(User.username == username, User.email == username))
            .limit(2)
            .all()
        )
        if not rows:
            # Then ignore case, like Airflow's login.
            folded = username.lower()
            rows = (
                session.query(User)
                .filter(or_(func.lower(User.username) == folded, func.lower(User.email) == folded))
                .limit(2)
                .all()
            )
        # More than one match is ambiguous: no user rather than a guess.
        return rows[0] if len(rows) == 1 else None


def _verify_airflow_user(username: str, password: str) -> bool:
    """True when the credentials match an active Admin/Op Airflow user.

    This is the Airflow login check the endpoint had before it was rewritten
    for Airflow 3: a valid factory token alone must never be enough to write
    executable configuration. The password is compared with FAB's own hash
    check, so changing a user's password in Airflow revokes factory access too.
    """
    try:
        from werkzeug.security import check_password_hash
    except ImportError as exc:  # pragma: no cover - the image always ships FAB
        log.error("factory: FAB auth backend is unavailable: %s", exc)
        raise HTTPException(status_code=503, detail="factory endpoint auth backend is unavailable")

    try:
        user = _fab_user_lookup(username)
    except Exception as exc:
        log.exception("factory: could not read Airflow users for authentication")
        raise HTTPException(status_code=503, detail="factory endpoint auth backend is unavailable") from exc

    if user is None or not user.is_active or not user.password:
        return False
    if not check_password_hash(user.password, password):
        return False
    return any(role.name in _FACTORY_ROLES for role in user.roles)


def _require_auth(supplied_token: str | None, authorization: str | None) -> None:
    """Token first, then a real Airflow user with a role allowed to call this."""
    _require_token(supplied_token)
    credentials = _basic_credentials(authorization)
    if credentials is None:
        raise HTTPException(status_code=401, detail="invalid or missing factory credentials")
    username, password = credentials
    if not _verify_airflow_user(username, password):
        raise HTTPException(status_code=401, detail="invalid or missing factory credentials")


@app.post("/", status_code=201)
def create_config(
    payload: dict = Body(...),
    x_factory_token: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
) -> Response:
    _require_auth(x_factory_token, authorization)

    try:
        config = schema.validate(payload.get("dag_conf"))
    except schema.ConfigError as exc:
        raise HTTPException(status_code=400, detail=f"{exc.field}: {exc.reason}") from exc

    try:
        if store.get(config["dag_id"]) is not None:
            raise HTTPException(status_code=409, detail="dag_id: already exists")
        if shadowing_dag_file(config["dag_id"]) is not None:
            raise HTTPException(status_code=409, detail=f"dag_id: {SHADOWED_BY_DAG_FILE}")
        store.put(config)
    except UnsafeDagPathError as exc:
        raise HTTPException(status_code=400, detail=f"dag_id: {exc}") from exc
    except HTTPException:
        raise
    except Exception as exc:
        log.exception("factory: storing config for %s failed", config["dag_id"])
        raise HTTPException(status_code=500, detail="store: could not persist the config") from exc

    return Response(status_code=201)


@app.patch("/{dag_id}", status_code=200)
def patch_pipeline(
    dag_id: str,
    payload: dict = Body(...),
    x_factory_token: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
) -> Response:
    _require_auth(x_factory_token, authorization)

    if set(payload) - {"pipeline_file"}:
        raise HTTPException(status_code=400, detail="body: only pipeline_file may be patched")

    try:
        document = store.get(dag_id)
        if document is None:
            raise HTTPException(status_code=404, detail="dag_id: no such config")
        if shadowing_dag_file(dag_id) is not None:
            raise HTTPException(status_code=409, detail=f"dag_id: {SHADOWED_BY_DAG_FILE}")
        document["pipeline_file"] = payload.get("pipeline_file")
        config = schema.validate(document)
        store.put(config)
    except schema.ConfigError as exc:
        raise HTTPException(status_code=400, detail=f"{exc.field}: {exc.reason}") from exc
    except UnsafeDagPathError as exc:
        raise HTTPException(status_code=400, detail=f"dag_id: {exc}") from exc
    except HTTPException:
        raise
    except Exception as exc:
        log.exception("factory: updating config for %s failed", dag_id)
        raise HTTPException(status_code=500, detail="store: could not persist the config") from exc

    return Response(status_code=200)


@app.delete("/{dag_id}", status_code=200)
def delete_config(
    dag_id: str,
    x_factory_token: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
) -> Response:
    _require_auth(x_factory_token, authorization)

    try:
        store.delete(dag_id)
        shadow = shadowing_dag_file(dag_id)
    except UnsafeDagPathError as exc:
        raise HTTPException(status_code=400, detail=f"dag_id: {exc}") from exc
    except Exception as exc:
        log.exception("factory: deleting config for %s failed", dag_id)
        raise HTTPException(status_code=500, detail="store: could not delete the config") from exc

    if shadow is not None:
        log.warning(
            "factory: config for %s deleted, but %s still defines the DAG",
            dag_id,
            shadow,
        )
    return Response(status_code=200)


# Registration requires Airflow. Keep the import local so the remaining
# functions can also be used without a scheduler or API server.
try:
    from airflow.plugins_manager import AirflowPlugin
except ModuleNotFoundError:  # pragma: no cover - only outside an Airflow runtime
    log.debug("apache-airflow is not importable; the FastAPI app is still usable on its own")
else:

    class AirflowFactoryPlugin(AirflowPlugin):
        name = "factory_endpoint"
        fastapi_apps = [
            {
                "app": app,
                "url_prefix": "/factory",
                "name": "SpeedyMesh DAG factory",
            }
        ]

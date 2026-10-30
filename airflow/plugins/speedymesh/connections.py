"""Hand a pipeline run the saved SpeedyMesh connections it reads through.

A pipeline generated from a saved connection keeps no credentials. It names
the connection in a ``SPEEDYMESH_CONNECTION_ID*`` parameter and reads the login
through ``${SM_CONN_...}`` variables. Right before the Hop task runs, this
module asks the backend (``POST /api/connections/internal/runtime/``) for the
values of those variables, which are sent to Hop Server as run variables.

Access is checked by the backend for the pipeline's owner at run time, so a
person who left a team stops getting that team's connections on the next run.

The values are never stored on the task: ``hop_params`` is a templated field
and Airflow keeps rendered fields for display, so the operator adds these only
inside ``execute`` (see ``speedymesh_pipelines._LineageRefreshingHopOperator``).
"""

import os
import xml.etree.ElementTree as ET

CONNECTION_PARAMETER = "SPEEDYMESH_CONNECTION_ID"
TOKEN_ENV = "CONNECTION_RUNTIME_TOKEN"
BACKEND_URL_VARIABLE = "backend_internal_url"
TIMEOUT_SECONDS = 30


class ConnectionResolutionError(RuntimeError):
    pass


def _backend_url():
    # Airflow 3: tasks read Variables through the Task SDK (the execution API),
    # not the metadata DB; its default keyword is ``default``, not ``default_var``.
    from airflow.sdk import Variable

    return Variable.get(BACKEND_URL_VARIABLE, default="http://backend:8000").rstrip("/")


def connection_ids_in(pipeline_path):
    """The saved connection ids a pipeline file names in its parameters."""
    root = ET.parse(pipeline_path).getroot()
    ids = []
    info = root.find("info")
    parameters = info.find("parameters") if info is not None else None
    for parameter in parameters.findall("parameter") if parameters is not None else []:
        name = parameter.findtext("name") or ""
        value = (parameter.findtext("default_value") or "").strip()
        if name.startswith(CONNECTION_PARAMETER) and value:
            ids.append(value)
    return ids


def fetch_runtime(user_id, connection_ids):
    import requests

    token = os.getenv(TOKEN_ENV, "").strip()
    if not token:
        raise ConnectionResolutionError(
            f"This pipeline uses saved connections, but {TOKEN_ENV} is not set for Airflow on this deployment."
        )
    try:
        response = requests.post(
            f"{_backend_url()}/api/connections/internal/runtime/",
            json={"userId": user_id, "connectionIds": connection_ids},
            headers={"Authorization": f"Bearer {token}"},
            timeout=TIMEOUT_SECONDS,
        )
    except requests.RequestException as unreachable:
        raise ConnectionResolutionError("Could not reach the backend to read the pipeline's connections.") from unreachable
    if response.status_code != 200:
        raise ConnectionResolutionError(f"The backend refused the pipeline's connections (HTTP {response.status_code}).")
    bundle = response.json()
    if bundle.get("missing"):
        raise ConnectionResolutionError(
            "The pipeline's owner can no longer use connection(s) "
            + ", ".join(bundle["missing"])
            + ". Share the connection with them again or point the pipeline at another one."
        )
    return bundle


def resolve(pipeline_path, user_id):
    """The run-time bundle for this pipeline, or None when it uses no saved connection."""
    ids = connection_ids_in(pipeline_path)
    if not ids:
        return None
    return fetch_runtime(user_id, ids)

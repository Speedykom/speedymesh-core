"""Client for the Airflow DAG factory endpoint.

The factory stores pipeline configs that Airflow builds DAGs from. It is
reachable only on the internal network and requires a shared service token.
"""

import os

import requests

TOKEN_HEADER = "X-Factory-Token"
TIMEOUT_SECONDS = 30


class FactoryNotConfigured(RuntimeError):
    """Raised when AIRFLOW_FACTORY_TOKEN is missing."""


def _base_url() -> str:
    api_url = os.getenv("AIRFLOW_API") or ""
    return api_url.removesuffix("/api/v1") + "/factory"


def _headers() -> dict:
    token = os.getenv("AIRFLOW_FACTORY_TOKEN", "").strip()
    if not token:
        raise FactoryNotConfigured("AIRFLOW_FACTORY_TOKEN is not set")
    return {TOKEN_HEADER: token}


def _auth():
    return (os.getenv("AIRFLOW_USER"), os.getenv("AIRFLOW_PASSWORD"))


def create_config(dag_conf: dict) -> requests.Response:
    """Store a new pipeline config."""
    return requests.post(
        _base_url(),
        headers=_headers(),
        auth=_auth(),
        json={"dag_conf": dag_conf},
        timeout=TIMEOUT_SECONDS,
    )


def set_pipeline(dag_id: str, pipeline_file: str) -> requests.Response:
    """Point an existing config at a different Hop pipeline."""
    return requests.patch(
        f"{_base_url()}/{dag_id}",
        headers=_headers(),
        auth=_auth(),
        json={"pipeline_file": pipeline_file},
        timeout=TIMEOUT_SECONDS,
    )


def delete_config(dag_id: str) -> requests.Response:
    """Remove a pipeline config. Succeeds when it is already absent."""
    return requests.delete(
        f"{_base_url()}/{dag_id}",
        headers=_headers(),
        auth=_auth(),
        timeout=TIMEOUT_SECONDS,
    )
